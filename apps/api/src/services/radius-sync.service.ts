import { execFile } from "child_process";
import { promisify } from "util";
import { decryptSecret } from "../lib/crypto";
import { getRadiusPool } from "../lib/db";

const execFileAsync = promisify(execFile);

export async function syncNasToRadius(params: {
  ipAddress: string;
  name: string;
  secretPlain: string;
  isActive: boolean;
}): Promise<void> {
  const pool = getRadiusPool();
  if (!params.isActive) {
    await pool.query("DELETE FROM nas WHERE nasname = $1", [params.ipAddress]);
    return;
  }
  await pool.query(
    `INSERT INTO nas (nasname, shortname, type, ports, secret, description)
     VALUES ($1, $2, 'other', 3799, $3, $4)
     ON CONFLICT (nasname) DO UPDATE SET
       shortname = EXCLUDED.shortname,
       secret = EXCLUDED.secret,
       description = EXCLUDED.description`,
    [params.ipAddress, params.name.slice(0, 32), params.secretPlain, `MikroTik ${params.name}`]
  );
}

export async function removeNasFromRadius(ipAddress: string): Promise<void> {
  const pool = getRadiusPool();
  await pool.query("DELETE FROM nas WHERE nasname = $1", [ipAddress]);
}

export function getServiceRadiusGroupKey(profileId: string): string {
  return `SUB_${profileId}`;
}

