import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handlePatientApi } from "../mahya-patient-api.js";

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
  assert.match(orgUi, /if\(allowed\.length&&currentUser\?\.role!=="owner"\)/);
  assert.match(orgUi, /if\(code==="doctors"&&currentUser\?\.role==="department_manager"\)/);
});

test("appointment creation validates the doctor's local weekday and working hours and inserts atomically", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  assert.match(organization, /timeZone:env\.ORG_TIME_ZONE\|\|"Asia\/Kabul"/);
  assert.match(organization, /weekday=\? AND start_time<=\? AND end_time>\?/);
  assert.match(organization, /INSERT INTO doctor_appointments[\s\S]*?WHERE NOT EXISTS \(SELECT 1 FROM doctor_appointments/);
  assert.match(organization, /این داکتر در روز و ساعت انتخاب‌شده برنامه فعال ندارد/);
  assert.match(organization, /این زمان برای داکتر قبلاً رزرو شده است/);
});

test("patient API denies general-manager clinical reads and owner clinical writes", async () => {
  const db = {
    prepare() {
      return {
        bind() {
          return { first: async () => ({ code: "doctors" }) };
        }
      };
    }
  };
  const helpers = {
    db,
    json: (data, status = 200) => new Response(JSON.stringify(data), { status }),
    fail: (message, status = 400) => new Response(JSON.stringify({ error: message }), { status }),
    bodyJson: async () => ({ type: "clinical_note", payload: { note: "test" } }),
    validText: value => typeof value === "string" && value.trim().length > 0,
    randomHex: () => "a".repeat(32),
    audit: async () => {}
  };
  const base = { organization_id: "org", user_id: "user", department_id: "org:doctors" };

  const generalManager = await handlePatientApi(
    new Request("https://example.test/api/org/patients/" + "b".repeat(32)),
    { ORG_DB: db, PATIENT_DATA_ENCRYPTION_KEY: "a".repeat(64) }, { ...base, role: "general_manager" }, helpers
  );
  assert.equal(generalManager.status, 403);

  const generalManagerRecords = await handlePatientApi(
    new Request("https://example.test/api/org/encounters/" + "c".repeat(32) + "/records"),
    { ORG_DB: db, PATIENT_DATA_ENCRYPTION_KEY: "a".repeat(64) }, { ...base, role: "general_manager" }, helpers
  );
  assert.equal(generalManagerRecords.status, 403);

  const ownerWrite = await handlePatientApi(
    new Request("https://example.test/api/org/encounters/" + "d".repeat(32) + "/records", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
    { ORG_DB: db, PATIENT_DATA_ENCRYPTION_KEY: "a".repeat(64) }, { ...base, role: "owner", department_id: null }, helpers
  );
  assert.equal(ownerWrite.status, 403);
});

test("inventory quantity changes and movement logs share an atomic D1 batch", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  assert.match(organization, /db\.batch\(\[\s*db\.prepare\("UPDATE inventory_items[\s\S]*?INSERT INTO inventory_movements[\s\S]*?WHERE changes\(\)>0/);
  assert.match(organization, /db\.batch\(\[\s*db\.prepare\("UPDATE pharmacy_items[\s\S]*?INSERT INTO pharmacy_movements[\s\S]*?WHERE changes\(\)>0/);
});

test("organization module APIs enforce department-scoped backend authorization", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const guards = [
    /const hrAccess\s*=\s*canManage\s*\|\|\s*\(session\.role\s*===\s*"department_manager"&&session\.department_id===session\.organization_id\+":hr"\);\s*if\(!hrAccess\)return fail/,
    /const ownDepartment\s*=\s*session\.organization_id\s*\+\s*":"\s*\+\s*moduleCode;[\s\S]{0,220}ownDepartment\)\)return fail/,
    /const financeAccess\s*=\s*canManage[\s\S]{0,180}if\(!financeAccess\)return fail/,
    /const wardsId\s*=\s*session\.organization_id\+":wards";[\s\S]{0,180}return fail/,
    /const pharmacyId\s*=\s*session\.organization_id\+":pharmacy";[\s\S]{0,180}return fail/,
    /const doctorsId\s*=\s*session\.organization_id\+":doctors";[\s\S]{0,180}return fail/,
    /const logisticsId\s*=\s*session\.organization_id\+":logistics";[\s\S]{0,180}return fail/
  ];
  for (const guard of guards) assert.match(organization, guard);
  assert.match(organization, /const managerAllowed\s*=\s*session\.role==="department_manager"&&\[receptionId,doctorsId\]\.includes\(session\.department_id\);[\s\S]{0,120}return fail/);
  assert.match(organization, /if\(session\.role!=="department_manager"\|\|!managerAllowed\)return fail/);
});

test("organization-wide managers are restricted from managing department accounts and clinical data remains separately gated", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const patientApi = readFileSync(new URL("../mahya-patient-api.js", import.meta.url), "utf8");
  assert.match(organization, /if\(session\.role!=="owner"\)return fail\("فقط مالک سازمان می‌تواند حساب‌های مدیر عمومی را مدیریت کند\."/);
  assert.match(organization, /const\s+canManage\s*=\s*session\.role\s*===\s*"owner"\s*\|\|\s*session\.role\s*===\s*"general_manager";/);
  assert.match(patientApi, /if\s*\(\s*session\.role\s*===\s*"general_manager"\s*\)\s*return false;/);
  assert.match(patientApi, /if\s*\(\s*session\.role\s*!==\s*"department_manager"\s*\)\s*return false;/);
  assert.match(patientApi, /if\(method\s*===\s*"POST"\s*&&\s*session\.role\s*===\s*"owner"\)\s*return fail\("دسترسی مالک به معلومات بالینی فقط خواندنی است\.",\s*403\);/);
});
