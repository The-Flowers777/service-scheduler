/**
 * v1.1 数据模型：4 张业务表 + 1 张元数据表 = 5 条建表语句。
 * 收费挂在 appointments 上（pay_status / paid_at / paid_cents），无独立 charges 表。
 * 金额一律以「分」存储；时间一律为毫秒时间戳。
 */
export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  route_seq INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customers_route ON customers(route_seq);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);

CREATE TABLE IF NOT EXISTS service_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  default_price_cents INTEGER NOT NULL DEFAULT 0,
  default_duration_min INTEGER,
  color TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_service_types_active ON service_types(active, sort_order);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  service_type_id TEXT REFERENCES service_types(id),
  service_type_name TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'single',
  start_at INTEGER NOT NULL,
  end_at INTEGER,
  plan_count INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  price_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'planned',
  pay_status TEXT NOT NULL DEFAULT 'not_due',
  paid_at INTEGER,
  paid_cents INTEGER,
  note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start_at);
CREATE INDEX IF NOT EXISTS idx_appt_customer ON appointments(customer_id);
CREATE INDEX IF NOT EXISTS idx_appt_status ON appointments(status);
CREATE INDEX IF NOT EXISTS idx_appt_pay ON appointments(pay_status);

CREATE TABLE IF NOT EXISTS service_visits (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments(id),
  visit_seq INTEGER NOT NULL,
  scheduled_at INTEGER NOT NULL,
  actual_start INTEGER,
  duration_min INTEGER,
  status TEXT NOT NULL DEFAULT 'planned',
  note TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visit_appt ON service_visits(appointment_id);
CREATE INDEX IF NOT EXISTS idx_visit_scheduled ON service_visits(scheduled_at);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

export const TABLE_NAMES = [
  'customers',
  'service_types',
  'appointments',
  'service_visits',
  'meta',
] as const;
