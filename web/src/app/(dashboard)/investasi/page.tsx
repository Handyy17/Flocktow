import { Assets, AssetsNotice } from "@/features/assets/assets";
import { assetsData } from "@/features/assets/queries";

export default async function AssetsPage() {
  const data = await assetsData();
  return "error" in data ? <AssetsNotice message={data.error} /> : <Assets key={data.businessId} {...data} />;
}
