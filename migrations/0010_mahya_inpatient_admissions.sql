-- MAHYA inpatient admissions: link one active patient encounter to one occupied bed.
-- Apply to the isolated test D1 first; production migration requires a separate approved release.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ward_admissions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  encounter_id TEXT NOT NULL,
  bed_id TEXT NOT NULL,
  admission_status TEXT NOT NULL DEFAULT 'admitted'
    CHECK (admission_status IN ('admitted','discharged','cancelled')),
  admitted_at INTEGER NOT NULL,
  discharged_at INTEGER,
  created_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (patient_id, organization_id)
    REFERENCES patients(id, organization_id),
  FOREIGN KEY (encounter_id, organization_id)
    REFERENCES patient_encounters(id, organization_id),
  FOREIGN KEY (bed_id)
    REFERENCES ward_beds(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS ward_admissions_one_active_bed
  ON ward_admissions(organization_id, bed_id)
  WHERE admission_status = 'admitted';

CREATE UNIQUE INDEX IF NOT EXISTS ward_admissions_one_active_patient
  ON ward_admissions(organization_id, patient_id)
  WHERE admission_status = 'admitted';

CREATE INDEX IF NOT EXISTS ward_admissions_org_status
  ON ward_admissions(organization_id, admission_status, admitted_at DESC);
