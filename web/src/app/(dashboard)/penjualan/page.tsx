import { platforms } from "@/features/dashboard/model";
import { defaults, shipping } from "@/features/sales/model";
import { salesData } from "@/features/sales/queries";
import { Sales, SalesNotice } from "@/features/sales/sales";

export default async function SalesPage({ searchParams }: PageProps<"/penjualan">) {
  const [data, params] = await Promise.all([salesData(), searchParams]);
  if ("error" in data) return <SalesNotice message={data.error} />;
  const initial = { ...defaults,
    salesPlatform: platforms.find(p => p === params.salesPlatform) ?? "",
    salesShip: shipping.find(s => s === params.salesShip) ?? "",
  };
  return <Sales key={data.businessId} {...data} initial={initial} />;
}
