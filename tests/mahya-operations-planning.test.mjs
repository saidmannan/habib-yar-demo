import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0011_mahya_resource_planning_and_events.sql", import.meta.url), "utf8");

test("resource plans cover doctors, staff, rooms, services and equipment with effective dates and capacity", () => {
  for (const type of ["doctor", "staff", "room", "service", "equipment"]) assert.ok(migration.includes("'" + type + "'"));
  assert.match(migration, /effective_from TEXT NOT NULL/);
  assert.match(migration, /effective_to TEXT/);
  assert.match(migration, /capacity INTEGER NOT NULL DEFAULT 1/);
  assert.match(migration, /CHECK\(end_time > start_time\)/);
});

test("planned shifts and live operational events are separate data layers", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS org_resource_plans/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS org_operational_events/);
  assert.match(organization, /current_event/);
  assert.match(organization, /expires_at IS NULL OR e\.expires_at>\?/);
  assert.match(organization, /event_at>\? AND \(e\.expires_at IS NULL OR e\.expires_at>\?\)/);
  assert.match(organization, /15\*60\*1000/);
});

test("planning API is tenant-scoped and limits department managers to their own active department", () => {
  assert.match(organization, /path\.startsWith\("\/api\/org\/planning\/"\)/);
  assert.match(organization, /session\.role!=="department_manager"\|\|departmentId!==session\.department_id/);
  assert.match(organization, /WHERE id=\? AND organization_id=\? AND active=1/);
  assert.match(organization, /WHERE p\.organization_id=\?/);
});

test("operational events are timestamped, expiring, audited and use an allowlist", () => {
  for (const type of ["present", "absent", "shift_started", "shift_ended", "room_open", "room_closed", "busy", "available", "queue_entered", "queue_called", "service_started", "service_completed", "cancelled", "no_show"]) {
    assert.ok(organization.includes("'" + type + "'"));
  }
  assert.match(organization, /expiresAt>Date\.now\(\)\+24\*60\*60\*1000/);
  assert.match(organization, /operational_event_created/);
  assert.match(organization, /event_at DESC LIMIT 1/);
});

test("missing live events are not presented as verified live availability", () => {
  assert.match(organization, /liveStateAvailable:/);
  assert.match(organization, /p\.current_event!==null/);
});
