import 'reflect-metadata';
import { BadRequestException as Bad, Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpException, Injectable, Module, NotFoundException, Param, Patch, Post, Query, Req, Res, ServiceUnavailableException, UnauthorizedException, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FileInterceptor } from '@nestjs/platform-express';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';

import { NEXT, canCancel, totals } from './rules';

const db = new PrismaClient();

async function category(user: any, id: unknown) {
  if (!id) return null;
  const c = await db.category.findFirst({ where: { id: String(id), ...scope(user) } });
  if (!c) throw new Bad('Unknown category');
  return c.id;
}
const SECRET = process.env.JWT_SECRET ?? '';
const UPLOADS = resolve('uploads');

function text(v: unknown, label: string, min = 1) {
  if (typeof v !== 'string' || v.trim().length < min || v.length > 200) throw new Bad(`${label}: enter ${min} to 200 characters`);
  return v.trim();
}
function num(v: unknown, label: string, max = 1e9) {
  const n = Number(v);
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > max) throw new Bad(`${label} is invalid`);
  return n;
}
function need(user: any, ...roles: Role[]) {
  if (!roles.includes(user.role)) throw new ForbiddenException('Not allowed');
}
const audit = (u: any, action: string, entity: string, entityId: string) =>
  db.auditLog.create({ data: { actorId: u.id, distributorId: u.distributorId, action, entity, entityId } });
const scope = (u: any) => (u.role === 'SUPER_ADMIN' ? {} : { distributorId: u.distributorId as string });

@Injectable()
class Auth implements CanActivate {
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = /(?:^|; )token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    let id: string;
    try { id = (jwt.verify(token ?? '', SECRET) as jwt.JwtPayload).sub!; }
    catch { throw new UnauthorizedException('Sign in to continue'); }
    const user = await db.user.findUnique({ where: { id }, include: { distributor: true } });
    if (!user?.active || user.distributor?.active === false) throw new UnauthorizedException('Account disabled');
    req.user = user;
    return true;
  }
}

const tries = new Map<string, { n: number; until: number }>();

@Controller()
class Public {
  @Get('health')
  async health() {
    try { await db.$queryRaw`SELECT 1`; return { status: 'ok' }; }
    catch { throw new ServiceUnavailableException(); }
  }

