import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:4000';
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? '';
const db = new PrismaClient();
const runId = `t${Date.now()}`;

async function req(path: string, opts: { method?: string; body?: any; cookie?: string } = {}) {
  const isForm = opts.body instanceof FormData;
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined && !isForm) headers['content-type'] = 'application/json';
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body === undefined ? undefined : isForm ? opts.body : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, json };
}

async function login(email: string, password = SEED_PASSWORD) {
  const res = await req('/auth/login', { method: 'POST', body: { email, password } });
  assert.equal(res.status, 201, `Login failed for ${email}: ${JSON.stringify(res.json)}`);
  const setCookie = res.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /HttpOnly/i, 'Session cookie must be HttpOnly');
  assert.match(setCookie, /SameSite=Strict/i, 'Session cookie must be SameSite=Strict');
  const token = /token=([^;]+)/.exec(setCookie)?.[1];
  assert.ok(token, 'Expected JWT token cookie');
  return `token=${token}`;
}

const createdDistributorIds: string[] = [];
const createdUserIds: string[] = [];
const createdProductIds: string[] = [];
const createdCategoryIds: string[] = [];

let superCookie = '';
let admin1Cookie = '';
let admin2Cookie = '';
let buyer1Cookie = '';
let buyer2Cookie = '';
let distAId = '';
let distBId = '';

before(async () => {
  assert.ok(SEED_PASSWORD.length >= 8, 'SEED_PASSWORD must be set in environment');
  superCookie = await login('super@demo.in');

  // Create two isolated test distributors (A & B) with admins & buyers so demo data is untouched.
  const dA = await req('/distributors', {
    method: 'POST',
    cookie: superCookie,
    body: {
      name: `Test Dist A ${runId}`,
      gstin: '29TESTA0001A1Z1',
      address: '1 Test Park, Bengaluru',
      adminName: 'Admin A',
      email: `adminA-${runId}@test.in`,
      password: SEED_PASSWORD,
    },
  });
  assert.equal(dA.status, 201);
  distAId = dA.json.id;
  createdDistributorIds.push(distAId);

  const dB = await req('/distributors', {
    method: 'POST',
    cookie: superCookie,
    body: {
      name: `Test Dist B ${runId}`,
      gstin: '27TESTB0002B1Z2',
      address: '2 Test Hub, Mumbai',
      adminName: 'Admin B',
      email: `adminB-${runId}@test.in`,
      password: SEED_PASSWORD,
    },
  });
  assert.equal(dB.status, 201);
  distBId = dB.json.id;
  createdDistributorIds.push(distBId);

  admin1Cookie = await login(`adminA-${runId}@test.in`);
  admin2Cookie = await login(`adminB-${runId}@test.in`);

  const b1 = await req('/buyers', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Buyer A1', email: `buyerA1-${runId}@test.in`, password: SEED_PASSWORD },
  });
  assert.equal(b1.status, 201);
  createdUserIds.push(b1.json.id);

  const b2 = await req('/buyers', {
    method: 'POST',
    cookie: admin2Cookie,
    body: { name: 'Buyer B1', email: `buyerB1-${runId}@test.in`, password: SEED_PASSWORD },
  });
  assert.equal(b2.status, 201);
  createdUserIds.push(b2.json.id);

  buyer1Cookie = await login(`buyerA1-${runId}@test.in`);
  buyer2Cookie = await login(`buyerB1-${runId}@test.in`);
});

after(async () => {
  // Clean up all synthetic test records in FK-safe order.
  if (createdDistributorIds.length) {
    const users = await db.user.findMany({ where: { distributorId: { in: createdDistributorIds } }, select: { id: true } });
    const allUserIds = [...new Set([...createdUserIds, ...users.map((u) => u.id)])];
    await db.invoice.deleteMany({ where: { distributorId: { in: createdDistributorIds } } });
    await db.order.deleteMany({ where: { distributorId: { in: createdDistributorIds } } });
    await db.cartItem.deleteMany({ where: { userId: { in: allUserIds } } });
    await db.stockMovement.deleteMany({ where: { product: { distributorId: { in: createdDistributorIds } } } });
    await db.productImage.deleteMany({ where: { product: { distributorId: { in: createdDistributorIds } } } });
    await db.product.deleteMany({ where: { distributorId: { in: createdDistributorIds } } });
    await db.category.deleteMany({ where: { distributorId: { in: createdDistributorIds } } });
    await db.auditLog.deleteMany({ where: { distributorId: { in: createdDistributorIds } } });
    await db.user.deleteMany({ where: { id: { in: allUserIds } } });
    await db.distributor.deleteMany({ where: { id: { in: createdDistributorIds } } });
  }
  await db.$disconnect();
});

