import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHostAccount, hostAccount, resetHostPassword, revokeHostAccount } from "@/features/attendance/account-actions";
import { choosePassword } from "@/features/host/actions";
import { hostView } from "@/features/host/queries";

const mock = vi.hoisted(() => ({
  owner: vi.fn(), admin: vi.fn(), host: vi.fn(), updateUser: vi.fn(), refresh: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ refresh: mock.refresh }));
vi.mock("@/lib/supabase/config", () => ({ configuration: () => ({ mode: "supabase" }) }));
vi.mock("@/lib/supabase/admin", () => ({ authAdmin: mock.admin }));
vi.mock("@/features/attendance/queries", () => ({ attendanceOwner: mock.owner }));
vi.mock("@/features/auth/session", () => ({ requireHost: mock.host }));
vi.mock("@/lib/supabase/server", () => ({ serverClient: () => ({ auth: { updateUser: mock.updateUser } }) }));

const business = randomUUID(), host = randomUUID(), user = randomUUID(), revision = randomUUID();
const email = "host@example.invalid";
const row = { host_id: host, user_id: user, email, revision, must_change_password: true, reset_pending: false,
  created_at: "2026-12-01T02:00:00Z", last_sign_in_at: null };
const profile = { host_id: host, name: "Sinta", active: true, must_change_password: true };
const admin = { createUser: vi.fn(), deleteUser: vi.fn(), updateUserById: vi.fn() };
const rpc = vi.fn(), from = vi.fn();
const list = (rows: unknown[] = [row]) => rpc.mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ data: rows }) });

beforeEach(() => {
  vi.resetAllMocks();
  mock.owner.mockResolvedValue({ client: { rpc, from }, businessId: business });
  mock.host.mockResolvedValue({ account: { email }, client: { rpc, from } });
  mock.admin.mockReturnValue(admin);
});

describe("Perintah Owner dari dialog Akun", () => {
  it("memeriksa ulang bisnis, peran dan ID Host sebelum membuka Auth Admin", async () => {
    await expect(hostAccount(randomUUID(), host)).resolves.toHaveProperty("error");
    await expect(createHostAccount(business, "bukan UID", email)).resolves.toHaveProperty("error");
    mock.owner.mockResolvedValue({ error: "Akses ditolak" });
    await expect(revokeHostAccount(business, host, revision)).resolves.toHaveProperty("error");
    expect(rpc).not.toHaveBeenCalled();
    expect(mock.admin).not.toHaveBeenCalled();
  });
  it("tidak mengirim UID Auth atau data tambahan ke dialog", async () => {
    list([{ ...row, raw: "abaikan" }]);
    expect(await hostAccount(business, host)).toEqual({ ready: true, account: {
      email, revision, createdAt: row.created_at, lastSignInAt: null, mustChangePassword: true, resetPending: false,
    } });
  });
  it("menolak baris rangkap atau milik Host lain sebelum mengubah akun", async () => {
    list([row, row]);
    await expect(revokeHostAccount(business, host, revision)).resolves.toHaveProperty("error");
    list([{ ...row, host_id: randomUUID() }]);
    await expect(resetHostPassword(business, host, revision)).resolves.toHaveProperty("error");
    expect(mock.admin).not.toHaveBeenCalled();
  });
  it("menolak dialog lama sebelum memesan reset maupun menghapus akun", async () => {
    for (const action of [resetHostPassword, revokeHostAccount]) {
      list();
      expect(await action(business, host, randomUUID())).toMatchObject({ error: expect.stringContaining("berubah") });
    }
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(admin.updateUserById).not.toHaveBeenCalled();
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });
  it("memerlukan reservasi dan UID yang benar meskipun RPC menjawab sukses", async () => {
    list();
    rpc.mockResolvedValueOnce({ data: randomUUID() });
    await expect(resetHostPassword(business, host, revision)).resolves.toHaveProperty("error");
    expect(admin.updateUserById).not.toHaveBeenCalled();
  });
  it("tidak membagikan sandi sampai konfirmasi database cocok dengan Auth", async () => {
    list();
    rpc.mockResolvedValueOnce({ data: user }).mockResolvedValue({ error: { code: "PGRST000" } });
    admin.updateUserById.mockResolvedValue({ error: null });
    const answer = await resetHostPassword(business, host, revision);
    expect(answer).toEqual({ error: expect.stringContaining("belum dapat dikonfirmasi") });
    const request = rpc.mock.calls[1][1].p_command.request;
    expect(admin.updateUserById).toHaveBeenCalledWith(user, { password: expect.any(String), app_metadata: { flocktow_reset: request } });
    expect(rpc.mock.calls[2][1].p_command).toEqual({ kind: "resetPassword", hostId: host, userId: user, revision, request });
    expect(rpc.mock.calls[3]).toEqual(rpc.mock.calls[2]);
  });
  it("pencabutan yang ditolak database tidak boleh menghapus akun Auth", async () => {
    list();
    rpc.mockResolvedValueOnce({ error: { code: "42501" } });
    await expect(revokeHostAccount(business, host, revision)).resolves.toHaveProperty("error");
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });
});

describe("Halaman pribadi Host", () => {
  it("tidak meminta jadwal jika akun dicabut, nonaktif, masih sementara atau profil tidak sah", async () => {
    for (const [rows, kind] of [[[], "closed"], [[{ ...profile, active: false }], "closed"], [[profile], "password"],
      [[profile, profile], "failed"], [[{ ...profile, must_change_password: null }], "failed"]] as const) {
      rpc.mockResolvedValueOnce({ data: rows });
      expect((await hostView()).kind).toBe(kind);
    }
    expect(from).not.toHaveBeenCalled();
  });
  it("menolak perubahan sandi jika email atau status akun sudah berubah", async () => {
    rpc.mockResolvedValueOnce({ data: [profile] }).mockResolvedValueOnce({ data: [{ ...profile, must_change_password: false }] });
    for (const address of ["lain@example.invalid", email]) {
      await expect(choosePassword(address, "uji-karakter")).resolves.toHaveProperty("error");
    }
    expect(mock.updateUser).not.toHaveBeenCalled();
  });
  it("memeriksa kembali profil sesudah mengganti sandi, termasuk jika koneksi terputus", async () => {
    const done = { ...profile, must_change_password: false };
    mock.updateUser.mockResolvedValue({ error: { status: 503 } });
    for (const after of [done, { ...done, host_id: randomUUID() }, { ...done, active: false }]) {
      rpc.mockResolvedValueOnce({ data: [profile] }).mockResolvedValueOnce({ data: [after] });
      const answer = await choosePassword(email, "uji-karakter");
      expect(!!answer.error).toBe(after !== done);
    }
    expect(mock.refresh).toHaveBeenCalledTimes(3);
  });
});
