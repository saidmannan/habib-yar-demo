CREATE TABLE IF NOT EXISTS patient_search_index (
  organization_id TEXT NOT NULL,
  patient_id TEXT NOT NULL,
  index_type TEXT NOT NULL CHECK(index_type IN ('name','phone','patient_number')),
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (organization_id, patient_id, index_type, token_hash),
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_patient_search_lookup
  ON patient_search_index (organization_id, index_type, token_hash, patient_id);
