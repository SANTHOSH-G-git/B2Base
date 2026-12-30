import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
const db = new PrismaClient();

async function main() {
  const password = process.env.SEED_PASSWORD ?? '';
  if (password.length < 8) throw new Error('SEED_PASSWORD must be at least 8 characters');
  const passwordHash = await bcrypt.hash(password, 12);
  if (await db.user.count()) return buyers(passwordHash);
  await db.user.create({ data: { email: 'super@demo.in', name: 'Super Admin', role: 'SUPER_ADMIN', passwordHash } });
  const names = ['Southline Supplies', 'Metro Wholesale', 'Peak Peripherals'];
  for (const [i, name] of names.entries()) {
    await db.distributor.create({ data: { name,
      users: { create: { email: `admin${i + 1}@demo.in`, name: `${name} Admin`, role: 'DISTRIBUTOR_ADMIN', passwordHash } },
      products: { create: ['Energy drink case', 'Snack box', 'Gaming mouse'].map((n, j) =>
        ({ sku: `D${i + 1}-${j + 1}`, name: n, price: 500 + j * 250, taxRate: 18, stock: 40 - j * 17 })) } } });
  }
  await buyers(passwordHash);
}

async function buyers(passwordHash: string) {
  for (const i of [1, 2, 3]) {
    const admin = await db.user.findUnique({ where: { email: `admin${i}@demo.in` } });
    if (admin) await db.user.upsert({ where: { email: `buyer${i}@demo.in` }, update: {},
      create: { email: `buyer${i}@demo.in`, name: `Demo Buyer ${i}`, role: 'BUYER', distributorId: admin.distributorId, passwordHash } });
  }
}
main().finally(() => db.$disconnect());
