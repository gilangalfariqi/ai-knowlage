import { applyPercentDiscount, formatIdr } from '../../lib/currency.js';

export interface CartItem {
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface CheckoutSummary {
  subtotal: number;
  total: number;
  formattedTotal: string;
}

export function calculateCheckout(items: CartItem[], discountPercent = 0): CheckoutSummary {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const total = applyPercentDiscount(subtotal, discountPercent);
  return {
    subtotal,
    total,
    formattedTotal: formatIdr(total),
  };
}
