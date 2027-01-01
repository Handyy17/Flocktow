import { AttendanceNotice, AttendancePage } from "@/features/attendance/attendance";
import { attendanceData } from "@/features/attendance/queries";
import { withSidebar } from "@/features/dashboard/queries";
import "@/styles/attendance.css";

export default async function Page() {
  const { data, sidebar } = await withSidebar("absensi", attendanceData());
  return "error" in data ? <AttendanceNotice message={data.error} /> : <AttendancePage key={data.businessId} {...data} sidebar={sidebar} />;
}
