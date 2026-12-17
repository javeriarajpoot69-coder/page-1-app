// Shared helpers for money and stock (Annexe A, FR19, FR23)

export type Currency = 'PKR' | 'GBP';

// FR23: always 2 decimal places with the correct symbol, e.g. Rs 8,500.00 or £22.67
export function formatMoney(amount: number | string | null | undefined, currency: Currency = 'PKR'): string {
  const value = Number(amount ?? 0).toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === 'GBP' ? `£${value}` : `Rs ${value}`;
}

type StockRow = { on_hand: number; reserved: number };

// Supabase may return the stock row as an object or a one-item array
export function availableOf(stock: StockRow | StockRow[] | null | undefined): number {
  const row = Array.isArray(stock) ? stock[0] : stock;
  if (!row) return 0;
  return Math.max(row.on_hand - row.reserved, 0);
}

// FR19: Out of stock at 0, "Only X left" at 1-5, otherwise the exact count ("23 in stock")
export function stockLabel(available: number): { text: string; className: string } {
  if (available <= 0) return { text: 'Out of stock', className: 'text-gray-500' };
  if (available <= 5) return { text: `Only ${available} left in stock`, className: 'text-amber-700' };
  return { text: `${available} in stock`, className: 'text-green-700' };
}