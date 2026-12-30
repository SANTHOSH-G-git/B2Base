import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { copyFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';

const db = new PrismaClient();
const ASSETS = resolve('seed-assets');
const UPLOADS = resolve('uploads');

type SeedProduct = {
  skuSuffix: number;
  name: string;
  category: string;
  price: number;
  taxRate: number;
  stock: number;
  desc: string;
  image: string;
};

const BASE_CATALOG: SeedProduct[] = [
  {
    skuSuffix: 1,
    name: 'Energy drink case',
    category: 'Beverages',
    price: 500,
    taxRate: 18,
    stock: 40,
    desc: 'Pack of 24 × 250 ml energy drink cans for retail shelves.',
    image: 'energy-drink-case.jpg',
  },
  {
    skuSuffix: 2,
    name: 'Snack box',
    category: 'Pantry & Snacks',
    price: 750,
    taxRate: 18,
    stock: 23,
    desc: 'Assorted savoury snack carton with 30 sealed pouches.',
    image: 'snack-box.jpg',
  },
  {
    skuSuffix: 3,
    name: 'Gaming mouse',
    category: 'Electronics',
    price: 1000,
    taxRate: 18,
    stock: 6,
    desc: 'Ergonomic wired optical gaming mouse, 1-year warranty.',
    image: 'gaming-mouse.jpg',
  },
];

const SOUTHLINE_EXTRA: SeedProduct[] = [
  { skuSuffix: 4, name: 'Wireless Headphones', category: 'Electronics', price: 1899, taxRate: 18, stock: 35, desc: 'Over-ear Bluetooth headphones with soft cushions, 30h battery.', image: 'wireless-headphones.jpg' },
  { skuSuffix: 5, name: 'Wireless Optical Mouse', category: 'Electronics', price: 699, taxRate: 18, stock: 50, desc: 'Matte black ergonomic wireless mouse with silent scroll wheel.', image: 'wireless-mouse.jpg' },
  { skuSuffix: 6, name: 'Aluminum Mechanical Keyboard', category: 'Electronics', price: 2499, taxRate: 18, stock: 28, desc: 'Slim anodized wireless keyboard for office & workstation desks.', image: 'mechanical-keyboard.jpg' },
  { skuSuffix: 7, name: 'Dual-Band Wi-Fi Router', category: 'Electronics', price: 1799, taxRate: 18, stock: 22, desc: 'Compact mesh-ready dual-band wireless router for offices.', image: 'wifi-router.jpg' },
  { skuSuffix: 8, name: 'Portable Strap Speaker', category: 'Electronics', price: 1299, taxRate: 18, stock: 18, desc: 'Compact wireless speaker with leather carry strap.', image: 'portable-speaker.jpg' },
  { skuSuffix: 9, name: 'Chronograph Wristwatch', category: 'Electronics', price: 2199, taxRate: 18, stock: 14, desc: 'Stainless-steel analog chronograph watch with blue dial.', image: 'chronograph-watch.jpg' },
  { skuSuffix: 10, name: 'LED Desk Lamp', category: 'Office & Lighting', price: 899, taxRate: 12, stock: 30, desc: 'Adjustable matte metal study and office work lamp.', image: 'led-desk-lamp.jpg' },
  { skuSuffix: 11, name: 'Hardcover Notebook & Pen Set', category: 'Office & Lighting', price: 450, taxRate: 12, stock: 60, desc: 'Ruled executive notebook paired with a classic fountain pen.', image: 'notebook-pen-set.jpg' },
  { skuSuffix: 12, name: 'Office Desk Starter Kit', category: 'Office & Lighting', price: 1150, taxRate: 12, stock: 25, desc: 'Curated desk organizer, notebook, mug, and executive pen set.', image: 'office-desk-kit.jpg' },
  { skuSuffix: 13, name: 'Travel Laptop Backpack', category: 'Lifestyle & Utility', price: 1399, taxRate: 18, stock: 32, desc: 'Water-resistant 15.6-inch padded laptop commuter backpack.', image: 'travel-backpack.jpg' },
  { skuSuffix: 14, name: 'Insulated Steel Bottle', category: 'Lifestyle & Utility', price: 599, taxRate: 18, stock: 75, desc: 'Double-wall stainless steel flask with wood-grain finish, 750 ml.', image: 'steel-bottle.jpg' },
  { skuSuffix: 15, name: 'Polarised Classic Sunglasses', category: 'Lifestyle & Utility', price: 749, taxRate: 18, stock: 40, desc: 'Lightweight round-frame UV400 polarised sunglasses with case.', image: 'polarised-sunglasses.jpg' },
  { skuSuffix: 16, name: 'Roasted Coffee Beans (1 kg)', category: 'Beverages', price: 780, taxRate: 5, stock: 40, desc: 'Medium-dark arabica whole beans roasted fresh for cafes.', image: 'coffee-beans.jpg' },
  { skuSuffix: 17, name: 'Espresso Filter Coffee Pack', category: 'Beverages', price: 540, taxRate: 5, stock: 55, desc: 'Rich cafe-style roasted coffee blend, pack of 5 × 200 g.', image: 'filter-coffee.jpg' },
  { skuSuffix: 18, name: 'Assam Lemon Tea Pack', category: 'Beverages', price: 360, taxRate: 5, stock: 48, desc: 'Aromatic black tea with tangy citrus notes, 50 tea bags.', image: 'lemon-tea.jpg' },
  { skuSuffix: 19, name: 'Matcha Green Tea Premix', category: 'Beverages', price: 490, taxRate: 5, stock: 36, desc: 'Creamy stone-ground green tea premix sachets, box of 25.', image: 'matcha-premix.jpg' },
  { skuSuffix: 20, name: 'Cold-Pressed Juice Case', category: 'Beverages', price: 960, taxRate: 12, stock: 24, desc: 'Assorted 100% pure fruit & berry cold-pressed bottles (pack of 12).', image: 'cold-pressed-juice.jpg' },
  { skuSuffix: 21, name: 'Orange Juice Bottle Pack', category: 'Beverages', price: 820, taxRate: 12, stock: 7, desc: 'Glass-bottled sparkling orange juice case (pack of 12).', image: 'orange-juice.jpg' },
  { skuSuffix: 22, name: 'Raw Multiflora Honey (500 g)', category: 'Pantry & Snacks', price: 620, taxRate: 5, stock: 38, desc: 'Unprocessed forest multiflora honey in sealed glass jars.', image: 'raw-honey.jpg' },
  { skuSuffix: 23, name: 'Premium Mixed Dry Fruits (1 kg)', category: 'Pantry & Snacks', price: 980, taxRate: 5, stock: 19, desc: 'Roasted almonds, whole cashews, and Kashmiri walnuts pack.', image: 'mixed-dry-fruits.jpg' },
];

function copyAsset(filename: string): string | null {
  const src = resolve(ASSETS, filename);
  if (!existsSync(src)) return null;
  const targetName = `${randomUUID()}.jpg`;
  copyFileSync(src, resolve(UPLOADS, targetName));
  return targetName;
}

async function main() {
  // Idempotent: skip work (and expensive bcrypt hashing) if database is already seeded.
  if ((await db.user.count()) > 0) return;

  const password = process.env.SEED_PASSWORD ?? '';
  if (password.length < 8) throw new Error('SEED_PASSWORD must be at least 8 characters');
  const passwordHash = await bcrypt.hash(password, 12);
  mkdirSync(UPLOADS, { recursive: true });

  await db.user.create({
    data: { email: 'super@demo.in', name: 'Super Admin', role: 'SUPER_ADMIN', passwordHash },
  });

  const tenants = [
    {
      name: 'Southline Supplies',
      gstin: '29AABCS1429B1ZB',
      address: '42 Industrial Estate, Bengaluru, KA 560058',
      categories: ['Beverages', 'Pantry & Snacks', 'Electronics', 'Office & Lighting', 'Lifestyle & Utility'],
      catalog: [...BASE_CATALOG, ...SOUTHLINE_EXTRA],
    },
    {
      name: 'Metro Wholesale',
      gstin: '27AADCM9821K1Z4',
      address: '18 Logistics Hub, Navi Mumbai, MH 400703',
      categories: ['Beverages', 'Pantry & Snacks', 'Electronics'],
      catalog: BASE_CATALOG,
    },
    {
      name: 'Peak Peripherals',
      gstin: '07AAECP4510R1Z9',
      address: '9 Okhla Phase III, New Delhi, DL 110020',
      categories: ['Beverages', 'Pantry & Snacks', 'Electronics'],
      catalog: BASE_CATALOG,
    },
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
    for (const catName of tenant.categories) {
      const cat = await db.category.create({ data: { name: catName, distributorId: dist.id } });
      categoryIds.set(catName, cat.id);
    }

    for (const item of tenant.catalog) {
      const imagePath = copyAsset(item.image);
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
          ...(imagePath ? { images: { create: { path: imagePath, position: 0 } } } : {}),
        },
      });
    }
  }
}

main().finally(() => db.$disconnect());
