import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const patientApi = readFileSync(new URL("../mahya-patient-api.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
const orgUi = readFileSync(new URL("../org-ui.js", import.meta.url), "utf8");

test("general managers are denied patient access before exceptional grants are checked", () => {
  const start = patientApi.indexOf("async function canAccessPatient");
  const end = patientApi.indexOf("\n}", start);
  assert.notEqual(start, -1);
  const body = patientApi.slice(start, end);
  assert.match(body, /if\s*\(session\.role\s*===\s*"owner"\)\s*return true;/);
  assert.match(body, /if\s*\(session\.role\s*===\s*"general_manager"\)\s*return false;/);
  assert.ok(body.indexOf('session.role === "general_manager"') < body.indexOf("hasGrant(db, session, patientId)"));
});

test("owner clinical record access is read-only and general managers are excluded", () => {
  assert.match(patientApi, /if\s*\(!\["department_manager",\s*"owner"\]\.includes\(session\.role\)\)\s*return fail\([^;]+,\s*403\);/);
  assert.match(patientApi, /if\s*\(method\s*===\s*"POST"\s*&&\s*session\.role\s*===\s*"owner"\)\s*return fail\("دسترسی مالک به معلومات بالینی فقط خواندنی است\.",\s*403\);/);
});

test("deployed Worker embeds the current organization UI source", () => {
  const marker = "const ORG_UI_JS = ";
  const start = worker.indexOf(marker);
  const end = worker.indexOf(";\nconst APP_JS", start + marker.length);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const embedded = JSON.parse(worker.slice(start + marker.length, end));
  assert.equal(embedded, orgUi);
});

test("appointment creation requires an active scheduled doctor and rejects exact-time conflicts", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  assert.match(organization, /SELECT id FROM doctor_schedules WHERE organization_id=\? AND doctor_name=\? AND active=1 LIMIT 1/);
  assert.match(organization, /SELECT id FROM doctor_appointments WHERE organization_id=\? AND doctor_name=\? AND scheduled_at=\? AND status IN \('pending','confirmed'\) LIMIT 1/);
});
