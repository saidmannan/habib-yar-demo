-- Enforce a single owner account per organization, including concurrent bootstrap attempts.
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_owner_per_org
ON users(organization_id) WHERE role = 'owner';