test('health endpoint returns ok with security headers', async () => {
  const res = await req('/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'ok');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('authentication enforces valid sessions and logout clears cookie', async () => {
  const unauth = await req('/products');
  assert.equal(unauth.status, 401);

  const bad = await req('/auth/login', {
    method: 'POST',
    body: { email: `missing-${runId}@test.in`, password: 'wrongpassword' },
  });
  assert.equal(bad.status, 401);

  const out = await req('/auth/logout', { method: 'POST', cookie: buyer1Cookie });
  assert.equal(out.status, 201);
  assert.match(out.headers.get('set-cookie') ?? '', /token=;/);
});

test('role-based access blocks unauthorized actions', async () => {
  const buyerCreateProd = await req('/products', {
    method: 'POST',
    cookie: buyer1Cookie,
    body: { name: 'Hack', sku: 'H1', price: 10, taxRate: 18, stock: 5 },
  });
  assert.equal(buyerCreateProd.status, 403);

  const adminCreateDist = await req('/distributors', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Rogue', adminName: 'R', email: `rogue-${runId}@test.in`, password: SEED_PASSWORD },
  });
  assert.equal(adminCreateDist.status, 403);

  const superCart = await req('/cart', { cookie: superCookie });
  assert.equal(superCart.status, 403);

  const buyerAudit = await req('/audit', { cookie: buyer1Cookie });
  assert.equal(buyerAudit.status, 403);
});

test('validation rejects malformed inputs, floats, bad uploads, and returns 404 on unknown IDs', async () => {
  const negPrice = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Neg', sku: `NEG-${runId}`, price: -5, taxRate: 18, stock: 1 },
  });
  assert.equal(negPrice.status, 400);

  const floatStock = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Float', sku: `FLT-${runId}`, price: 100, taxRate: 18, stock: 1.5 },
  });
  assert.equal(floatStock.status, 400);

  const prod = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Valid Item', sku: `VAL-${runId}`, description: 'Clean test SKU', price: 100, taxRate: 18, stock: 10 },
  });
  assert.equal(prod.status, 201);
  createdProductIds.push(prod.json.id);

  const dupSku = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Dup Item', sku: `VAL-${runId}`, price: 100, taxRate: 18, stock: 5 },
  });
  assert.equal(dupSku.status, 400);

  const floatCart = await req('/cart', {
    method: 'POST',
    cookie: buyer1Cookie,
    body: { productId: prod.json.id, quantity: 2.7 },
  });
  assert.equal(floatCart.status, 400);

  const form = new FormData();
  form.append('photo', new Blob(['not-an-image'], { type: 'image/png' }), 'fake.png');
  const badPhoto = await req(`/products/${prod.json.id}/photo`, { method: 'POST', cookie: admin1Cookie, body: form });
  assert.equal(badPhoto.status, 400);

  const unknownDist = await req('/distributors/00000000-0000-0000-0000-000000000000', {
    method: 'PATCH',
    cookie: superCookie,
    body: { active: false },
  });
  assert.equal(unknownDist.status, 404);
});

