import type { LineItemUnit } from '../domain/types';

export function formatMoney(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
}

/** Inches with up to 2 decimals and no trailing zeros, e.g. 25.5" */
export function formatInches(value: number): string {
  return `${+value.toFixed(2)}"`;
}

export function formatNumber(value: number, maxDecimals = 2): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxDecimals }).format(value);
}

const UNIT_LABELS: Record<LineItemUnit, string> = { sqft: 'sq ft', lf: 'lin ft', each: 'ea', flat: 'flat' };
export const unitLabel = (unit: LineItemUnit) => UNIT_LABELS[unit];

/** "62.5 sq ft × $58.00/sq ft" - the explanation shown under each line item. */
export function describeLine(quantity: number, unit: LineItemUnit, rate: number, currency = 'USD'): string {
  const price = formatMoney(rate, currency);
  switch (unit) {
    case 'flat':
      return `${price} flat`;
    case 'each':
      return `${formatNumber(quantity)} × ${price} each`;
    default:
      return `${formatNumber(quantity)} ${unitLabel(unit)} × ${price}/${unitLabel(unit)}`;
  }
}
