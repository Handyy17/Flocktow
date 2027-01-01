"use server";

import { randomUUID } from "node:crypto";
import type { AuthError } from "@supabase/supabase-js";
import { z } from "zod";
import type { Client } from "@/features/inventory/queries";
import { emailInput } from "@/lib/email";
import { authAdmin } from "@/lib/supabase/admin";
import { configuration } from "@/lib/supabase/config";
import { accountRow, type AccountState } from "./model";
import { temporaryPassword } from "./password";
import { attendanceOwner } from "./queries";

const notReady = "Akun Host belum bisa dikelola di sini. Hubungi pengelola Flocktow.";
const unavailable = "Akun Host tidak dapat dimuat. Periksa koneksi internet dan coba lagi.";
const badEmail = "Periksa alamat email Host.";
const unconfirmed = "Perubahan akun belum dapat dikonfirmasi. Tutup dialog ini, lalu periksa kembali status akun.";
const messages: Record<string, string> = {
  PGRST202: notReady,
  "40001": "Akun Host sudah berubah. Tutup dialog ini, lalu periksa kembali.",
  "23505": "Host ini sudah memiliki akun. Tutup dialog ini, lalu periksa kembali.",
  "22023": "Host ini nonaktif. Aktifkan dahulu melalui Edit.",
  "42501": "Akses ditolak. Periksa akun dan bisnis aktif.",
  "55P03": "Kata sandi sedang diatur ulang. Tunggu satu menit, lalu periksa kembali akun Host.",
};

type Failure = { error: string };
type Handover = { email: string; password: string };

// Auth user IDs stay on the server and always come from the database, never
// from the browser: whoever holds one could otherwise have it reset or deleted.
async function hostLogin(expectedBusiness: string, hostId: string) {
  const { client, businessId } = await attendanceOwner();
  if (!client || businessId !== expectedBusiness || !z.uuid().safeParse(hostId).success) {
    return { error: "Akun atau bisnis berubah. Muat ulang Absensi Host." };
  }
  const { data, error } = await client.rpc("flocktow_host_accounts", { p_business_id: businessId }).eq("host_id", hostId);
  if (error) return { error: messages[error.code] ?? unavailable };
  const rows = accountRow.array().max(1).safeParse(data);
  if (!rows.success || rows.data.some(row => row.host_id !== hostId)) return { error: unavailable };
  const settings = configuration();
  return { client, businessId, account: rows.data.at(0), admin: settings.mode === "supabase" ? authAdmin(settings) : null };
}

// The database remembers every request. Sending it again after a lost answer
// returns the first result instead of writing twice.
async function save(client: Client, businessId: string, kind: "createAccount" | "beginReset" | "resetPassword" | "revokeAccount",
  hostId: string, userId: string, revision?: string, id = randomUUID()) {
  const command = { kind, request: id, hostId, userId, ...(revision ? { revision } : {}) };
  const request = { p_business_id: businessId, p_command: command };
  let result = await client.rpc("flocktow_save_host_account", request);
  if (result.error && !messages[result.error.code]) result = await client.rpc("flocktow_save_host_account", request);
  if (result.error) return messages[result.error.code] ?? unconfirmed;
  return result.data === userId ? null : unconfirmed;
}

function authProblem(error: AuthError | null) {
  if (error?.status === 401 || error?.status === 403) return notReady;
  if (error?.code === "validation_failed" || error?.code === "email_address_invalid") return badEmail;
  if (error?.code === "user_not_found") return "Akun masuk ini sudah tidak ada. Cabut aksesnya, lalu buat akun baru.";
  return unconfirmed;
}

export async function hostAccount(expectedBusiness: string, hostId: string): Promise<AccountState> {
  const { error, account, admin } = await hostLogin(expectedBusiness, hostId);
  if (error !== undefined) return { error };
  return { ready: !!admin, account: account && {
    email: account.email, createdAt: account.created_at, lastSignInAt: account.last_sign_in_at, mustChangePassword: account.must_change_password,
    revision: account.revision, resetPending: account.reset_pending,
  } };
}