export async function ensureIsolirRadiusGroup(): Promise<void> {
  const pool = getRadiusPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM radgroupreply WHERE groupname = 'ISOLIR'");
    await client.query(
      `INSERT INTO radgroupreply (groupname, attribute, op, value)
       VALUES
         ('ISOLIR', 'Mikrotik-Group', ':=', 'ISOLIR'),
         ('ISOLIR', 'Mikrotik-Address-List', ':=', 'ISOLIR'),
         ('ISOLIR', 'Mikrotik-Rate-Limit', ':=', '512k/512k'),
         ('ISOLIR', 'Framed-Pool', ':=', 'POOL_ISOLIR')`
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function syncRadiusRealms(realmsCsv: string, enabled: boolean): Promise<void> {
  const pool = getRadiusPool();
  const realms = enabled
    ? Array.from(
        new Set(
          realmsCsv
            .split(",")
            .map((r) => r.trim().toLowerCase().replace(/^@+/, ""))
            .filter((r) => /^[a-z0-9._-]{1,64}$/.test(r))
        )
      )
    : [];

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `CREATE TABLE IF NOT EXISTS radius_realms (
        realm TEXT PRIMARY KEY,
        is_active BOOLEAN NOT NULL DEFAULT TRUE
      )`
    );
    await client.query("DELETE FROM radius_realms");
    if (realms.length > 0) {
      await client.query(
        `INSERT INTO radius_realms (realm, is_active)
         SELECT r, TRUE FROM UNNEST($1::text[]) AS t(r)
         ON CONFLICT (realm) DO UPDATE SET is_active = TRUE`,
        [realms]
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

export async function syncProfileToRadius(params: {
  groupKey: string;
  mikrotikGroup?: string | null;
  rateLimit: string;
  framedPool?: string | null;
  sharedUsers: number;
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

    const effectivePool =
      params.framedPool && params.framedPool.trim().length > 0
        ? params.framedPool.trim()
        : "POOL_ACTIVE";
    await client.query(
      "INSERT INTO radgroupreply (groupname, attribute, op, value) VALUES ($1, 'Framed-Pool', ':=', $2)",
      [params.groupKey, effectivePool]
    );

    // Interval accounting 5 menit agar radacct tidak membebani DB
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

export async function syncSubscriptionToRadius(params: {
  username: string;
  passwordPlain: string;
  radiusGroup: string;
  status: string;
  staticIp?: string | null;
  addressList?: string | null;
}): Promise<void> {
  const pool = getRadiusPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM radcheck WHERE username = $1", [params.username]);
    await client.query("DELETE FROM radreply WHERE username = $1", [params.username]);
    await client.query("DELETE FROM radusergroup WHERE username = $1", [params.username]);

    if (params.status === "SUSPENDED" || params.status === "TERMINATED") {
      await client.query(
        "INSERT INTO radcheck (username, attribute, op, value) VALUES ($1, 'Auth-Type', ':=', 'Reject')",
        [params.username]
      );
      await client.query("COMMIT");
      return;
    }

    await client.query(
      "INSERT INTO radcheck (username, attribute, op, value) VALUES ($1, 'Cleartext-Password', ':=', $2)",
      [params.username, params.passwordPlain]
    );

    if (params.status !== "ISOLATED" && params.staticIp && params.staticIp.trim().length > 0) {
      await client.query(
        "INSERT INTO radreply (username, attribute, op, value) VALUES ($1, 'Framed-IP-Address', ':=', $2)",
        [params.username, params.staticIp.trim()]
      );
    }

    if (params.status !== "ISOLATED" && params.addressList && params.addressList.trim().length > 0) {
      await client.query(
        "INSERT INTO radreply (username, attribute, op, value) VALUES ($1, 'Mikrotik-Address-List', ':=', $2)",
        [params.username, params.addressList.trim()]
      );
    }

    const effectiveGroup = params.status === "ISOLATED" ? "ISOLIR" : params.radiusGroup;
    await client.query(
      "INSERT INTO radusergroup (username, groupname, priority) VALUES ($1, $2, 1)",
      [params.username, effectiveGroup]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function removeSubscriptionFromRadius(username: string): Promise<void> {
  const pool = getRadiusPool();
  await pool.query("DELETE FROM radcheck WHERE username = $1", [username]);
  await pool.query("DELETE FROM radreply WHERE username = $1", [username]);
  await pool.query("DELETE FROM radusergroup WHERE username = $1", [username]);
}

export async function getActiveSessionForUser(username: string): Promise<{
  nasipaddress: string;
  acctsessionid: string;
  framedipaddress: string | null;
} | null> {
  const pool = getRadiusPool();
  const res = await pool.query(
    `SELECT host(nasipaddress) AS nasipaddress, acctsessionid, host(framedipaddress) AS framedipaddress
     FROM radacct
     WHERE username = $1 AND acctstoptime IS NULL
     ORDER BY acctstarttime DESC
     LIMIT 1`,
    [username]
  );
  return res.rows[0] || null;
}

export async function listOnlineSessions(limit = 200) {
  const pool = getRadiusPool();
  const res = await pool.query(
    `SELECT radacctid, acctsessionid, username, host(nasipaddress) AS nas_ip,
            nasportid, host(framedipaddress) AS framed_ip, callingstationid AS mac_address,
            acctstarttime, acctupdatetime, acctsessiontime,
            acctinputoctets, acctoutputoctets
     FROM radacct
     WHERE acctstoptime IS NULL
     ORDER BY acctstarttime DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows;
}

export async function listOfflineSessions(limit = 200) {
  const pool = getRadiusPool();
  const res = await pool.query(
    `SELECT radacctid, acctsessionid, username, host(nasipaddress) AS nas_ip,
            nasportid, host(framedipaddress) AS framed_ip, callingstationid AS mac_address,
            acctstarttime, acctstoptime, acctsessiontime, acctterminatecause,
            acctinputoctets, acctoutputoctets
     FROM radacct
     WHERE acctstoptime IS NOT NULL
     ORDER BY acctstoptime DESC
     LIMIT $1`,
    [limit]
  );
  return res.rows;
}

export async function listLatestSessionIps(): Promise<
  Array<{ username: string; framed_ip: string | null; mac_address: string | null }>
> {
  const pool = getRadiusPool();
  const res = await pool.query(
    `SELECT DISTINCT ON (username)
       username,
       host(framedipaddress) AS framed_ip,
       callingstationid AS mac_address
     FROM radacct
     WHERE framedipaddress IS NOT NULL
     ORDER BY username, radacctid DESC`
  );
  return res.rows;
}

export async function closeStaleSession(radacctId: number): Promise<void> {
  const pool = getRadiusPool();
  await pool.query(
    `UPDATE radacct
     SET acctstoptime = NOW(), acctterminatecause = 'Admin-Reset'
     WHERE radacctid = $1 AND acctstoptime IS NULL`,
    [radacctId]
  );
}

export async function sendRadiusDisconnect(params: {
  nasIp: string;
  coaPort: number;
  secretEnc: string;
  username: string;
  framedIp?: string | null;
  acctSessionId?: string | null;
}): Promise<{ ok: boolean; output: string }> {
  const secret = decryptSecret(params.secretEnc);
  const lines = [`User-Name = "${params.username}"`];
  if (params.framedIp) {
    lines.push(`Framed-IP-Address = ${params.framedIp}`);
  }
  if (params.acctSessionId) {
    lines.push(`Acct-Session-Id = "${params.acctSessionId}"`);
  }

  try {
    const child = execFileAsync(
      "radclient",
      ["-x", "-t", "3", "-r", "1", `${params.nasIp}:${params.coaPort}`, "disconnect", secret],
      { timeout: 6000 }
    );
    const rawChild = (child as unknown as { child?: { stdin?: NodeJS.WritableStream } }).child;
    if (rawChild?.stdin) {
      rawChild.stdin.write(lines.join("\n") + "\n");
      rawChild.stdin.end();
    }
    const { stdout, stderr } = await child;
    return { ok: true, output: `${stdout}${stderr}`.trim() };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, output: msg };
  }
}
