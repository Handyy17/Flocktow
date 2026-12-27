import { LineChart } from "@/components/line-chart";
import type { trend } from "./model";

export function TrendChart({ points }: { points: ReturnType<typeof trend> }) {
  return <LineChart labels={points.map(p => p.label)} series={[
    { name: "Revenue", values: points.map(p => p.revenue), fill: true },
    { name: "Profit Kotor", values: points.map(p => p.profit) },
  ]} />;
}
