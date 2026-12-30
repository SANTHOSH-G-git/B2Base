import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const db = new PrismaClient();

async function main() {
  // Idempotent: skip work (and expensive bcrypt hashing) if database is already seeded.
  if ((await db.user.count()) > 0) return;

  const password = process.env.SEED_PASSWORD ?? '';
  if (password.length < 8) throw new Error('SEED_PASSWORD must be at least 8 characters');
  const passwordHash = await bcrypt.hash(password, 12);

  await db.user.create({
    data: { email: 'super@demo.in', name: 'Super Admin', role: 'SUPER_ADMIN', passwordHash },
  });

  const tenants = [
    { name: 'Southline Supplies', gstin: '29AABCS1429B1ZB', address: '42 Industrial Estate, Bengaluru, KA 560058' },
    { name: 'Metro Wholesale', gstin: '27AADCM9821K1Z4', address: '18 Logistics Hub, Navi Mumbai, MH 400703' },
    { name: 'Peak Peripherals', gstin: '07AAECP4510R1Z9', address: '9 Okhla Phase III, New Delhi, DL 110020' },
  ];

  const catalog = [
    { skuSuffix: 1, name: 'Energy drink case', category: 'Beverages', price: 500, taxRate: 18, stock: 40, desc: 'Pack of 24 × 250 ml cans for retail shelves.' },
    { skuSuffix: 2, name: 'Snack box', category: 'Snacks', price: 750, taxRate: 12, stock: 23, desc: 'Assorted savoury carton, 30 sealed pouches.' },
    { skuSuffix: 3, name: 'Gaming mouse', category: 'Electronics', price: 1000, taxRate: 18, stock: 6, desc: 'Ergonomic wired optical mouse, 1-year warranty.' },
  ];

  for (const [i, tenant] of tenants.entries()) {
    const dist = await db.distributor.create({
      data: {
        name: tenant.name,
        gstin: tenant.gstin,
        address: tenant.address,
        users: {
          create: [
            { email: `admin${i + 1}@demo.in`, name: `${tenant.name} Admin`, role: 'DISTRIBUTOR_ADMIN', passwordHash },
            { email: `buyer${i + 1}@demo.in`, name: `Demo Buyer ${i + 1}`, role: 'BUYER', passwordHash },
          ],
        },
      },
      include: { users: true },
    });

    const admin = dist.users.find((u) => u.role === 'DISTRIBUTOR_ADMIN')!;
    const categoryIds = new Map<string, string>();
    for (const catName of ['Beverages', 'Snacks', 'Electronics']) {
      const cat = await db.category.create({ data: { name: catName, distributorId: dist.id } });
      categoryIds.set(catName, cat.id);
    }

    for (const item of catalog) {
      await db.product.create({
        data: {
          sku: `D${i + 1}-${item.skuSuffix}`,
          name: item.name,
          description: item.desc,
          price: item.price,
          taxRate: item.taxRate,
          stock: item.stock,
          distributorId: dist.id,
          categoryId: categoryIds.get(item.category),
          movements: { create: { change: item.stock, reason: 'Opening stock', actorId: admin.id } },
        },
      });
    }
  }
}

main().finally(() => db.$disconnect());
