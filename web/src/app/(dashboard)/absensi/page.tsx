import { AttendanceNotice, AttendancePage } from "@/features/attendance/attendance";
import { attendanceData } from "@/features/attendance/queries";

export default async function Page() {
  const data = await attendanceData();
  return "error" in data ? <AttendanceNotice message={data.error} /> : <AttendancePage key={data.businessId} {...data} />;
}
