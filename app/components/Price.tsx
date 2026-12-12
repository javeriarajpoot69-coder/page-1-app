'use client';
// Shows a PKR price in the customer's chosen currency (Annexe A4).
// UK: GBP at (PKR / rate) x 1.02. If no up-to-date rate exists, PKR is shown.
import { formatMoney } from '@/app/lib/format';
import { pkrToGbp, useGbpRate, useRegion } from '@/app/lib/region';

export default function Price({ pkr, className }: { pkr: number | null | undefined; className?: string }) {
  const [region] = useRegion();
  const { rate } = useGbpRate();
  const amount = Number(pkr ?? 0);
  const text = region === 'UK' && rate
    ? formatMoney(pkrToGbp(amount, rate), 'GBP')
    : formatMoney(amount, 'PKR');
  return <span className={className} suppressHydrationWarning>{text}</span>;
}
