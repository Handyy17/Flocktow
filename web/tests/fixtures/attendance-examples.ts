// Same five hosts and eight November dates as the HTML reference.
export const hostExamples = ["Nabila", "Aldo", "Maya", "Rafi", "Cindy"].map((name, i) => ({
  id: `64000000-0000-4000-8000-00000000000${i + 1}`, name, version: 1, active: true,
  platform: ["TikTok", "Shopee", "Instagram"][i % 3],
  days: [1, 2, 3, 4, 5, 6, 7], shiftStart: ["09:00", "13:00", "16:00", "19:00", "10:00"][i],
  shiftEnd: ["17:00", "21:00", "00:00", "03:00", "18:00"][i],
}));
export const attendanceExamples = Array.from({ length: 40 }, (_, i) => {
  const host = hostExamples[i % 5], day = 2 + Math.floor(i / 5) * 3;
  const date = `2026-11-${String(day).padStart(2, "0")}`;
  const start = Date.parse(`${date}T${host.shiftStart}:00+07:00`);
  return {
    id: `65000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, date, hostId: host.id, version: 1,
    status: "Selesai", shiftStart: host.shiftStart, shiftEnd: host.shiftEnd,
    checkIn: new Date(start + ((day + i % 5) % 3) * 420000).toISOString(), checkOut: new Date(start + 28800000).toISOString(),
  };
});
