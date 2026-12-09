#!/bin/sh
set -eu

if [ -d /etc/freeradius/3.0 ]; then
  RADDB="/etc/freeradius/3.0"
elif [ -d /etc/freeradius ]; then
  RADDB="/etc/freeradius"
else
  RADDB="/etc/raddb"
fi

echo "[FreeRADIUS] Using config dir: ${RADDB}"

# Tulis konfigurasi modul SQL PostgreSQL
cat > "${RADDB}/mods-available/sql" <<EOF
sql {
  driver = "rlm_sql_postgresql"
  dialect = "postgresql"

  server = "${PGHOST:-postgres}"
  port = ${PGPORT:-5432}
  login = "${PGUSER:-momonet_admin}"
  password = "${PGPASSWORD:-momonet_secret_change_me}"
  radius_db = "${PGDATABASE:-radius_db}"

  acct_table1 = "radacct"
  acct_table2 = "radacct"
  postauth_table = "radpostauth"
  authcheck_table = "radcheck"
  groupcheck_table = "radgroupcheck"
  authreply_table = "radreply"
  groupreply_table = "radgroupreply"
  usergroup_table = "radusergroup"

  read_groups = yes
  delete_stale_sessions = yes

  pool {
    start = \${thread[pool].start_servers}
    min = \${thread[pool].min_spare_servers}
    max = \${thread[pool].max_servers}
    spare = \${thread[pool].max_spare_servers}
    uses = 0
    retry_delay = 30
    lifetime = 0
    idle_timeout = 60
  }

  read_clients = yes
  client_table = "nas"
  group_attribute = "SQL-Group"

  \$INCLUDE \${modconfdir}/\${.:name}/main/\${dialect}/queries.conf
}
EOF

ln -sf "${RADDB}/mods-available/sql" "${RADDB}/mods-enabled/sql"

# Aktifkan sql di sites-available/default (authorize, accounting, session, post-auth)
DEFAULT_SITE="${RADDB}/sites-available/default"
if [ -f "${DEFAULT_SITE}" ]; then
  sed -i 's/^[[:space:]]*#*[[:space:]]*-sql$/\tsql/' "${DEFAULT_SITE}"
fi

# Pastikan MikroTik dictionary ter-load
if [ -f /usr/share/freeradius/dictionary.mikrotik ] && ! grep -q "dictionary.mikrotik" "${RADDB}/dictionary"; then
  echo '$INCLUDE /usr/share/freeradius/dictionary.mikrotik' >> "${RADDB}/dictionary"
fi

echo "[FreeRADIUS] Waiting for PostgreSQL (${PGHOST:-postgres}:${PGPORT:-5432})..."
until pg_isready -h "${PGHOST:-postgres}" -p "${PGPORT:-5432}" -U "${PGUSER:-momonet_admin}" -d "${PGDATABASE:-radius_db}" >/dev/null 2>&1; do
  sleep 2
done

if command -v freeradius >/dev/null 2>&1; then
  exec freeradius -f -l stdout
else
  exec radiusd -f -l stdout
fi
