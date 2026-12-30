import { OrderStatus, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { copyFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import { isInterState, totals } from './rules';

const db = new PrismaClient();
const ASSETS = resolve('seed-assets');
const UPLOADS = resolve('uploads');

const tenants = [
  {
    name: 'Southline Supplies',
    gstin: '29AABCS1429B1ZB',
    address: '42 Industrial Estate, Bengaluru, KA 560058',
    buyer: { name: 'Kiran Traders', gstin: '29AAGFK2231M1Z6', address: '7 Market Road, Mysuru, KA 570001' },
  },
  {
    name: 'Metro Wholesale',
    gstin: '27AADCM9821K1Z4',
    address: '18 Logistics Hub, Navi Mumbai, MH 400703',
    // A Karnataka buyer of a Maharashtra seller, so this invoice shows IGST.
    buyer: { name: 'Deccan Retail', gstin: '29AACCD5120Q1Z3', address: '23 Station Road, Hubballi, KA 580020' },
  },
  {
    name: 'Peak Peripherals',
    gstin: '07AAECP4510R1Z9',
    address: '9 Okhla Phase III, New Delhi, DL 110020',
    buyer: { name: 'Capital Computers', gstin: '07AABFC8842L1Z1', address: '51 Nehru Place, New Delhi, DL 110019' },
  },
];

type SeedProduct = {
  skuSuffix: number;
  name: string;
  category: string;
  price: number;
  taxRate: number;
  stock: number;
  desc: string;
  image: string;
  hsn: string;
};

const BASE_CATALOG: SeedProduct[] = [
  {
    skuSuffix: 1, hsn: '2202',
    name: 'Energy drink case',
    category: 'Beverages',
    price: 500,
    taxRate: 18,
    stock: 40,
    desc: 'Pack of 24 × 250 ml energy drink cans for retail shelves.',
    image: 'energy-drink-case.jpg',
  },
  {
    skuSuffix: 2, hsn: '2106',
    name: 'Snack box',
    category: 'Pantry & Snacks',
    price: 750,
    taxRate: 18,
    stock: 23,
    desc: 'Assorted savoury snack carton with 30 sealed pouches.',
    image: 'snack-box.jpg',
  },
  {
    skuSuffix: 3, hsn: '8471',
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
  { skuSuffix: 4, hsn: '8518', name: 'Wireless Headphones', category: 'Electronics', price: 1899, taxRate: 18, stock: 35, desc: 'Over-ear Bluetooth headphones with soft cushions, 30h battery.', image: 'wireless-headphones.jpg' },
  { skuSuffix: 5, hsn: '8471', name: 'Wireless Optical Mouse', category: 'Electronics', price: 699, taxRate: 18, stock: 50, desc: 'Matte black ergonomic wireless mouse with silent scroll wheel.', image: 'wireless-mouse.jpg' },
  { skuSuffix: 6, hsn: '8471', name: 'Aluminum Mechanical Keyboard', category: 'Electronics', price: 2499, taxRate: 18, stock: 28, desc: 'Slim anodized wireless keyboard for office & workstation desks.', image: 'mechanical-keyboard.jpg' },
  { skuSuffix: 7, hsn: '8517', name: 'Dual-Band Wi-Fi Router', category: 'Electronics', price: 1799, taxRate: 18, stock: 22, desc: 'Compact mesh-ready dual-band wireless router for offices.', image: 'wifi-router.jpg' },
  { skuSuffix: 8, hsn: '8518', name: 'Portable Strap Speaker', category: 'Electronics', price: 1299, taxRate: 18, stock: 18, desc: 'Compact wireless speaker with leather carry strap.', image: 'portable-speaker.jpg' },
  { skuSuffix: 9, hsn: '9102', name: 'Chronograph Wristwatch', category: 'Electronics', price: 2199, taxRate: 18, stock: 14, desc: 'Stainless-steel analog chronograph watch with blue dial.', image: 'chronograph-watch.jpg' },
  { skuSuffix: 10, hsn: '9405', name: 'LED Desk Lamp', category: 'Office & Lighting', price: 899, taxRate: 12, stock: 30, desc: 'Adjustable matte metal study and office work lamp.', image: 'led-desk-lamp.jpg' },
  { skuSuffix: 11, hsn: '4820', name: 'Hardcover Notebook & Pen Set', category: 'Office & Lighting', price: 450, taxRate: 12, stock: 60, desc: 'Ruled executive notebook paired with a classic fountain pen.', image: 'notebook-pen-set.jpg' },
  { skuSuffix: 12, hsn: '4820', name: 'Office Desk Starter Kit', category: 'Office & Lighting', price: 1150, taxRate: 12, stock: 25, desc: 'Curated desk organizer, notebook, mug, and executive pen set.', image: 'office-desk-kit.jpg' },
  { skuSuffix: 13, hsn: '4202', name: 'Travel Laptop Backpack', category: 'Lifestyle & Utility', price: 1399, taxRate: 18, stock: 32, desc: 'Water-resistant 15.6-inch padded laptop commuter backpack.', image: 'travel-backpack.jpg' },
  { skuSuffix: 14, hsn: '7323', name: 'Insulated Steel Bottle', category: 'Lifestyle & Utility', price: 599, taxRate: 18, stock: 75, desc: 'Double-wall stainless steel flask with wood-grain finish, 750 ml.', image: 'steel-bottle.jpg' },
  { skuSuffix: 15, hsn: '9004', name: 'Polarised Classic Sunglasses', category: 'Lifestyle & Utility', price: 749, taxRate: 18, stock: 40, desc: 'Lightweight round-frame UV400 polarised sunglasses with case.', image: 'polarised-sunglasses.jpg' },
  { skuSuffix: 16, hsn: '0901', name: 'Roasted Coffee Beans (1 kg)', category: 'Beverages', price: 780, taxRate: 5, stock: 40, desc: 'Medium-dark arabica whole beans roasted fresh for cafes.', image: 'coffee-beans.jpg' },
  { skuSuffix: 17, hsn: '0901', name: 'Espresso Filter Coffee Pack', category: 'Beverages', price: 540, taxRate: 5, stock: 55, desc: 'Rich cafe-style roasted coffee blend, pack of 5 × 200 g.', image: 'filter-coffee.jpg' },
  { skuSuffix: 18, hsn: '0902', name: 'Assam Lemon Tea Pack', category: 'Beverages', price: 360, taxRate: 5, stock: 48, desc: 'Aromatic black tea with tangy citrus notes, 50 tea bags.', image: 'lemon-tea.jpg' },
  { skuSuffix: 19, hsn: '2101', name: 'Matcha Green Tea Premix', category: 'Beverages', price: 490, taxRate: 5, stock: 36, desc: 'Creamy stone-ground green tea premix sachets, box of 25.', image: 'matcha-premix.jpg' },
  { skuSuffix: 20, hsn: '2009', name: 'Cold-Pressed Juice Case', category: 'Beverages', price: 960, taxRate: 12, stock: 24, desc: 'Assorted 100% pure fruit & berry cold-pressed bottles (pack of 12).', image: 'cold-pressed-juice.jpg' },
  { skuSuffix: 21, hsn: '2009', name: 'Orange Juice Bottle Pack', category: 'Beverages', price: 820, taxRate: 12, stock: 7, desc: 'Glass-bottled sparkling orange juice case (pack of 12).', image: 'orange-juice.jpg' },
  { skuSuffix: 22, hsn: '0409', name: 'Raw Multiflora Honey (500 g)', category: 'Pantry & Snacks', price: 620, taxRate: 5, stock: 38, desc: 'Unprocessed forest multiflora honey in sealed glass jars.', image: 'raw-honey.jpg' },
  { skuSuffix: 23, hsn: '0813', name: 'Premium Mixed Dry Fruits (1 kg)', category: 'Pantry & Snacks', price: 980, taxRate: 5, stock: 19, desc: 'Roasted almonds, whole cashews, and Kashmiri walnuts pack.', image: 'mixed-dry-fruits.jpg' },
];

function copyAsset(filename: string): string | null {
  const src = resolve(ASSETS, filename);
  if (!existsSync(src)) return null;
  const targetName = `${randomUUID()}.jpg`;
  copyFileSync(src, resolve(UPLOADS, targetName));
  return targetName;
}

// Sample history so dashboards and invoices have something to show. Quantities follow catalog order.
const sampleOrders: { status: OrderStatus; quantities: number[] }[] = [
  { status: 'DELIVERED', quantities: [12, 6, 2] },
  { status: 'APPROVED', quantities: [8, 0, 1] },
  { status: 'PLACED', quantities: [4, 3, 0] },
];

async function main() {
  // Idempotent: skip work (and expensive bcrypt hashing) if database is already seeded.
  if ((await db.user.count()) > 0) return;

  const password = process.env.SEED_PASSWORD ?? '';
  if (password.length < 8) throw new Error('SEED_PASSWORD must be at least 8 characters');
  const passwordHash = await bcrypt.hash(password, 12);
  mkdirSync(UPLOADS, { recursive: true });

  // One transaction: a failed seed leaves an empty database that is retried on the next start.
  await db.$transaction(
    async (tx) => {
      await tx.user.create({
        data: { email: 'super@demo.in', name: 'Super Admin', role: 'SUPER_ADMIN', passwordHash },
      });

      for (const [i, tenant] of tenants.entries()) {
        const { buyer: buyerDetails, ...business } = tenant;
        // Southline carries the full range; the other two show the three core items.
        const catalog = i === 0 ? [...BASE_CATALOG, ...SOUTHLINE_EXTRA] : BASE_CATALOG;
        const dist = await tx.distributor.create({ data: business });
        const admin = await tx.user.create({
          data: { email: `admin${i + 1}@demo.in`, name: `${tenant.name} Admin`, role: 'DISTRIBUTOR_ADMIN', distributorId: dist.id, passwordHash },
        });
        const buyer = await tx.user.create({
          data: { email: `buyer${i + 1}@demo.in`, ...buyerDetails, role: 'BUYER', distributorId: dist.id, passwordHash },
        });

        const categoryIds = new Map<string, string>();
        for (const name of new Set(catalog.map((item) => item.category))) {
          const category = await tx.category.create({ data: { name, distributorId: dist.id } });
          categoryIds.set(name, category.id);
        }

        const products: { id: string }[] = [];
        for (const [j, item] of catalog.entries()) {
          const image = copyAsset(item.image);
          products.push(
            await tx.product.create({
              data: {
                sku: `D${i + 1}-${j + 1}`,
                name: item.name,
                description: item.desc,
                hsn: item.hsn,
                price: item.price,
                taxRate: item.taxRate,
                stock: item.stock,
                distributorId: dist.id,
                categoryId: categoryIds.get(item.category),
                ...(image ? { images: { create: { path: image, position: 0 } } } : {}),
                movements: { create: { change: item.stock, reason: 'Opening stock', actorId: admin.id } },
              },
            }),
          );
        }

        let invoiceSeq = 0;
        for (const [n, sample] of sampleOrders.entries()) {
          const lines = catalog
            .map((item, j) => ({ ...item, id: products[j].id, quantity: sample.quantities[j] }))
            .filter((l) => l.quantity > 0);
          const order = await tx.order.create({
            data: {
              number: n + 1,
              status: sample.status,
              buyerId: buyer.id,
              distributorId: dist.id,
              ...totals(lines),
              items: {
                create: lines.map((l) => ({
                  productId: l.id,
                  name: l.name,
                  hsn: l.hsn,
                  unitPrice: l.price,
                  taxRate: l.taxRate,
                  quantity: l.quantity,
                })),
              },
            },
          });

          for (const l of lines) {
            if (sample.status === 'DELIVERED') {
              await tx.product.update({ where: { id: l.id }, data: { stock: { decrement: l.quantity } } });
              await tx.stockMovement.create({
                data: { productId: l.id, change: -l.quantity, reason: `Order #${order.number} shipped`, actorId: admin.id },
              });
            } else {
              await tx.product.update({ where: { id: l.id }, data: { reserved: { increment: l.quantity } } });
            }
          }

          if (sample.status !== 'PLACED') {
            invoiceSeq += 1;
            await tx.invoice.create({
              data: {
                orderId: order.id,
                distributorId: dist.id,
                number: `INV-${String(invoiceSeq).padStart(6, '0')}`,
                sellerName: dist.name,
                sellerGstin: dist.gstin,
                sellerAddress: dist.address,
                buyerName: buyer.name,
                buyerEmail: buyer.email,
                buyerGstin: buyer.gstin,
                buyerAddress: buyer.address,
                interState: isInterState(dist.gstin, buyer.gstin),
              },
            });
            await tx.auditLog.create({
              data: { actorId: admin.id, distributorId: dist.id, action: sample.status, entity: 'Order', entityId: order.id },
            });
          }
        }
        await tx.distributor.update({ where: { id: dist.id }, data: { orderSeq: sampleOrders.length, invoiceSeq } });
      }
    },
    { timeout: 60_000 },
  );
}

main().finally(() => db.$disconnect());
