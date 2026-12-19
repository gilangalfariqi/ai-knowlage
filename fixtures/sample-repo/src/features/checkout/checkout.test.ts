import { calculateCheckout } from './checkout.js';

export function runCheckoutSmoke(): boolean {
  const summary = calculateCheckout(
    [{ sku: 'BOOK-1', name: 'Clean Context', unitPrice: 100_000, quantity: 2 }],
    10,
  );
  return summary.total === 180_000;
}
