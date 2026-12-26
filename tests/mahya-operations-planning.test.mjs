import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0011_mahya_resource_planning_and_events.sql", import.meta.url), "utf8");

test("resource plans cover the supported hospital resources, capacity and effective dates", () => {
  for (const type of ["doctor", "staff", "room", "service", "equipment"]) assert.ok(migration.includes("'" + type + "'"));
  assert.match(migration, /effective_from TEXT NOT NULL/);
  assert.match(migration, /effective_to TEXT/);
  assert.match(migration, /capacity INTEGER NOT NULL DEFAULT 1/);
  assert.match(migration, /CHECK\(end_time > start_time\)/);
});

test("planned shifts and real operational events are separate tables", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS org_resource_plans/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS org_operational_events/);
  assert.match(organization, /current_event/);
  assert.match(organization, /e\.event_at>\?/);
  assert.match(organization, /15\*60\*1000/);
});

test("planning API is tenant-scoped and validates active department membership", () => {
  assert.match(organization, /path\.startsWith\("\/api\/org\/planning\/"\)/);
  assert.match(organization, /WHERE id=\? AND organization_id=\? AND active=1/);
  assert.match(organization, /return session\.role==="department_manager"&&departmentId===session\.department_id/);
  assert.match(organization, /WHERE p\.organization_id=\?/);
  assert.equal((organization.match(/url\.searchParams\.get\("departmentId"\)\|\|\(session\.role==="department_manager"\?session\.department_id:null\)/g)||[]).length, 2);
});

test("operational events require a bounded expiry, are audited and use an allowlist", () => {
  for (const type of ["present", "absent", "shift_started", "shift_ended", "room_open", "room_closed", "busy", "available", "queue_entered", "queue_called", "service_started", "service_completed", "cancelled", "no_show"]) assert.ok(organization.includes("'" + type + "'"));
  assert.match(organization, /expiresAt===null\|\|!Number\.isFinite\(expiresAt\)/);
  assert.match(organization, /expiresAt>Date\.now\(\)\+24\*60\*60\*1000/);
  assert.match(organization, /operational_event_created/);
  assert.match(organization, /event_at DESC LIMIT 1/);
});

test("stale or missing events are not presented as verified live availability", () => {
  assert.match(organization, /liveStateAvailable:/);
  assert.match(organization, /p\.current_event!==null/);
  assert.match(organization, /e\.expires_at>\?/);
});

test("appointment creation rejects a doctor marked absent, ended or busy by a fresh non-expired event", () => {
  assert.match(organization, /liveDoctorState=await db\.prepare\("SELECT event_type FROM org_operational_events/);
  assert.match(organization, /\["absent","shift_ended","busy"\]\.includes\(liveDoctorState\.event_type\)/);
  assert.match(organization, /Date\.now\(\)-15\*60\*1000/);
});

test("doctor appointments prefer the central effective-dated resource plan when one exists", () => {
  assert.match(organization, /const centralPlanExists=await db\.prepare\("SELECT id FROM org_resource_plans/);
  assert.match(organization, /effective_from<=\? AND \(effective_to IS NULL OR effective_to>=\?\)/);
  assert.match(organization, /:await db\.prepare\("SELECT id FROM doctor_schedules/);
  assert.match(organization, /org_operational_events WHERE organization_id=\? AND department_id=\? AND resource_type='doctor'/);
});

test("an appointment cannot be confirmed without a fresh positive doctor state", () => {
  assert.match(organization, /if\(b\.status==="confirmed"\)\{/);
  assert.match(organization, /event_type IN \('present','absent','shift_started','shift_ended','busy','available'\)/);
  assert.match(organization, /!state\|\|!\["present","shift_started","available"\]\.includes\(state\.event_type\)/);
  assert.match(organization, /پلان داکتر برای زمان این نوبت دیگر معتبر نیست/);
});

test("operational event plan choices are filtered to the selected department and exact resource", () => {
  const ui = readFileSync(new URL("../org-ui.js", import.meta.url), "utf8");
  assert.match(ui, /option\.dataset\.department=p\.department_id/);
  assert.match(ui, /option\.dataset\.resourceType=p\.resource_type/);
  assert.match(ui, /option\.dataset\.resourceName=p\.resource_name/);
  assert.match(ui, /eventDept\.addEventListener\("change",filterPlanChoices\)/);
});

test("owner must explicitly choose a department for plans and operational events", () => {
  const ui = readFileSync(new URL("../org-ui.js", import.meta.url), "utf8");
  assert.match(ui, /planDept\.add\(new Option\("انتخاب بخش",""\)\)/);
  assert.match(ui, /eventDept\.add\(new Option\("انتخاب بخش",""\)\)/);
  assert.match(ui, /planDept\.required=true;eventDept\.required=true/);
});
