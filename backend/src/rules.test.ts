import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GSTIN, NEXT, canCancel, isInterState, totals } from './rules';

test('totals include GST without rounding drift', () => {
  assert.deepEqual(totals([{ price: 0.1, taxRate: 18, quantity: 3 }, { price: 999.99, taxRate: 5, quantity: 2 }]),
    { subtotal: 2000.28, tax: 100.05, total: 2100.33 });
});
test('orders move forward one step at a time', () => {
  assert.equal(NEXT.PLACED, 'APPROVED');
  assert.equal(NEXT.DELIVERED, undefined);
  assert.equal(NEXT.CANCELLED, undefined);
});
test('cancel rules depend on role and status', () => {
  assert.equal(canCancel('BUYER', 'PLACED'), true);
  assert.equal(canCancel('BUYER', 'APPROVED'), false);
  assert.equal(canCancel('DISTRIBUTOR_ADMIN', 'PACKED'), true);
  assert.equal(canCancel('DISTRIBUTOR_ADMIN', 'SHIPPED'), false);
  assert.equal(canCancel('SUPER_ADMIN', 'PLACED'), false);
});
test('GST is inter-state only when both state codes are known and differ', () => {
  assert.equal(isInterState('27AADCM9821K1Z4', '29AAGFK2231M1Z6'), true);
  assert.equal(isInterState('29AABCS1429B1ZB', '29AAGFK2231M1Z6'), false);
  assert.equal(isInterState('29AABCS1429B1ZB', null), false);
  assert.equal(GSTIN.test('29AABCS1429B1ZB'), true);
  assert.equal(GSTIN.test('NOT-A-GSTIN'), false);
});