export async function createHostAccount(expectedBusiness: string, hostId: string, input: string): Promise<Failure | Handover> {
  const { error, client, businessId, account, admin } = await hostLogin(expectedBusiness, hostId);
  if (error !== undefined) return { error };
  const email = emailInput.safeParse(input).data;
  if (!email) return { error: badEmail };
  if (!admin) return { error: notReady };
  if (account) return { error: messages["23505"] };
  const host = await client.from("hosts").select("active").eq("business_id", businessId).eq("id", hostId).maybeSingle();
  if (!host.data?.active) return { error: host.data ? messages["22023"] : unavailable };

  const password = temporaryPassword();
  // The database links only a login that carries these marks. Just the secret
  // key can write them, so an Owner can never take over someone else's account.
  const create = () => admin.createUser({ email, password, email_confirm: true, app_metadata: { flocktow_business: businessId, flocktow_host: hostId } });
  let created = await create();
  if (created.error?.code === "email_exists") {
    // Perhaps an earlier creation or revocation here stopped halfway.
    const { data, error } = await client.rpc("flocktow_host_leftover", { p_business_id: businessId, p_email: email });
    const found = z.array(z.object({ user_id: z.uuid(), revoked: z.boolean() })).max(1).safeParse(data);
    if (error || !found.success) return { error: unavailable };
    const leftover = found.data.at(0);
    if (!leftover) return { error: "Email ini sudah dipakai akun lain. Gunakan email lain." };
    const removed = await admin.deleteUser(leftover.user_id, leftover.revoked);
    if (removed.error && removed.error.code !== "user_not_found") return { error: authProblem(removed.error) };
    created = await create();
  }
  const { user } = created.data;
  if (!user) return { error: authProblem(created.error) };
  const problem = await save(client, businessId, "createAccount", hostId, user.id);
  if (!problem) return { email, password };
  // Never leave an unused login behind. The database refuses this deletion if
  // the account was linked after all.
  await admin.deleteUser(user.id);
  return { error: problem };
}

export async function resetHostPassword(expectedBusiness: string, hostId: string, revision: string): Promise<Failure | Handover> {
  const { error, client, businessId, account, admin } = await hostLogin(expectedBusiness, hostId);
  if (error !== undefined) return { error };
  if (!admin) return { error: notReady };
  if (!account || revision !== account.revision) return { error: messages["40001"] };
  const request = randomUUID();
  const conflict = await save(client, businessId, "beginReset", hostId, account.user_id, revision, request);
  if (conflict) return { error: conflict };
  const password = temporaryPassword();
  // Auth commits this request ID and the password together, including when
  // the HTTP answer is lost. Only the matching receipt permits handover.
  const changed = await admin.updateUserById(account.user_id, { password, app_metadata: { flocktow_reset: request } });
  const problem = await save(client, businessId, "resetPassword", hostId, account.user_id, revision, request);
  if (!problem) return { email: account.email, password };
  if (changed.error && changed.error.status && changed.error.status < 500) return { error: authProblem(changed.error) };
  return { error: problem === unconfirmed
    ? "Penggantian kata sandi belum dapat dikonfirmasi. Periksa kembali akun Host, lalu atur ulang lagi jika perlu."
    : problem };
}

export async function revokeHostAccount(expectedBusiness: string, hostId: string, revision: string): Promise<Failure | { removed: boolean }> {
  const { error, client, businessId, account, admin } = await hostLogin(expectedBusiness, hostId);
  if (error !== undefined) return { error };
  if (!account || revision !== account.revision) return { error: messages["40001"] };
  // This closes the data at once and does not depend on the secret key.
  const problem = await save(client, businessId, "revokeAccount", hostId, account.user_id, revision);
  if (problem) return { error: problem };
  // The row stays for the audit, without its email and password.
  const deleted = await admin?.deleteUser(account.user_id, true);
  return { removed: !!deleted && !deleted.error };
}
