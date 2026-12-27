import { Assets, AssetsNotice } from "@/features/assets/assets";
import { assetsData } from "@/features/assets/queries";
import { withSidebar } from "@/features/dashboard/queries";

export default async function AssetsPage() {
  const { data, sidebar } = await withSidebar("investasi", assetsData());
  return "error" in data ? <AssetsNotice message={data.error} /> : <Assets key={data.businessId} {...data} sidebar={sidebar} />;
}