  @Post('auth/login')
  async login(@Body() b: any, @Res({ passthrough: true }) res: any) {
    const email = text(b.email, 'Email').toLowerCase();
    const t = tries.get(email);
    const recent = t && t.until > Date.now() ? t.n : 0;
    if (recent >= 5) throw new HttpException('Too many attempts. Try again in 15 minutes.', 429);
    const user = await db.user.findUnique({ where: { email } });
    if (!user?.active || !(await bcrypt.compare(String(b.password), user.passwordHash))) {
      tries.set(email, { n: recent + 1, until: Date.now() + 9e5 });
      throw new UnauthorizedException('Email or password is incorrect');
    }
    tries.delete(email);
    res.cookie('token', jwt.sign({ sub: user.id }, SECRET, { expiresIn: '8h' }),
      { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', maxAge: 288e5 });
    return { ok: true };
  }

  @Post('auth/logout')
  logout(@Res({ passthrough: true }) res: any) { res.clearCookie('token'); return { ok: true }; }
}

@Controller()
@UseGuards(Auth)
class Private {
  @Get('me')
  me(@Req() { user }: any) {
    return { name: user.name, email: user.email, role: user.role, distributor: user.distributor?.name ?? null };
  }

  @Patch('me')
  async settings(@Req() { user }: any, @Body() b: any) {
    const data: any = { name: text(b.name, 'Name') };
    if (b.newPassword) {
      if (!(await bcrypt.compare(String(b.password), user.passwordHash))) throw new Bad('Current password is incorrect');
      data.passwordHash = await bcrypt.hash(text(b.newPassword, 'New password', 8), 12);
    }
    await db.user.update({ where: { id: user.id }, data });
    return { ok: true };
  }

  @Get('dashboard')
  async dashboard(@Req() { user }: any) {
    const where = scope(user);
    const [products, orders, list, distributors] = await Promise.all([
      db.product.count({ where }),
      db.order.count({ where: user.role === 'BUYER' ? { buyerId: user.id } : where }),
      db.product.findMany({ where, select: { name: true, stock: true, reserved: true, lowStockAt: true } }),
      user.role === 'SUPER_ADMIN' ? db.distributor.count() : null,
    ]);
    const low = list.filter((p) => p.stock - p.reserved <= p.lowStockAt);
    return { products, orders, distributors, lowStock: user.role === 'BUYER' ? [] : low };
  }

  @Get('distributors')
  distributors(@Req() { user }: any) {
    need(user, 'SUPER_ADMIN');
    return db.distributor.findMany({ orderBy: { name: 'asc' } });
  }

  @Post('distributors')
  async addDistributor(@Req() { user }: any, @Body() b: any) {
    need(user, 'SUPER_ADMIN');
    const email = text(b.email, 'Admin email').toLowerCase();
    if (await db.user.findUnique({ where: { email } })) throw new Bad('That email is already in use');
    const passwordHash = await bcrypt.hash(text(b.password, 'Password', 8), 12);
    const d = await db.distributor.create({ data: { name: text(b.name, 'Name'),
      users: { create: { email, passwordHash, name: text(b.adminName, 'Admin name'), role: 'DISTRIBUTOR_ADMIN' } } } });
    await audit(user, 'CREATE', 'Distributor', d.id);
    return d;
  }

  @Patch('distributors/:id')
  async toggle(@Req() { user }: any, @Param('id') id: string, @Body() b: any) {
    need(user, 'SUPER_ADMIN');
    const d = await db.distributor.update({ where: { id }, data: { active: b.active === true } });
    await audit(user, d.active ? 'ACTIVATE' : 'SUSPEND', 'Distributor', id);
    return d;
  }

  @Get('products')
  products(@Req() { user }: any, @Query('q') q = '', @Query('category') categoryId = '') {
    const contains = String(q);
    return db.product.findMany({
      where: { ...scope(user), ...(categoryId && { categoryId: String(categoryId) }), ...(user.role === 'BUYER' && { active: true }),
        OR: [{ name: { contains, mode: 'insensitive' } }, { sku: { contains, mode: 'insensitive' } }] },
      include: { images: { orderBy: { position: 'desc' }, take: 1 }, distributor: { select: { name: true } } },
      orderBy: { name: 'asc' }, take: 100,
    });
  }

  @Post('products')
  async addProduct(@Req() { user }: any, @Body() b: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const sku = text(b.sku, 'SKU'), distributorId = user.distributorId;
    if (await db.product.findFirst({ where: { distributorId, sku } })) throw new Bad('That SKU already exists');
    const stock = Math.floor(num(b.stock, 'Stock'));
    const categoryId = await category(user, b.categoryId);
    const p = await db.product.create({ data: { sku, categoryId, distributorId, stock, name: text(b.name, 'Name'),
      price: num(b.price, 'Price'), taxRate: num(b.taxRate, 'Tax rate', 100),
      movements: { create: { change: stock, reason: 'Opening stock', actorId: user.id } } } });
    await audit(user, 'CREATE', 'Product', p.id);
    return p;
  }

  @Post('products/:id/photo')
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: 2e6 } }))
  async photo(@Req() { user }: any, @Param('id') id: string, @UploadedFile() file: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const p = await db.product.findFirst({ where: { id, ...scope(user) }, include: { images: true } });
    if (!p) throw new NotFoundException();
    const hex = file?.buffer.subarray(0, 4).toString('hex') ?? '';
    const ext = hex.startsWith('ffd8ff') ? 'jpg' : hex === '89504e47' ? 'png' : null;
    if (!ext) throw new Bad('Upload a JPG or PNG under 2 MB');
    const path = `${randomUUID()}.${ext}`;
    writeFileSync(resolve(UPLOADS, path), file.buffer);
    await db.productImage.create({ data: { path, productId: id, position: p.images.length } });
    return { path };
  }

  @Get('images/:id')
  async image(@Req() { user }: any, @Param('id') id: string, @Res() res: any) {
    const img = await db.productImage.findFirst({ where: { id, product: scope(user) } });
    if (!img) throw new NotFoundException();
    res.sendFile(resolve(UPLOADS, img.path));
  }
}

const whole = (v: unknown, label: string) => Math.floor(num(v, label, 1e6));

@Controller()
@UseGuards(Auth)
class Shop {
  @Get('categories')
  categories(@Req() { user }: any) {
    return db.category.findMany({ where: scope(user), orderBy: { name: 'asc' } });
  }

