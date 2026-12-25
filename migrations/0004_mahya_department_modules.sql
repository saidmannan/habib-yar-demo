-- MAHYA operational department modules.
-- Apply ONLY to the isolated habib-yar-org-test D1 database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS login_rate_limits (
  key_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS finance_accounts (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  name TEXT NOT NULL,
  currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')),
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(organization_id,name,currency)
);
CREATE TABLE IF NOT EXISTS finance_entries (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK(entry_type IN ('income','expense')),
  category TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')),
  reference TEXT,
  description TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(account_id) REFERENCES finance_accounts(id)
);
CREATE INDEX IF NOT EXISTS finance_entries_org_created ON finance_entries(organization_id,created_at DESC);

CREATE TABLE IF NOT EXISTS finance_invoices (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  patient_id TEXT,
  category TEXT NOT NULL,
  total_minor INTEGER NOT NULL CHECK(total_minor>0),
  currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partial','paid','cancelled')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(organization_id,invoice_number)
);
CREATE TABLE IF NOT EXISTS finance_payments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
  currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')),
  method TEXT NOT NULL CHECK(method IN ('cash','transfer','card')),
  reference TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(invoice_id) REFERENCES finance_invoices(id),
  FOREIGN KEY(account_id) REFERENCES finance_accounts(id)
);
CREATE INDEX IF NOT EXISTS finance_invoices_org_date ON finance_invoices(organization_id,created_at DESC);

CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  sku TEXT,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 0,
  min_quantity REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_items_org_sku ON inventory_items(organization_id,sku) WHERE sku IS NOT NULL AND sku<>'';
CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  movement_type TEXT NOT NULL,
  quantity REAL NOT NULL,
  note TEXT,
  actor_user_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS hr_staff_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  payload_ciphertext TEXT NOT NULL,
  encryption_key_version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_staff_org_created ON hr_staff_records(organization_id,created_at DESC);

CREATE TABLE IF NOT EXISTS organization_operation_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  module_code TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','in_progress','completed','inactive')),
  metadata_json TEXT,
  created_by TEXT,
  updated_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS org_operation_records_lookup ON organization_operation_records(organization_id,module_code,status,updated_at DESC);

CREATE TABLE IF NOT EXISTS pharmacy_items (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  name TEXT NOT NULL,
  form TEXT,
  unit TEXT NOT NULL,
  batch_number TEXT,
  expiry_date TEXT,
  quantity REAL NOT NULL DEFAULT 0,
  min_quantity REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pharmacy_items_org_expiry ON pharmacy_items(organization_id,department_id,expiry_date);
CREATE TABLE IF NOT EXISTS pharmacy_movements (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK(movement_type IN ('opening','in','out','adjustment')),
  quantity REAL NOT NULL,
  note TEXT,
  actor_user_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS doctor_appointments (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  scheduled_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','completed','cancelled')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(patient_id,organization_id) REFERENCES patients(id,organization_id)
);
CREATE INDEX IF NOT EXISTS doctor_appointments_org_date ON doctor_appointments(organization_id,scheduled_at,status);

CREATE TABLE IF NOT EXISTS hr_attendance (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  work_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('present','absent','late','leave')),
  note TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE(organization_id,staff_id,work_date)
);
CREATE INDEX IF NOT EXISTS hr_attendance_org_date ON hr_attendance(organization_id,work_date DESC);
CREATE TABLE IF NOT EXISTS hr_leave_requests (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  created_by TEXT,
  reviewed_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hr_leaves_org_status ON hr_leave_requests(organization_id,status,start_date);

CREATE TABLE IF NOT EXISTS doctor_schedules (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  specialty TEXT,
  weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS doctor_schedules_org_day ON doctor_schedules(organization_id,weekday,active);

CREATE TABLE IF NOT EXISTS ward_beds (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  ward_name TEXT NOT NULL,
  room_number TEXT NOT NULL,
  bed_number TEXT NOT NULL,
  bed_type TEXT,
  status TEXT NOT NULL DEFAULT 'vacant' CHECK(status IN ('vacant','occupied','maintenance')),
  notes TEXT,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(organization_id,ward_name,room_number,bed_number)
);
CREATE INDEX IF NOT EXISTS ward_beds_org_status ON ward_beds(organization_id,status,ward_name);
