-- Setelah audit 01 memastikan keempat tabel Absensi tersedia.
-- Jalankan sebelum dan sesudah migrasi 6G.1; simpan hasil di luar Git.
-- Kolom baru (position, location) dikecualikan sehingga kedua hasil harus sama.
-- Tidak mengeluarkan UUID, nama host, jam kerja atau alasan koreksi.
begin transaction isolation level repeatable read read only;
set local statement_timeout = '30s';

select jsonb_build_object(
  'audit', 'flocktow-attendance-6g1',
  'hosts', (select count(*) from public.hosts),
  'shifts', (select count(*) from public.host_shifts),
  'records', (select count(*) from public.host_attendance),
  'changes', (select count(*) from public.host_attendance_changes),
  'host_fingerprint', (select md5(coalesce(string_agg(to_jsonb(h)::text,E'\n' order by h.id),'')) from public.hosts h),
  'shift_fingerprint', (select md5(coalesce(string_agg((to_jsonb(s)-'position'-'location')::text,E'\n'
    order by s.business_id,s.host_id,s.shift_start,s.days),'')) from public.host_shifts s),
  'record_fingerprint', (select md5(coalesce(string_agg((to_jsonb(a)-'location')::text,E'\n' order by a.id),'')) from public.host_attendance a),
  'change_fingerprint', (select md5(coalesce(string_agg(to_jsonb(c)::text,E'\n' order by c.business_id,c.request_id),''))
    from public.host_attendance_changes c)
) as attendance_audit;

rollback;
