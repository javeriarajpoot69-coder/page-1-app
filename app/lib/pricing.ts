// Currency conversion (Annexe A4): GBP price = (PKR price / PKR-per-£1 rate) x margin
// Values are rounded half-up to 2 decimal places.

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function pkrToGbp(pkr: number, ratePkrPerGbp: number, margin = 1.02): number {
  return round2((pkr / ratePkrPerGbp) * margin);
}