test('cross-distributor tenant isolation prevents reading or mutating another tenant data', async () => {
  const catB = await req('/categories', {
    method: 'POST',
    cookie: admin2Cookie,
    body: { name: `B-Only-${runId}` },
  });
  assert.equal(catB.status, 201);
  createdCategoryIds.push(catB.json.id);

  const prodB = await req('/products', {
    method: 'POST',
    cookie: admin2Cookie,
    body: { name: 'Secret B Product', sku: `B-${runId}`, price: 250, taxRate: 18, stock: 20, categoryId: catB.json.id },
  });
  assert.equal(prodB.status, 201);
  createdProductIds.push(prodB.json.id);

  // Admin A cannot assign Distributor B's category
  const crossCat = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Cross Cat', sku: `XC-${runId}`, price: 100, taxRate: 18, stock: 5, categoryId: catB.json.id },
  });
  assert.equal(crossCat.status, 400);

  // Admin A cannot edit, adjust stock, or read stock movements of Distributor B's product
  assert.equal(
    (await req(`/products/${prodB.json.id}`, { method: 'PATCH', cookie: admin1Cookie, body: { name: 'Hijack', price: 1, taxRate: 0, lowStockAt: 1, active: true } })).status,
    404,
  );
  assert.equal(
    (await req(`/products/${prodB.json.id}/stock`, { method: 'POST', cookie: admin1Cookie, body: { change: 5, reason: 'Hijack' } })).status,
    404,
  );
  assert.equal((await req(`/products/${prodB.json.id}/movements`, { cookie: admin1Cookie })).status, 404);

  // Buyer A cannot add Distributor B's product to cart
  assert.equal(
    (await req('/cart', { method: 'POST', cookie: buyer1Cookie, body: { productId: prodB.json.id, quantity: 1 } })).status,
    404,
  );

  // Buyer B places an order; Admin A and Buyer A cannot view or mutate it
  assert.equal((await req('/cart', { method: 'POST', cookie: buyer2Cookie, body: { productId: prodB.json.id, quantity: 2 } })).status, 201);
  const orderB = await req('/orders', { method: 'POST', cookie: buyer2Cookie });
  assert.equal(orderB.status, 201);
  assert.equal(orderB.json.number, 1, 'Per-tenant order numbering must start at 1 for Distributor B');

  assert.equal((await req(`/orders/${orderB.json.id}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'APPROVED' } })).status, 404);
  assert.equal((await req(`/orders/${orderB.json.id}`, { method: 'PATCH', cookie: buyer1Cookie, body: { status: 'CANCELLED' } })).status, 404);

  const ordersA = await req('/orders', { cookie: admin1Cookie });
  assert.ok(!ordersA.json.some((o: any) => o.id === orderB.json.id), 'Admin A must not see Distributor B orders');
});

test('order lifecycle freezes prices & invoice snapshot, updates stock atomically, and logs movements', async () => {
  const prod = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Lifecycle Widget', sku: `LC-${runId}`, price: 200, taxRate: 18, stock: 10 },
  });
  assert.equal(prod.status, 201);
  const pid = prod.json.id;

  // Place order for 3 units -> reserved = 3, stock = 10
  await req('/cart', { method: 'POST', cookie: buyer1Cookie, body: { productId: pid, quantity: 3 } });
  const orderRes = await req('/orders', { method: 'POST', cookie: buyer1Cookie });
  assert.equal(orderRes.status, 201);
  assert.equal(orderRes.json.number, 1, 'Per-tenant order numbering must start at 1 for Distributor A');
  assert.equal(Number(orderRes.json.subtotal), 600);
  assert.equal(Number(orderRes.json.tax), 108);
  assert.equal(Number(orderRes.json.total), 708);
  const oid = orderRes.json.id;

  // Stock cannot be reduced below reserved (10 - 8 = 2 < 3)
  const dropBelow = await req(`/products/${pid}/stock`, {
    method: 'POST',
    cookie: admin1Cookie,
    body: { change: -8, reason: 'Bad adjustment' },
  });
  assert.equal(dropBelow.status, 400);

  // Admin edits price BEFORE approval -> order remains frozen at 200
  await req(`/products/${pid}`, {
    method: 'PATCH',
    cookie: admin1Cookie,
    body: { name: 'Lifecycle Widget', price: 999, taxRate: 18, lowStockAt: 2, active: true },
  });

  // Approve -> creates invoice with per-tenant number INV-000001 and frozen seller snapshot
  assert.equal((await req(`/orders/${oid}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'APPROVED' } })).status, 200);

  // Change distributor GSTIN & address AFTER approval -> issued invoice snapshot MUST stay frozen
  await req('/me/distributor', {
    method: 'PATCH',
    cookie: admin1Cookie,
    body: { gstin: '29CHNGD9999A1Z9', address: 'New Address, Mysuru' },
  });

  // Pack -> Ship -> Deliver
  assert.equal((await req(`/orders/${oid}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'PACKED' } })).status, 200);
  assert.equal((await req(`/orders/${oid}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'SHIPPED' } })).status, 200);
  // Cancel after shipping must fail
  assert.equal((await req(`/orders/${oid}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'CANCELLED' } })).status, 400);
  assert.equal((await req(`/orders/${oid}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'DELIVERED' } })).status, 200);

  const orders = await req('/orders', { cookie: buyer1Cookie });
  const o = orders.json.find((x: any) => x.id === oid);
  assert.equal(Number(o.items[0].unitPrice), 200, 'OrderItem unitPrice must stay frozen');
  assert.equal(o.invoice.number, 'INV-000001');
  assert.equal(o.invoice.sellerGstin, '29TESTA0001A1Z1', 'Invoice seller GSTIN snapshot must stay frozen');
  assert.equal(o.invoice.sellerAddress, '1 Test Park, Bengaluru', 'Invoice seller address snapshot must stay frozen');

  const pAfter = await db.product.findUnique({ where: { id: pid } });
  assert.equal(pAfter?.stock, 7);
  assert.equal(pAfter?.reserved, 0);

  const moves = await req(`/products/${pid}/movements`, { cookie: admin1Cookie });
  assert.equal(moves.status, 200);
  assert.ok(moves.json.some((m: any) => m.change === 10 && m.reason === 'Opening stock'));
  assert.ok(moves.json.some((m: any) => m.change === -3 && /shipped/i.test(m.reason)));

  // Cancel test: reserve 2, then buyer cancels -> reserved returns to 0
  await req('/cart', { method: 'POST', cookie: buyer1Cookie, body: { productId: pid, quantity: 2 } });
  const o2 = await req('/orders', { method: 'POST', cookie: buyer1Cookie });
  assert.equal(o2.status, 201);
  assert.equal((await db.product.findUnique({ where: { id: pid } }))?.reserved, 2);
  assert.equal((await req(`/orders/${o2.json.id}`, { method: 'PATCH', cookie: buyer1Cookie, body: { status: 'CANCELLED' } })).status, 200);
  assert.equal((await db.product.findUnique({ where: { id: pid } }))?.reserved, 0);
});

