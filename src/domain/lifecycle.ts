import { MAX_QUANTITY, type Lifecycle, type Product } from './types';

const ALLOWED: Record<Lifecycle, Lifecycle[]> = {
  active: ['consumed', 'discarded'],
  consumed: ['active'],
  discarded: ['active'],
};

export function canTransition(from: Lifecycle, to: Lifecycle): boolean {
  return ALLOWED[from].includes(to);
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export type QuantityResult =
  { ok: true; quantity: number; depleted: boolean } | { ok: false; error: string };

/** Subtracts a consumed amount. Reaching exactly 0 means the batch is used up. */
export function consumeQuantity(
  product: Pick<Product, 'quantity'>,
  amount: number,
): QuantityResult {
  if (product.quantity === null)
    return { ok: false, error: 'This product has no quantity to adjust.' };
  if (!Number.isFinite(amount) || amount <= 0)
    return { ok: false, error: 'Enter an amount greater than zero.' };
  if (amount > product.quantity) {
    return { ok: false, error: `You only have ${product.quantity} left.` };
  }
  const quantity = round3(product.quantity - amount);
  return { ok: true, quantity, depleted: quantity === 0 };
}

export function setQuantity(value: number): QuantityResult {
  if (!Number.isFinite(value) || value < 0)
    return { ok: false, error: 'Quantity cannot be negative.' };
  if (value > MAX_QUANTITY) return { ok: false, error: 'That quantity is too large.' };
  const quantity = round3(value);
  return { ok: true, quantity, depleted: false };
}
