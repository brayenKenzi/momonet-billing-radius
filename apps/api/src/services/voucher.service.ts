import crypto from "crypto";
import { getRadiusPool } from "../lib/db";

export type VoucherCodeCharset =
  | "ALPHANUM_LOWER"
  | "ALPHANUM_UPPER"
  | "ALPHANUM_MIXED"
  | "NUMERIC"
  | "ALPHA_UPPER"
  | "ALPHA_LOWER";

export const VOUCHER_CHARSETS: Record<VoucherCodeCharset, string> = {
  ALPHANUM_UPPER: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
  ALPHANUM_LOWER: "abcdefghjkmnpqrstuvwxyz23456789",
  ALPHANUM_MIXED: "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789",
  NUMERIC: "0123456789",
  ALPHA_UPPER: "ABCDEFGHJKLMNPQRSTUVWXYZ",
  ALPHA_LOWER: "abcdefghjkmnpqrstuvwxyz"
};

export function generateSafeCode(
  length: number,
  prefix = "",
  charset: VoucherCodeCharset = "ALPHANUM_UPPER"
): string {
  const pool = VOUCHER_CHARSETS[charset] || VOUCHER_CHARSETS.ALPHANUM_UPPER;
  const bytes = crypto.randomBytes(length);
  let out = prefix;
  for (let i = 0; i < length; i++) {
    out += pool[bytes[i] % pool.length];
  }
  return out;
}

export function canMitraAfford(
  balance: number,
  debtLimit: number,
  totalCost: number
): boolean {
  return balance + debtLimit >= totalCost;
}

export function getVoucherRadiusGroupKey(profileId: string): string {
  return `VC_${profileId}`;
}

export async function syncVoucherProfileToRadius(params: {
  groupKey: string;
  mikrotikGroup?: string | null;
  rateLimit: string;
  addressList?: string | null;
  sharedUsers: number;
  quotaMb?: number | null;
  durationMin?: number | null;
}): Promise<void> {
  const pool = getRadiusPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM radgroupcheck WHERE groupname = $1", [params.groupKey]);
    await client.query("DELETE FROM radgroupreply WHERE groupname = $1", [params.groupKey]);

    await client.query(
      "INSERT INTO radgroupcheck (groupname, attribute, op, value) VALUES ($1, 'Simultaneous-Use', ':=', $2)",
      [params.groupKey, String(params.sharedUsers)]
    );
    if (params.mikrotikGroup && params.mikrotikGroup.trim().length > 0) {
      await client.query(
        "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Mikrotik-Group', ':=', $2)",
        [params.groupKey, params.mikrotikGroup.trim()]
      );
    }
    if (params.rateLimit && params.rateLimit.trim().length > 0) {
      await client.query(
        "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Mikrotik-Rate-Limit', ':=', $2)",
        [params.groupKey, params.rateLimit.trim()]
      );
    }
    if (params.addressList && params.addressList.trim().length > 0) {
      await client.query(
        "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Mikrotik-Address-List', ':=', $2)",
        [params.groupKey, params.addressList.trim()]
      );
    }
    if (params.durationMin && params.durationMin > 0) {
      await client.query(
        "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Session-Timeout', ':=', $2)",
        [params.groupKey, String(params.durationMin * 60)]
      );
    }
    if (params.quotaMb && params.quotaMb > 0) {
      const bytes = BigInt(params.quotaMb) * BigInt(1024 * 1024);
      await client.query(
        "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Mikrotik-Total-Limit', ':=', $2)",
        [params.groupKey, bytes.toString()]
      );
    }
    await client.query(
      "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Acct-Interim-Interval', ':=', '300')",
      [params.groupKey]
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function syncVouchersBatchToRadius(
  vouchers: Array<{ username: string; password: string }>,
  radiusGroup: string
): Promise<void> {
  if (vouchers.length === 0) return;
  const pool = getRadiusPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const chunkSize = 1000;
    for (let i = 0; i < vouchers.length; i += chunkSize) {
      const chunk = vouchers.slice(i, i + chunkSize);
      const usernames = chunk.map((v) => v.username);
      const passwords = chunk.map((v) => v.password);
      await client.query("DELETE FROM radcheck WHERE username = ANY($1::text[])", [usernames]);
      await client.query("DELETE FROM radusergroup WHERE username = ANY($1::text[])", [usernames]);
      await client.query(
        `INSERT INTO radcheck (username, attribute, op, value)
         SELECT u, 'Cleartext-Password', ':=', p
         FROM UNNEST($1::text[], $2::text[]) AS t(u, p)`,
        [usernames, passwords]
      );
      await client.query(
        `INSERT INTO radusergroup (username, groupname, priority)
         SELECT u, $2, 1
         FROM UNNEST($1::text[]) AS t(u)`,
        [usernames, radiusGroup]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function setVoucherMacLockInRadius(
  username: string,
  macAddress: string | null
): Promise<void> {
  const pool = getRadiusPool();
  await pool.query(
    "DELETE FROM radcheck WHERE username = $1 AND attribute = 'Calling-Station-Id'",
    [username]
  );
  if (macAddress) {
    await pool.query(
      "INSERT INTO radcheck (username, attribute, op, value) VALUES ($1, 'Calling-Station-Id', '==', $2)",
      [username, macAddress]
    );
  }
}

export async function removeVoucherFromRadius(username: string): Promise<void> {
  const pool = getRadiusPool();
  await pool.query("DELETE FROM radcheck WHERE username = $1", [username]);
  await pool.query("DELETE FROM radreply WHERE username = $1", [username]);
  await pool.query("DELETE FROM radusergroup WHERE username = $1", [username]);
}

export async function removeVouchersBatchFromRadius(usernames: string[]): Promise<void> {
  if (usernames.length === 0) return;
  const pool = getRadiusPool();
  const chunkSize = 2000;
  for (let i = 0; i < usernames.length; i += chunkSize) {
    const chunk = usernames.slice(i, i + chunkSize);
    await pool.query("DELETE FROM radcheck WHERE username = ANY($1::text[])", [chunk]);
    await pool.query("DELETE FROM radreply WHERE username = ANY($1::text[])", [chunk]);
    await pool.query("DELETE FROM radusergroup WHERE username = ANY($1::text[])", [chunk]);
  }
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeHtmlTemplate(html: string): string {
  return html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, "")
    .replace(/javascript:/gi, "");
}

export function renderVoucherRowHtml(
  rowTemplate: string,
  vars: Record<string, string>
): string {
  let out = sanitizeHtmlTemplate(rowTemplate);
  for (const [k, v] of Object.entries(vars)) {
    out = out.split(`#${k}#`).join(escapeHtml(v));
  }
  return out;
}

export function calculateBhpUso(grossRevenue: number): {
  grossRevenue: number;
  bhpAmount: number;
  usoAmount: number;
  totalObligation: number;
} {
  const bhpAmount = Math.round(grossRevenue * 0.005); // 0.5% PNBP BHP Telekomunikasi
  const usoAmount = Math.round(grossRevenue * 0.0125); // 1.25% Kontribusi USO
  return {
    grossRevenue,
    bhpAmount,
    usoAmount,
    totalObligation: bhpAmount + usoAmount
  };
}