test('database CHECK constraints prevent invalid stock states directly', async () => {
  const p = await db.product.findFirst({ where: { distributorId: distAId } });
  assert.ok(p);
  await assert.rejects(
    db.$executeRaw`UPDATE "Product" SET reserved = stock + 1 WHERE id = ${p.id}`,
    /Product_stock_gte_reserved|check constraint/i,
  );
  await assert.rejects(
    db.$executeRaw`UPDATE "Product" SET stock = -1 WHERE id = ${p.id}`,
    /Product_stock_non_negative|check constraint/i,
  );
});

test('concurrency: 12 simultaneous buyers racing for 5 units result in exactly 5 orders and 0 oversell', async () => {
  const prod = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Limited Flash SKU', sku: `RACE-${runId}`, price: 500, taxRate: 18, stock: 5 },
  });
  assert.equal(prod.status, 201);
  const pid = prod.json.id;

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 4);
  const cookies: string[] = [];
  for (let i = 0; i < 12; i++) {
    const email = `race-${i}-${runId}@test.in`;
    const u = await db.user.create({
      data: { name: `Race Buyer ${i}`, email, role: 'BUYER', distributorId: distAId, passwordHash },
    });
    createdUserIds.push(u.id);
    const cookie = await login(email);
    cookies.push(cookie);
    const added = await req('/cart', { method: 'POST', cookie, body: { productId: pid, quantity: 1 } });
    assert.equal(added.status, 201);
  }

  const start = Date.now();
  const results = await Promise.all(cookies.map((cookie) => req('/orders', { method: 'POST', cookie })));
  const elapsedMs = Date.now() - start;

  const succeeded = results.filter((r) => r.status === 201);
  const rejected = results.filter((r) => r.status === 400);
  console.log(`  [concurrency] 12 simultaneous buyers vs 5 stock -> ${succeeded.length} succeeded, ${rejected.length} rejected (${elapsedMs} ms)`);

  assert.equal(succeeded.length, 5, 'Exactly 5 orders must succeed');
  assert.equal(rejected.length, 7, 'Exactly 7 orders must be rejected');

  const pAfter = await db.product.findUnique({ where: { id: pid } });
  assert.equal(pAfter?.stock, 5);
  assert.equal(pAfter?.reserved, 5);

  // Verify unique sequential order numbers across all 5 concurrent winners
  const nums = succeeded.map((r) => r.json.number).sort((a, b) => a - b);
  assert.equal(new Set(nums).size, 5, 'Concurrent order numbers must all be unique');

  // Verify concurrent approval race on one order creates only 1 invoice
  const targetOrderId = succeeded[0].json.id;
  const approvals = await Promise.all(
    Array.from({ length: 5 }, () =>
      req(`/orders/${targetOrderId}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'APPROVED' } }),
    ),
  );
  assert.equal(approvals.filter((r) => r.status === 200).length, 1, 'Exactly 1 concurrent approval may win');
  assert.equal(await db.invoice.count({ where: { orderId: targetOrderId } }), 1, 'Exactly 1 invoice must exist');
});

async function order(productId: string, buyer = buyer1Cookie) {
  await req('/cart', { method: 'POST', cookie: buyer, body: { productId, quantity: 1 } });
  const res = await req('/orders', { method: 'POST', cookie: buyer });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json;
}

async function product(extra: object = {}) {
  const res = await req('/products', {
    method: 'POST',
    cookie: admin1Cookie,
    body: { name: 'Regression item', sku: `REG-${Math.random()}`, price: 100, taxRate: 18, stock: 20, ...extra },
  });
  assert.equal(res.status, 201, JSON.stringify(res.json));
  return res.json;
}

const approve = (id: string) =>
  req(`/orders/${id}`, { method: 'PATCH', cookie: admin1Cookie, body: { status: 'APPROVED' } });
const invoiceOf = (orderId: string) => db.invoice.findUniqueOrThrow({ where: { orderId } });
const seq = (n: string) => Number(n.replace('INV-', ''));

test('invoice numbers stay consecutive despite cancellations and out-of-order approval', async () => {
  const p = await product();
  const first = await order(p.id);
  const cancelled = await order(p.id);
  const last = await order(p.id);
  await req(`/orders/${cancelled.id}`, { method: 'PATCH', cookie: buyer1Cookie, body: { status: 'CANCELLED' } });
  assert.equal((await approve(last.id)).status, 200);
  assert.equal((await approve(first.id)).status, 200);
  assert.equal(seq((await invoiceOf(first.id)).number), seq((await invoiceOf(last.id)).number) + 1);
});

test('invoice snapshots HSN, buyer GSTIN and inter-state supply', async () => {
  const p = await product({ hsn: '8471' });
  const saved = await req('/me', {
    method: 'PATCH',
    cookie: buyer1Cookie,
    body: { name: 'Buyer A1', gstin: '27AAGFK2231M1Z6', address: 'Pune' },
  });
  assert.equal(saved.status, 200);
  const o = await order(p.id);
  assert.equal(o.items[0].hsn, '8471');
  await approve(o.id);
  const invoice = await invoiceOf(o.id);
  assert.equal(invoice.buyerGstin, '27AAGFK2231M1Z6');
  assert.equal(invoice.interState, true);

  const bad = await req('/me', { method: 'PATCH', cookie: buyer1Cookie, body: { name: 'Buyer A1', gstin: 'nope' } });
  assert.equal(bad.status, 400);
});

test('hidden products are excluded from the count and explained at checkout', async () => {
  const count = async () => (await req('/dashboard', { cookie: admin1Cookie })).json.products;
  const p = await product();
  await req('/cart', { method: 'POST', cookie: buyer1Cookie, body: { productId: p.id, quantity: 1 } });
  const before = await count();
  await req(`/products/${p.id}`, {
    method: 'PATCH',
    cookie: admin1Cookie,
    body: { name: p.name, price: 100, taxRate: 18, lowStockAt: 1, active: false },
  });
  assert.equal(await count(), before - 1);
  const res = await req('/orders', { method: 'POST', cookie: buyer1Cookie });
  assert.equal(res.status, 400);
  assert.match(res.json.message, /no longer available/);
  await req('/cart', { method: 'POST', cookie: buyer1Cookie, body: { productId: p.id, quantity: 0 } });
});

test('login limit cannot be bypassed by spoofing X-Forwarded-For', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) {
    const res = await fetch(`${BASE}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${i}` },
      body: JSON.stringify({ email: `spoof-${runId}@test.in`, password: 'wrongpassword' }),
    });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 429]);
});

test('a suspended distributor is refused at login', async () => {
  await req(`/distributors/${distBId}`, { method: 'PATCH', cookie: superCookie, body: { active: false } });
  const res = await req('/auth/login', { method: 'POST', body: { email: `adminB-${runId}@test.in`, password: SEED_PASSWORD } });
  assert.equal(res.status, 401);
  assert.match(res.json.message, /suspended/);
  assert.equal(res.headers.get('set-cookie'), null);
});
