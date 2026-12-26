-- Organization-wide resource plans and timestamped operational state.
-- A plan is not proof of attendance or live capacity; those are separate events.
CREATE TABLE IF NOT EXISTS org_resource_plans (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK(resource_type IN ('doctor','staff','room','service','equipment')),
  resource_name TEXT NOT NULL,
  specialty TEXT,
  location TEXT,
  weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 1 CHECK(capacity BETWEEN 1 AND 10000),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','his_import')),
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK(end_time > start_time),
  CHECK(effective_to IS NULL OR effective_to >= effective_from)
);
CREATE INDEX IF NOT EXISTS org_resource_plans_lookup
  ON org_resource_plans(organization_id,department_id,resource_type,weekday,active,effective_from);

CREATE TABLE IF NOT EXISTS org_operational_events (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  department_id TEXT NOT NULL,
  plan_id TEXT,
  resource_type TEXT NOT NULL CHECK(resource_type IN ('doctor','staff','room','service','equipment')),
  resource_name TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN (
    'present','absent','shift_started','shift_ended','room_open','room_closed',
    'busy','available','queue_entered','queue_called','service_started',
    'service_completed','cancelled','no_show'
  )),
  event_at INTEGER NOT NULL,
  expires_at INTEGER,
  source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','his_import','system')),
  actor_user_id TEXT,
  note TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY(plan_id) REFERENCES org_resource_plans(id),
  CHECK(expires_at IS NULL OR expires_at > event_at)
);
CREATE INDEX IF NOT EXISTS org_operational_events_latest
  ON org_operational_events(organization_id,department_id,resource_type,resource_name,event_at DESC);
CREATE INDEX IF NOT EXISTS org_operational_events_plan
  ON org_operational_events(organization_id,plan_id,event_at DESC);
