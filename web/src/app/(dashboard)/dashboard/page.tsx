import { Shell } from "@/components/shell";
import { Dashboard } from "@/features/dashboard/dashboard";
import { Marketing } from "@/features/dashboard/marketing";

export default function DashboardPage() {
  return (
    <Shell>
      <Dashboard />
      <Marketing />
    </Shell>
  );
}
