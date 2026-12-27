import { Stock } from "@/features/inventory/stock";
import { inventory } from "@/features/inventory/queries";
import { withSidebar } from "@/features/dashboard/queries";

export default async function StockPage({ searchParams }: PageProps<"/stok">) {
  const [{ data: catalog, sidebar }, params] = await Promise.all([withSidebar("stok", inventory()), searchParams]);
  const edit = typeof params.edit === "string" ? params.edit : undefined;
  return <Stock catalog={catalog} sidebar={sidebar} edit={edit} />;
}
