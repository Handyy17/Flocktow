import { Dashboard } from "@/features/dashboard/dashboard";
import { dashboardData } from "@/features/dashboard/queries";

export default async function DashboardPage() {
  const source = await dashboardData();
  return <Dashboard key={source.mode === "supabase" ? source.businessId : source.mode} source={source} />;
}
