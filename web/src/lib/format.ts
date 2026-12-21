const day = 86_400_000;
const idNumber = new Intl.NumberFormat("id-ID");
const dateLabel = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric",
});
const jakarta = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta" });
const timestamp = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

export const dateTime = (iso: string) => timestamp.format(new Date(iso));
export const number = (n: number) => idNumber.format(n);
export const money = (n: number) => `Rp${number(Math.round(n))}`;
export const percent = (value: number, total: number) =>
  total ? `${(100 * value / total).toFixed(1).replace(".", ",")}%` : "—";
export const dateFmt = (iso: string) => dateLabel.format(new Date(`${iso}T00:00:00Z`));
export const today = (now = new Date()) => jakarta.format(now);
export const dateAt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const daysAfter = (iso: string, days: number) => dateAt(Date.parse(iso) + days * day);

export function briefMoney(value: number) {
  const n = Math.abs(value);
  const label = n >= 1e9 ? `Rp${(n / 1e9).toFixed(1)} M`
    : n >= 1e6 ? `Rp${(n / 1e6).toFixed(1)} jt`
    : n >= 1e3 ? `Rp${(n / 1e3).toFixed(0)} rb` : money(n);
  return value < 0 ? `-${label}` : label;
}
