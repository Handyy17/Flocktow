import { Stock } from "@/features/inventory/stock";
import { inventory } from "@/features/inventory/queries";

export default async function StockPage({ searchParams }: PageProps<"/stok">) {
  const [catalog, params] = await Promise.all([inventory(), searchParams]);
  // Only the stage 1 preview can open an edit form from a demo dashboard ID.
  const edit = catalog.mode === "demo" && typeof params.edit === "string" ? params.edit : undefined;
  return <Stock catalog={catalog} edit={edit} />;
}
