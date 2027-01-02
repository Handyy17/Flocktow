// Same five hosts and eight November dates as the HTML reference.
export const hostExamples = ["Nabila", "Aldo", "Maya", "Rafi", "Cindy"].map((name, i) => ({
  id: `64000000-0000-4000-8000-00000000000${i + 1}`, name, version: 1, active: true,
  platform: ["TikTok", "Shopee", "Instagram"][i % 3],
  shifts: [{ shiftStart: ["09:00", "13:00", "16:00", "19:00", "10:00"][i], shiftEnd: ["17:00", "21:00", "00:00", "03:00", "18:00"][i],
    days: [1, 2, 3, 4, 5, 6, 7], location: "Studio" }],
}));
// These records predate the shift location.
export const attendanceExamples = Array.from({ length: 40 }, (_, i) => {
  const host = hostExamples[i % 5], { shiftStart, shiftEnd } = host.shifts[0], day = 2 + Math.floor(i / 5) * 3;
  const date = `2026-11-${String(day).padStart(2, "0")}`;
  const start = Date.parse(`${date}T${shiftStart}:00+07:00`);
  return {
    id: `65000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, date, hostId: host.id, version: 1,
    status: "Selesai", shiftStart, shiftEnd, location: null as string | null,
    checkIn: new Date(start + ((day + i % 5) % 3) * 420000).toISOString(), checkOut: new Date(start + 28800000).toISOString(),
  };
});

// Nabila works in the studio first and from home in the evening.
export const twoShifts = [
  { shiftStart: "09:00", shiftEnd: "12:00", days: [1, 2, 3, 4, 5, 6], location: "Studio" },
  { shiftStart: "19:00", shiftEnd: "22:00", days: [1, 3, 5, 6], location: "Rumah" },
];
export const twoShiftRecords = [["2026-12-18", 0, "09:00", "12:04"], ["2026-12-18", 1, "19:08", "22:00"], ["2026-12-19", 0, "09:02", "11:58"]]
  .map(([date, index, arrival, departure], i) => {
    const { shiftStart, shiftEnd, location } = twoShifts[Number(index)];
    return { id: `65000000-0000-4000-8000-00000000010${i}`, date: String(date), hostId: hostExamples[0].id, version: 1, status: "Selesai",
      shiftStart, shiftEnd, location, checkIn: `${date}T${arrival}:00+07:00`, checkOut: `${date}T${departure}:00+07:00` };
  });

// Saturday 19 December at 12.00 WIB: Nabila is live, Cindy works from home and
// Maya forgot to end both her shift and her live session yesterday.
const worked = ([
  [0, "2026-12-19", "Studio", "2026-12-19T08:56", null], [0, "2026-12-17", "Studio", "2026-12-17T09:08", "2026-12-17T17:02"],
  [4, "2026-12-19", "Rumah", "2026-12-19T10:07", null], [1, "2026-12-18", "Rumah", "2026-12-18T13:03", "2026-12-18T21:00"],
  [2, "2026-12-18", "Studio", "2026-12-18T16:02", null],
] as const).map(([index, date, location, arrival, departure], i) => {
  const { id: hostId, shifts: [{ shiftStart, shiftEnd }] } = hostExamples[index];
  return { id: `65000000-0000-4000-8000-00000000030${i}`, date: String(date), hostId, version: 1, status: departure ? "Selesai" : "Sedang Bekerja",
    shiftStart, shiftEnd, location: String(location), checkIn: `${arrival}:00+07:00`, checkOut: departure && `${departure}:00+07:00` };
});
export const liveExamples = {
  records: worked,
  sessions: ([
    [0, "TikTok", "2026-12-19T10:15", null, "Kemeja linen dan celana kulot, target 30 order"], [0, "Shopee", "2026-12-19T09:05", "2026-12-19T09:50", null],
    [1, "TikTok", "2026-12-17T10:00", "2026-12-17T12:00", null], [1, "Shopee", "2026-12-17T13:30", "2026-12-17T15:00", "Sinyal putus dua kali"],
    [3, "Shopee", "2026-12-18T14:00", "2026-12-18T16:30", null], [3, "Instagram", "2026-12-18T18:00", "2026-12-18T19:15", null],
    [4, "Instagram", "2026-12-18T20:00", null, null],
  ] as const).map(([index, platform, start, end, note], i) => ({
    id: `66000000-0000-4000-8000-00000000000${i}`, version: end ? 2 : 1, hostId: worked[index].hostId, attendanceId: worked[index].id,
    platform: String(platform), note: note as string | null, startedAt: `${start}:00+07:00`, endedAt: end && `${end}:00+07:00`,
  })),
};
