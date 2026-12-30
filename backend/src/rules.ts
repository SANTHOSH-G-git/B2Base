export const NEXT: Record<string, string> = { PLACED: 'APPROVED', APPROVED: 'PACKED', PACKED: 'SHIPPED', SHIPPED: 'DELIVERED' };

export function canCancel(role: string, status: string) {
  if (role === 'BUYER') return status === 'PLACED';
  return role === 'DISTRIBUTOR_ADMIN' && ['PLACED', 'APPROVED', 'PACKED'].includes(status);
}

/** Works in paise to avoid rounding drift. GST is rounded per line. */
export function totals(lines: { price: number; taxRate: number; quantity: number }[]) {
  let sub = 0, tax = 0;
  for (const l of lines) {
    const line = Math.round(l.price * 100) * l.quantity;
    sub += line;
    tax += Math.round((line * l.taxRate) / 100);
  }
  return { subtotal: sub / 100, tax: tax / 100, total: (sub + tax) / 100 };
}
