-- MAHYA foundation: tenant-isolated patient records and workflow coordination.
-- Apply ONLY to the dedicated test D1 database. This migration creates encrypted-payload
-- storage; application-layer encryption and authorization APIs must be implemented
-- and tested before any patient data is entered. Never store real patient data in preview.

PRAGMA foreign_keys = ON;

-- Enable composite user-to-organization foreign keys for every workflow record.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_id_org_unique
  ON users(id, organization_id);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  patient_number TEXT NOT NULL,
  identity_ciphertext TEXT NOT NULL,
  encryption_key_version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','merged')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (organization_id, patient_number),
  UNIQUE (id, organization_id),
  FOREIGN KEY (created_by, organization_id)
    REFERENCES users(id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_patients_org_created
  ON patients(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS patient_encounters (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL,
  encounter_number TEXT NOT NULL,
  encounter_type TEXT NOT NULL DEFAULT 'outpatient'
    CHECK (encounter_type IN ('outpatient','emergency','inpatient','follow_up')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','in_progress','waiting','completed','cancelled')),
  chief_complaint_ciphertext TEXT,
  encryption_key_version INTEGER NOT NULL,
  opened_at INTEGER NOT NULL,
  closed_at INTEGER,
  created_by TEXT,
  assigned_department_id TEXT,
  attending_user_id TEXT,
  UNIQUE (organization_id, encounter_number),
  UNIQUE (id, organization_id),
  FOREIGN KEY (patient_id, organization_id)
    REFERENCES patients(id, organization_id),
  FOREIGN KEY (assigned_department_id, organization_id)
    REFERENCES departments(id, organization_id),
  FOREIGN KEY (created_by, organization_id)
    REFERENCES users(id, organization_id),
  FOREIGN KEY (attending_user_id, organization_id)
    REFERENCES users(id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_encounters_patient
  ON patient_encounters(organization_id, patient_id, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_encounters_department_status
  ON patient_encounters(organization_id, assigned_department_id, status, opened_at DESC);

-- Clinical content is encrypted by the application before it reaches D1.
-- The database stores ciphertext only; key material must never be stored here.
CREATE TABLE IF NOT EXISTS clinical_records (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  record_type TEXT NOT NULL
    CHECK (record_type IN ('clinical_note','diagnosis','prescription','lab_result','imaging_report','discharge_summary','other')),
  payload_ciphertext TEXT NOT NULL,
  encryption_key_version INTEGER NOT NULL,
  author_user_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','signed','amended','voided')),
  signed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (encounter_id, organization_id)
    REFERENCES patient_encounters(id, organization_id),
  FOREIGN KEY (department_id, organization_id)
    REFERENCES departments(id, organization_id),
  FOREIGN KEY (author_user_id, organization_id)
    REFERENCES users(id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_clinical_records_encounter
  ON clinical_records(organization_id, encounter_id, created_at);
CREATE INDEX IF NOT EXISTS idx_clinical_records_department
  ON clinical_records(organization_id, department_id, record_type, created_at DESC);

-- A common task queue connects reception, clinicians, laboratory, radiology,
-- pharmacy and finance. Clinical details remain inside encrypted_payload.
CREATE TABLE IF NOT EXISTS workflow_tasks (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL,
  task_type TEXT NOT NULL
    CHECK (task_type IN ('registration','consultation','laboratory','radiology','pharmacy','billing','payment','dispensing','other')),
  source_department_id TEXT,
  target_department_id TEXT NOT NULL,
  requested_by TEXT,
  assigned_to TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','accepted','in_progress','awaiting_approval','completed','cancelled','rejected')),
  priority TEXT NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low','normal','high','urgent')),
  encrypted_payload TEXT,
  encryption_key_version INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE (id, organization_id),
  FOREIGN KEY (encounter_id, organization_id)
    REFERENCES patient_encounters(id, organization_id),
  FOREIGN KEY (source_department_id, organization_id)
    REFERENCES departments(id, organization_id),
  FOREIGN KEY (target_department_id, organization_id)
    REFERENCES departments(id, organization_id),
  FOREIGN KEY (requested_by, organization_id)
    REFERENCES users(id, organization_id),
  FOREIGN KEY (assigned_to, organization_id)
    REFERENCES users(id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_workflow_tasks_queue
  ON workflow_tasks(organization_id, target_department_id, status, priority, created_at);
CREATE INDEX IF NOT EXISTS idx_workflow_tasks_encounter
  ON workflow_tasks(organization_id, encounter_id, created_at);

-- Append-only timeline of workflow events; sensitive detail belongs in encrypted_payload.
CREATE TABLE IF NOT EXISTS patient_timeline_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL,
  encounter_id TEXT,
  workflow_task_id TEXT,
  event_type TEXT NOT NULL,
  department_id TEXT,
  actor_user_id TEXT,
  encrypted_payload TEXT,
  encryption_key_version INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (patient_id, organization_id)
    REFERENCES patients(id, organization_id),
  FOREIGN KEY (encounter_id, organization_id)
    REFERENCES patient_encounters(id, organization_id),
  FOREIGN KEY (workflow_task_id, organization_id)
    REFERENCES workflow_tasks(id, organization_id),
  FOREIGN KEY (department_id, organization_id)
    REFERENCES departments(id, organization_id),
  FOREIGN KEY (actor_user_id, organization_id)
    REFERENCES users(id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_patient_timeline
  ON patient_timeline_events(organization_id, patient_id, created_at DESC);

-- Explicit, time-bounded exceptional access. API authorization must check this table
-- and write an audit_logs entry for every sensitive read or change.
CREATE TABLE IF NOT EXISTS patient_access_grants (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (patient_id, organization_id)
    REFERENCES patients(id, organization_id),
  FOREIGN KEY (user_id, organization_id)
    REFERENCES users(id, organization_id),
  FOREIGN KEY (granted_by, organization_id)
    REFERENCES users(id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_patient_access_grants_user
  ON patient_access_grants(organization_id, user_id, patient_id, expires_at, revoked_at);