  @Post('categories')
  async addCategory(@Req() { user }: any, @Body() b: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const data = { name: text(b.name, 'Name'), distributorId: user.distributorId as string };
    if (await db.category.findFirst({ where: data })) throw new Bad('That category already exists');
    const c = await db.category.create({ data });
    await audit(user, 'CREATE', 'Category', c.id);
    return c;
  }

  @Get('insights')
  async insights(@Req() { user }: any) {
    const order = { ...(user.role === 'BUYER' ? { buyerId: user.id } : scope(user)), status: { in: ['APPROVED', 'PACKED', 'SHIPPED', 'DELIVERED'] as any } };
    const [sum, items, pending] = await Promise.all([
      db.order.aggregate({ where: order, _sum: { total: true } }),
      db.orderItem.groupBy({ by: ['name'], where: { order }, _sum: { quantity: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 5 }),
      db.order.count({ where: { ...order, status: 'PLACED' } }),
    ]);
    return { value: Number(sum._sum.total ?? 0), pending, top: items.map((i) => ({ name: i.name, quantity: i._sum.quantity ?? 0 })) };
  }

  @Get('buyers')
  buyers(@Req() { user }: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    return db.user.findMany({ where: { ...scope(user), role: 'BUYER' }, select: { id: true, name: true, email: true, active: true }, orderBy: { name: 'asc' } });
  }

  @Post('buyers')
  async addBuyer(@Req() { user }: any, @Body() b: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const email = text(b.email, 'Email').toLowerCase();
    if (await db.user.findUnique({ where: { email } })) throw new Bad('That email is already in use');
    const u = await db.user.create({ data: { email, name: text(b.name, 'Name'), role: 'BUYER', distributorId: user.distributorId,
      passwordHash: await bcrypt.hash(text(b.password, 'Password', 8), 12) } });
    await audit(user, 'CREATE', 'Buyer', u.id);
    return { id: u.id };
  }

  @Patch('buyers/:id')
  async toggleBuyer(@Req() { user }: any, @Param('id') id: string, @Body() b: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const r = await db.user.updateMany({ where: { id, role: 'BUYER', ...scope(user) }, data: { active: b.active === true } });
    if (!r.count) throw new NotFoundException();
    await audit(user, b.active === true ? 'ACTIVATE' : 'SUSPEND', 'Buyer', id);
    return { ok: true };
  }

  @Patch('products/:id')
  async editProduct(@Req() { user }: any, @Param('id') id: string, @Body() b: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const r = await db.product.updateMany({ where: { id, ...scope(user) }, data: {
      categoryId: await category(user, b.categoryId),
      name: text(b.name, 'Name'), price: num(b.price, 'Price'), taxRate: num(b.taxRate, 'GST', 100),
      lowStockAt: whole(b.lowStockAt, 'Low stock level'), active: b.active === true || b.active === 'true' } });
    if (!r.count) throw new NotFoundException();
    await audit(user, 'UPDATE', 'Product', id);
    return { ok: true };
  }

  @Post('products/:id/stock')
  async stock(@Req() { user }: any, @Param('id') id: string, @Body() b: any) {
    need(user, 'DISTRIBUTOR_ADMIN');
    const change = Number(b.change);
    if (!Number.isInteger(change) || !change || Math.abs(change) > 1e6) throw new Bad('Enter a whole number such as 10 or -3');
    const reason = text(b.reason, 'Reason');
    await db.$transaction(async (tx) => {
      const n = await tx.$executeRaw`UPDATE "Product" SET stock = stock + ${change} WHERE id = ${id} AND "distributorId" = ${user.distributorId} AND stock + ${change} >= reserved`;
      if (!n) throw new Bad('Stock cannot drop below the reserved quantity');
      await tx.stockMovement.create({ data: { productId: id, change, reason, actorId: user.id } });
    });
    await audit(user, 'STOCK', 'Product', id);
    return { ok: true };
  }

  @Get('cart')
  cart(@Req() { user }: any) {
    need(user, 'BUYER');
    return db.cartItem.findMany({ where: { userId: user.id }, include: { product: true }, orderBy: { productId: 'asc' } });
  }

  @Post('cart')
  async setCart(@Req() { user }: any, @Body() b: any) {
    need(user, 'BUYER');
    const productId = text(b.productId, 'Product'), quantity = whole(b.quantity, 'Quantity');
    const key = { userId_productId: { userId: user.id, productId } };
    if (!quantity) await db.cartItem.deleteMany({ where: { userId: user.id, productId } });
    else {
      if (!(await db.product.findFirst({ where: { id: productId, active: true, ...scope(user) } }))) throw new NotFoundException('Product unavailable');
      await db.cartItem.upsert({ where: key, create: { userId: user.id, productId, quantity }, update: { quantity } });
    }
    return { ok: true };
  }

  @Post('orders')
  async place(@Req() { user }: any) {
    need(user, 'BUYER');
    return db.$transaction(async (tx) => {
      const cart = await tx.cartItem.findMany({ where: { userId: user.id }, include: { product: true }, orderBy: { productId: 'asc' } });
      const gone = await tx.cartItem.deleteMany({ where: { userId: user.id } });
      if (!cart.length || gone.count !== cart.length) throw new Bad('Your cart is empty or changed. Refresh and try again.');
      for (const { product: p, quantity } of cart) {
        const n = await tx.$executeRaw`UPDATE "Product" SET reserved = reserved + ${quantity} WHERE id = ${p.id} AND active AND stock - reserved >= ${quantity}`;
        if (!n) throw new Bad(`Not enough stock for ${p.name}`);
      }
      const sum = totals(cart.map(({ product: p, quantity }) => ({ price: Number(p.price), taxRate: Number(p.taxRate), quantity })));
      return tx.order.create({ data: { buyerId: user.id, distributorId: user.distributorId, ...sum,
        items: { create: cart.map(({ product: p, quantity }) => ({ productId: p.id, name: p.name, unitPrice: p.price, taxRate: p.taxRate, quantity })) } } });
    });
  }

  @Get('orders')
  orders(@Req() { user }: any) {
    return db.order.findMany({ where: user.role === 'BUYER' ? { buyerId: user.id } : scope(user),
      include: { items: true, invoice: true, buyer: { select: { name: true, email: true } }, distributor: { select: { name: true, gstin: true, address: true } } },
      orderBy: { createdAt: 'desc' }, take: 100 });
  }

  @Patch('orders/:id')
  async move(@Req() { user }: any, @Param('id') id: string, @Body() b: any) {
    const to = String(b.status);
    const order = await db.order.findFirst({ where: { id, ...(user.role === 'BUYER' ? { buyerId: user.id } : scope(user)) }, include: { items: true } });
    if (!order) throw new NotFoundException();
    const cancel = to === 'CANCELLED' && canCancel(user.role, order.status);
    if (!cancel && !(user.role === 'DISTRIBUTOR_ADMIN' && NEXT[order.status] === to)) throw new Bad('That status change is not allowed');
    await db.$transaction(async (tx) => {
      const r = await tx.order.updateMany({ where: { id, status: order.status }, data: { status: to as any } });
      if (!r.count) throw new Bad('Order already changed. Refresh and try again.');
      if (to === 'APPROVED') await tx.invoice.create({ data: { orderId: id, number: `INV-${String(order.number).padStart(6, '0')}` } });
      for (const i of [...order.items].sort((a, c) => a.productId.localeCompare(c.productId))) {
        if (cancel) await tx.product.update({ where: { id: i.productId }, data: { reserved: { decrement: i.quantity } } });
        if (to === 'SHIPPED') {
          await tx.product.update({ where: { id: i.productId }, data: { stock: { decrement: i.quantity }, reserved: { decrement: i.quantity } } });
          await tx.stockMovement.create({ data: { productId: i.productId, change: -i.quantity, reason: `Order #${order.number} shipped`, actorId: user.id } });
        }
      }
    });
    await audit({ ...user, distributorId: order.distributorId }, to, 'Order', id);
    return { ok: true };
  }

  @Get('audit')
  async log(@Req() { user }: any) {
    need(user, 'SUPER_ADMIN', 'DISTRIBUTOR_ADMIN');
    const rows = await db.auditLog.findMany({ where: scope(user), orderBy: { createdAt: 'desc' }, take: 100 });
    const people = await db.user.findMany({ where: { id: { in: rows.map((r) => r.actorId) } }, select: { id: true, name: true } });
    return rows.map((r) => ({ ...r, actor: people.find((p) => p.id === r.actorId)?.name ?? 'Unknown' }));
  }
}

@Module({ controllers: [Public, Private, Shop] })
class AppModule {}

async function bootstrap() {
  if (SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  mkdirSync(UPLOADS, { recursive: true });
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(4000, '0.0.0.0');
}
bootstrap();
