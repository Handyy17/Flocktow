import { dateAt } from "../../lib/format";
import type { Range } from "../dashboard/model";

type Basis = { date: string; cost: number; residual: number; life: number };
const day = 86_400_000;
const cents = (n: number) => Math.round(n * 100);

// Per-asset amounts convert exactly to whole cents at the supported limits.
// Keep aggregates in cents through the final subtraction. Above 2^46 rupiah
// even the displayed number can lose a cent; the RPC enforces the same cap.
export function sumAssetCents(assets: Basis[], value: (a: Basis) => number) {
  const total = assets.reduce((sum, a) => sum + cents(value(a)), 0);
  if (!Number.isSafeInteger(total) || total > 7_000_000_000_000_000) throw Error("Total aset melampaui batas.");
  return total;
}

// Calendar anniversaries in UTC keep Jakarta business dates independent of
// the browser time zone. A fractional year uses the next anniversary interval.
function anniversary(start: number, years: number) {
  const d = new Date(start);
  return d.setUTCFullYear(d.getUTCFullYear() + years);
}

function endOfLife(start: number, life: number) {
  const years = Math.floor(life);
  const last = anniversary(start, years);
  if (years === life) return last;
  const days = (anniversary(start, years + 1) - last) / day;
  return last + Math.round(days * (Math.round(life * 10) % 10) / 10) * day;
}

// Round cumulative depreciation once at each boundary. Differences telescope
// across adjacent periods, including the final cent. The product may exceed 2^53.
function prorate(amount: number, numerator: number, denominator: number) {
  if (numerator <= 0 || denominator <= 0 || ![amount, numerator, denominator].every(Number.isSafeInteger)) return 0;
  const divisor = BigInt(denominator);
  return Number((BigInt(amount) * BigInt(numerator) + divisor / 2n) / divisor);
}

export function annualDepreciation(a: Basis) {
  return prorate(cents(a.cost) - cents(a.residual), 10, Math.round(a.life * 10)) / 100;
}

function accumulated(a: Basis, at: number) {
  const start = Date.parse(a.date);
  const end = endOfLife(start, a.life);
  const elapsed = (Math.min(at, end) - start) / day;
  return prorate(cents(a.cost) - cents(a.residual), elapsed, (end - start) / day);
}

// As in the HTML reference, book value is at the start of this date. The
// selected reporting period includes both the first and last business day.
export function bookValue(a: Basis, date: string) {
  return (cents(a.cost) - accumulated(a, Date.parse(date))) / 100;
}

export function depreciation(a: Basis, [from, to]: Range) {
  if (from > to) return 0;
  return (accumulated(a, Date.parse(to) + day) - accumulated(a, Date.parse(from))) / 100;
}

export function periodDepreciationCents(assets: Basis[], range: Range) {
  return sumAssetCents(assets, a => depreciation(a, range));
}

export function schedule(a: Basis) {
  const start = Date.parse(a.date);
  return Array.from({ length: Math.ceil(a.life) + 1 }, (_, i) => {
    const year = Math.min(i, a.life);
    const date = dateAt(endOfLife(start, year));
    return { id: date, year, date, book: bookValue(a, date) };
  });
}
