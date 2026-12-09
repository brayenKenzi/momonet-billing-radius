\connect radius_db;

CREATE TABLE IF NOT EXISTS radacct (
  radacctid           BIGSERIAL PRIMARY KEY,
  acctsessionid       TEXT NOT NULL,
  acctuniqueid        TEXT NOT NULL UNIQUE,
  username            TEXT,
  realm               TEXT,
  nasipaddress        INET NOT NULL,
  nasportid           TEXT,
  nasporttype         TEXT,
  acctstarttime       TIMESTAMPTZ,
  acctupdatetime      TIMESTAMPTZ,
  acctstoptime        TIMESTAMPTZ,
  acctinterval        BIGINT,
  acctsessiontime     BIGINT,
  acctauthentic       TEXT,
  connectinfo_start   TEXT,
  connectinfo_stop    TEXT,
  acctinputoctets     BIGINT,
  acctoutputoctets    BIGINT,
  calledstationid     TEXT,
  callingstationid    TEXT,
  acctterminatecause  TEXT,
  servicetype         TEXT,
  framedprotocol      TEXT,
  framedipaddress     INET,
  framedipv6address   INET,
  framedipv6prefix    INET,
  framedinterfaceid   TEXT,
  delegatedipv6prefix INET,
  class               TEXT
);

CREATE INDEX IF NOT EXISTS radacct_active_session_idx ON radacct (acctuniqueid) WHERE acctstoptime IS NULL;
CREATE INDEX IF NOT EXISTS radacct_bulk_close ON radacct (nasipaddress, acctstarttime) WHERE acctstoptime IS NULL;
CREATE INDEX IF NOT EXISTS radacct_bulk_timeout ON radacct (acctstoptime NULLS FIRST, acctupdatetime);
CREATE INDEX IF NOT EXISTS radacct_username_idx ON radacct (username);
CREATE INDEX IF NOT EXISTS radacct_start_idx ON radacct (acctstarttime);
CREATE INDEX IF NOT EXISTS radacct_stop_idx ON radacct (acctstoptime);
CREATE INDEX IF NOT EXISTS radacct_framedip_idx ON radacct (framedipaddress);

CREATE TABLE IF NOT EXISTS radcheck (
  id         SERIAL PRIMARY KEY,
  username   TEXT NOT NULL DEFAULT '',
  attribute  TEXT NOT NULL DEFAULT '',
  op         VARCHAR(2) NOT NULL DEFAULT '==',
  value      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS radcheck_username ON radcheck (username, attribute);

CREATE TABLE IF NOT EXISTS radgroupcheck (
  id         SERIAL PRIMARY KEY,
  groupname  TEXT NOT NULL DEFAULT '',
  attribute  TEXT NOT NULL DEFAULT '',
  op         VARCHAR(2) NOT NULL DEFAULT '==',
  value      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS radgroupcheck_groupname ON radgroupcheck (groupname, attribute);

CREATE TABLE IF NOT EXISTS radgroupreply (
  id         SERIAL PRIMARY KEY,
  groupname  TEXT NOT NULL DEFAULT '',
  attribute  TEXT NOT NULL DEFAULT '',
  op         VARCHAR(2) NOT NULL DEFAULT '=',
  value      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS radgroupreply_groupname ON radgroupreply (groupname, attribute);

CREATE TABLE IF NOT EXISTS radreply (
  id         SERIAL PRIMARY KEY,
  username   TEXT NOT NULL DEFAULT '',
  attribute  TEXT NOT NULL DEFAULT '',
  op         VARCHAR(2) NOT NULL DEFAULT '=',
  value      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS radreply_username ON radreply (username, attribute);

CREATE TABLE IF NOT EXISTS radusergroup (
  id         SERIAL PRIMARY KEY,
  username   TEXT NOT NULL DEFAULT '',
  groupname  TEXT NOT NULL DEFAULT '',
  priority   INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS radusergroup_username ON radusergroup (username);

CREATE TABLE IF NOT EXISTS radpostauth (
  id                 BIGSERIAL PRIMARY KEY,
  username           TEXT NOT NULL,
  pass               TEXT,
  reply              TEXT,
  calledstationid    TEXT,
  callingstationid   TEXT,
  authdate           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  class              TEXT
);
CREATE INDEX IF NOT EXISTS radpostauth_username_idx ON radpostauth (username);

CREATE TABLE IF NOT EXISTS nas (
  id           SERIAL PRIMARY KEY,
  nasname      TEXT NOT NULL UNIQUE,
  shortname    TEXT NOT NULL,
  type         TEXT NOT NULL DEFAULT 'other',
  ports        INTEGER,
  secret       TEXT NOT NULL,
  server       TEXT,
  community    TEXT,
  description  TEXT
);
CREATE INDEX IF NOT EXISTS nas_nasname ON nas (nasname);

-- Seed grup default ISOLIR untuk redirect halaman bayar via MikroTik Address-List
INSERT INTO radgroupreply (groupname, attribute, op, value)
SELECT 'ISOLIR', 'Mikrotik-Address-List', ':=', 'ISOLIR'
WHERE NOT EXISTS (
  SELECT 1 FROM radgroupreply WHERE groupname = 'ISOLIR' AND attribute = 'Mikrotik-Address-List'
);

INSERT INTO radgroupreply (groupname, attribute, op, value)
SELECT 'ISOLIR', 'Mikrotik-Rate-Limit', ':=', '128k/128k'
WHERE NOT EXISTS (
  SELECT 1 FROM radgroupreply WHERE groupname = 'ISOLIR' AND attribute = 'Mikrotik-Rate-Limit'
);
