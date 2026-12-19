export function formatIdr(amount: number): string {
  if (!Number.isFinite(amount)) {
    throw new RangeError('Amount must be a finite number');
  }
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

export function applyPercentDiscount(subtotal: number, percent: number): number {
  if (percent < 0 || percent > 100) {
    throw new RangeError('Discount percent must be between 0 and 100');
  }
  return Math.round(subtotal * (1 - percent / 100));
}
