import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handlePatientApi } from "../mahya-patient-api.js";

const patientApi = readFileSync(new URL("../mahya-patient-api.js", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
const orgUi = readFileSync(new URL("../org-ui.js", import.meta.url), "utf8");
const organizationSource = readFileSync(new URL("../organization.js", import.meta.url), "utf8");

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
  const end = worker.indexOf(";\nconst MANAGEMENT_HTML", start + marker.length);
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
  assert.match(organization, /این داکتر در پلان رسمی و تاریخ انتخاب‌شده برنامه فعال ندارد/);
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
  const expected = [
    'session.department_id===session.organization_id+":hr"',
    'session.organization_id+":"+moduleCode',
    'session.department_id===session.organization_id+":finance"',
    'session.organization_id+":wards"',
    'session.organization_id+":pharmacy"',
    'session.organization_id+":doctors"',
    'session.organization_id+":logistics"',
    '[receptionId,doctorsId].includes(session.department_id)',
    'session.department_id===ownDepartment'
  ];
  for (const fragment of expected) assert.ok(organization.includes(fragment), "Missing authorization rule: " + fragment);
  assert.ok(organization.includes("if(!hrAccess)return fail"));
  assert.ok(organization.includes("if(!financeAccess)return fail"));
  assert.ok(organization.includes("if(!canManage&&!managerAllowed)return fail"));
});

test("organization-wide managers are restricted from department-account administration and clinical data", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const patientApi = readFileSync(new URL("../mahya-patient-api.js", import.meta.url), "utf8");
  assert.ok(organization.includes('const canManage=session.role==="owner"||session.role==="general_manager";'));
  assert.ok(organization.includes('if(session.role!=="owner")return fail("فقط مالک سازمان می‌تواند حساب‌های مدیر عمومی را مدیریت کند."'));
  assert.ok(patientApi.includes('if (session.role === "general_manager") return false;'));
  assert.ok(patientApi.includes('if (session.role !== "department_manager") return false;'));
  assert.ok(patientApi.includes('if (method === "POST" && session.role === "owner") return fail("دسترسی مالک به معلومات بالینی فقط خواندنی است.", 403);'));
});

test("management overview API and dashboard use the same organization-scoped summary contract", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const ui = readFileSync(new URL("../org-ui.js", import.meta.url), "utf8");
  const apiBlock = organization.slice(organization.indexOf('if(path==="/api/org/reports/overview"'), organization.indexOf('if(path.startsWith("/api/org/hr/attendance")'));
  const expected = ["departments","activeUsers","departmentManagers","patients","openEncounters","pendingTasks","financeEntries","activeStaff","openOperations","lowStockItems","pendingAppointments","totalBeds","occupiedBeds","pharmacyLowStock","expiredMedicines","activeDoctorSchedules"];
  assert.ok(apiBlock.includes('if(!canManage)return fail("فقط مالک و مدیر عمومی می‌توانند گزارش کلی سازمان را ببینند."'));
  assert.ok(apiBlock.includes('WHERE organization_id=?'));
  assert.ok(apiBlock.includes('report={summary:'));
  assert.ok(apiBlock.includes('return json(report);'));
  for (const key of expected) {
    assert.ok(apiBlock.includes(key), "API summary is missing " + key);
    assert.ok(ui.includes('["' + key + '"'), "Dashboard is missing summary field " + key);
  }
  assert.ok(apiBlock.includes('finance:finance.results||[]'));
  assert.ok(ui.includes('data.finance.forEach'));
  assert.ok(ui.includes('api("/api/org/security/health")'));
  assert.match(apiBlock, /const count=async\(sql,\.\.\.values\)=>\{const row=await db\.prepare\(sql\)\.bind\(\.\.\.values\)\.first\(\);return Number\(row\?\.total\|\|0\);\}/);
  assert.match(apiBlock, /catch\(_\)\{\s*return fail\("گزارش مدیریتی کامل نیست[\s\S]*?,503\);\s*\}/);
  assert.doesNotMatch(apiBlock, /\.all\(\)\.catch\(\(\)=>\(\{results:\[\]\}\)\)/);
  const auditBlock = organization.slice(organization.indexOf('if(path==="\/api\/org\/audit-logs"'), organization.indexOf('if(path==="\/api\/org\/reports\/overview"'));
  assert.match(auditBlock, /Number\.parseInt\(url\.searchParams\.get\("limit"\)\|\|"100",10\)/);
});

test("invoice payments are capped atomically and ledger/status updates depend on a successful payment", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const start = organization.indexOf('const invoicePayment=path.match(');
  const end = organization.indexOf('return fail("مسیر مالی پیدا نشد."', start);
  assert.notEqual(start, -1);
  const payment = organization.slice(start, end);
  assert.match(payment, /await db\.batch\(\[/);
  assert.match(payment, /INSERT INTO finance_payments[\s\S]*?SELECT[\s\S]*?SUM\(p\.amount_minor\)[\s\S]*?\+\?<=i\.total_minor/);
  assert.match(payment, /INSERT INTO finance_entries[\s\S]*?WHERE EXISTS \(SELECT 1 FROM finance_payments WHERE id=\? AND organization_id=\?\)/);
  assert.match(payment, /UPDATE finance_invoices[\s\S]*?WHERE id=\? AND organization_id=\? AND EXISTS \(SELECT 1 FROM finance_payments WHERE id=\? AND organization_id=\?\)/);
  assert.match(payment, /if\(!batch\[0\]\?\.meta\?\.changes\)return fail\([^;]+,409\);/);
  assert.match(payment, /WHERE id=\? AND organization_id=\?/);
});

test("financial, stock, and appointment mutations commit their audit records atomically", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const paymentStart = organization.indexOf("const invoicePayment=path.match(");
  const paymentEnd = organization.indexOf('return fail("مسیر مالی پیدا نشد."', paymentStart);
  const payment = organization.slice(paymentStart, paymentEnd);
  assert.match(payment, /INSERT INTO audit_logs[\s\S]*?WHERE EXISTS \(SELECT 1 FROM finance_payments/);
  assert.ok(payment.includes('"finance_invoice_payment_received"'));
  assert.doesNotMatch(payment, /await audit\(db,session\.organization_id,session\.user_id,"finance_invoice_payment_received"/);

  const pharmacyStart = organization.indexOf('if(path.startsWith("/api/org/pharmacy/"))');
  const pharmacyEnd = organization.indexOf('if(path.startsWith("/api/org/appointments"))', pharmacyStart);
  const pharmacy = organization.slice(pharmacyStart, pharmacyEnd);
  assert.match(pharmacy, /INSERT INTO pharmacy_movements[\s\S]*?db\.prepare\("INSERT INTO audit_logs[\s\S]*?WHERE EXISTS \(SELECT 1 FROM pharmacy_movements/);
  assert.ok(pharmacy.includes('"pharmacy_stock_"+b.type'));
  assert.doesNotMatch(pharmacy, /await audit\(db,session\.organization_id,session\.user_id,"pharmacy_stock_/);
  assert.ok(pharmacy.includes('if(method!=="GET"&&!(session.role==="department_manager"&&session.department_id===pharmacyId))return fail("فقط مدیر بخش دواخانه اجازه تغییر موجودی و ثبت گردش دوا را دارد.",403);'));
  assert.match(pharmacy, /JOIN pharmacy_items pi ON pi\.id=pm\.item_id AND pi\.organization_id=pm\.organization_id[\s\S]*?pi\.department_id=\?/);

  const inventoryStart = organization.indexOf('if(path==="/api/org/inventory/movements"&&method==="POST")');
  const inventoryEnd = organization.indexOf("return fail(\"مسیر درخواستی سازمانی پیدا نشد.\"", inventoryStart);
  const inventory = organization.slice(inventoryStart, inventoryEnd);
  assert.match(inventory, /INSERT INTO inventory_movements[\s\S]*?INSERT INTO audit_logs[\s\S]*?WHERE EXISTS \(SELECT 1 FROM inventory_movements/);
  assert.doesNotMatch(inventory, /await audit\(db,session\.organization_id,session\.user_id,b\.type/);

  const appointmentStart = organization.indexOf('if(path.startsWith("/api/org/appointments"))');
  const appointmentEnd = organization.indexOf('if(path.startsWith("/api/org/wards/")', appointmentStart);
  const appointments = organization.slice(appointmentStart, appointmentEnd);
  assert.ok(appointments.includes("UPDATE doctor_appointments") && appointments.includes("INSERT INTO audit_logs") && appointments.includes("WHERE EXISTS (SELECT 1 FROM doctor_appointments"));
  assert.doesNotMatch(appointments, /await audit\(db,session\.organization_id,session\.user_id,"appointment_created"/);

  const financeStart = organization.indexOf('if(path.startsWith("/api/org/finance/"))');
  const financeEnd = organization.indexOf('if(path.startsWith("/api/org/pharmacy/"))', financeStart);
  const finance = organization.slice(financeStart, financeEnd);
  for (const route of ['finance_account_created','finance_income_recorded','finance_expense_recorded','finance_invoice_created']) {
    assert.ok(finance.includes(route), 'missing atomic audit action: ' + route);
  }
  assert.ok(finance.indexOf("INSERT INTO finance_accounts") < finance.indexOf("INSERT INTO audit_logs", finance.indexOf("INSERT INTO finance_accounts")) && finance.indexOf("INSERT INTO audit_logs", finance.indexOf("INSERT INTO finance_accounts")) < finance.indexOf("WHERE EXISTS (SELECT 1 FROM finance_accounts"));
  assert.ok(finance.indexOf("INSERT INTO finance_entries") < finance.indexOf("INSERT INTO audit_logs", finance.indexOf("INSERT INTO finance_entries")) && finance.indexOf("WHERE EXISTS (SELECT 1 FROM finance_entries") > finance.indexOf("INSERT INTO finance_entries"));
  assert.ok(finance.indexOf("INSERT INTO finance_invoices") < finance.indexOf("INSERT INTO audit_logs", finance.indexOf("INSERT INTO finance_invoices")) && finance.indexOf("WHERE EXISTS (SELECT 1 FROM finance_invoices") > finance.indexOf("INSERT INTO finance_invoices"));

  assert.ok(pharmacy.indexOf("INSERT INTO pharmacy_items") < pharmacy.indexOf("INSERT INTO audit_logs", pharmacy.indexOf("INSERT INTO pharmacy_items")) && pharmacy.indexOf("WHERE EXISTS (SELECT 1 FROM pharmacy_items") > pharmacy.indexOf("INSERT INTO pharmacy_items"));
  const inventoryCreateStart = organization.indexOf('if(path==="/api/org/inventory"&&(method==="GET"||method==="POST"))');
  const inventoryCreateEnd = organization.indexOf('if(path==="/api/org/inventory/movements"&&method==="POST")', inventoryCreateStart);
  const inventoryCreate = organization.slice(inventoryCreateStart, inventoryCreateEnd);
  assert.ok(inventoryCreate.indexOf("INSERT INTO inventory_items") < inventoryCreate.indexOf("INSERT INTO audit_logs", inventoryCreate.indexOf("INSERT INTO inventory_items")) && inventoryCreate.indexOf("WHERE EXISTS (SELECT 1 FROM inventory_items") > inventoryCreate.indexOf("INSERT INTO inventory_items"));
});


test("HR, operations, ward, and doctor-schedule mutations commit audit records atomically", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const hrStart = organization.indexOf('if(path.startsWith("/api/org/hr/attendance")');
  const hrEnd = organization.indexOf('const operationalModules=', hrStart);
  const hr = organization.slice(hrStart, hrEnd);
  for (const [action, table] of [
    ["hr_attendance_recorded", "hr_attendance"],
    ["hr_leave_requested", "hr_leave_requests"],
    ["hr_leave_reviewed", "hr_leave_requests"],
    ["hr_staff_created", "hr_staff_records"],
    ["hr_staff_status_changed", "hr_staff_records"]
  ]) {
    assert.ok(hr.includes(action), "missing HR audit action: " + action);
    assert.ok(hr.includes("INSERT INTO audit_logs"));
    assert.ok(hr.includes("WHERE EXISTS (SELECT 1 FROM " + table), "audit must depend on committed " + table);
  }

  const operationsStart = organization.indexOf("const operationalModules=");
  const operationsEnd = organization.indexOf('if(path.startsWith("/api/org/finance/"))');
  const operations = organization.slice(operationsStart, operationsEnd);
  for (const action of ["operation_record_created", "operation_record_updated"]) {
    assert.ok(operations.includes(action), "missing operations audit action: " + action);
  }
  assert.ok(operations.includes("WHERE EXISTS (SELECT 1 FROM organization_operation_records"));

  const wardsStart = organization.indexOf('if(path.startsWith("/api/org/wards/beds"))');
  const wardsEnd = organization.indexOf('if(path.startsWith("/api/org/pharmacy/"))', wardsStart);
  const wards = organization.slice(wardsStart, wardsEnd);
  for (const action of ["ward_bed_created", "ward_bed_status_changed"]) {
    assert.ok(wards.includes(action), "missing ward audit action: " + action);
  }
  assert.ok(wards.includes("WHERE EXISTS (SELECT 1 FROM ward_beds"));

  const doctorsStart = organization.indexOf('if(path.startsWith("/api/org/doctors/schedule"))');
  const doctorsEnd = organization.indexOf('if(path==="/api/org/inventory"&&(method==="GET"||method==="POST"))', doctorsStart);
  const doctors = organization.slice(doctorsStart, doctorsEnd === -1 ? undefined : doctorsEnd);
  for (const action of ["doctor_schedule_created", "doctor_schedule_status_changed"]) {
    assert.ok(doctors.includes(action), "missing doctor schedule audit action: " + action);
  }
  assert.ok(doctors.includes("WHERE EXISTS (SELECT 1 FROM doctor_schedules"));
});


test("password and manager-account changes commit revocation and audit together", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const passwordStart = organization.indexOf('if(path==="/api/org/change-password"');
  const passwordEnd = organization.indexOf('if(session.must_change_password)', passwordStart);
  const password = organization.slice(passwordStart, passwordEnd);
  assert.ok(password.includes("await db.batch(["));
  assert.ok(password.includes("UPDATE management_sessions SET revoked_at"));
  assert.ok(password.includes("INSERT INTO audit_logs"));
  assert.ok(password.includes("password_changed"));

  const accountActions = [
    ["general_manager_created", 'if(path==="/api/org/general-managers"&&method==="POST")'],
    ["general_manager_updated", 'if(generalManagerMatch&&method==="PATCH"){'],
    ["department_manager_created", 'if(path==="/api/org/users"&&method==="POST")'],
  ];
  for (const [action, marker] of accountActions) {
    let start = organization.indexOf(marker);
    assert.notEqual(start, -1, "missing account route for " + action);
    assert.notEqual(start, -1, "missing update handler for " + action);
    const next = organization.indexOf("\n  if(", start + marker.length);
    const block = organization.slice(start, next === -1 ? undefined : next);
    assert.ok(block.includes("INSERT INTO audit_logs"), "missing audit insert for " + action);
    assert.ok(block.includes(action), "missing audit action " + action);
    if (action.endsWith("_updated")) assert.ok(block.includes("await db.batch(statements)"), "account update and session revocation must be batched");
  }

  assert.ok(organization.includes('"department_manager_updated"'));
  assert.ok(organization.includes('await db.batch(statements)'));

  const appointmentsStart = organization.indexOf('if(path.startsWith("/api/org/appointments"))');
  const appointmentsEnd = organization.indexOf('if(path.startsWith("/api/org/doctors/schedule"))', appointmentsStart);
  const appointments = organization.slice(appointmentsStart, appointmentsEnd);
  assert.ok(appointments.includes("appointment_status_changed"));
  assert.ok(appointments.includes("UPDATE doctor_appointments") && appointments.includes("INSERT INTO audit_logs") && appointments.includes("WHERE EXISTS (SELECT 1 FROM doctor_appointments"));
});


test("owner bootstrap and successful login write their audit rows in the same D1 batch", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const bootstrapStart = organization.indexOf('if(path==="/api/org/bootstrap"');
  const bootstrapEnd = organization.indexOf('if(path==="/api/org/login"', bootstrapStart);
  const bootstrap = organization.slice(bootstrapStart, bootstrapEnd);
  assert.ok(bootstrap.includes("statements.push(db.prepare(\"INSERT INTO audit_logs"));
  assert.ok(bootstrap.includes("await db.batch(statements)"));
  assert.ok(!bootstrap.includes('await audit(db,env.ORG_ID,userId,"bootstrap_owner_created"'));

  const loginStart = organization.indexOf('if(path==="/api/org/login"');
  const loginEnd = organization.indexOf('if(path==="/api/org/session"', loginStart);
  const login = organization.slice(loginStart, loginEnd);
  assert.ok(login.includes("const tokenHash=await sha256(token)"));
  assert.ok(login.includes("await db.batch(["));
  assert.ok(login.includes("INSERT INTO management_sessions"));
  assert.ok(login.includes("INSERT INTO audit_logs"));
  assert.ok(!login.includes('await audit(db,u.organization_id,u.id,"login"'));
});


test("patient, encounter, clinical, and workflow mutations commit audit records atomically", () => {
  const patientApi = readFileSync(new URL("../mahya-patient-api.js", import.meta.url), "utf8");
  const actions = [
    "patient_access_revoked",
    "patient_access_granted",
    "patient_registered",
    "patient_encounter_created",
    "workflow_task_created",
    "workflow_task_status_changed",
    "clinical_record_created"
  ];
  for (const action of actions) {
    const actionAt = patientApi.indexOf('"' + action + '"');
    assert.notEqual(actionAt, -1, "missing patient audit action: " + action);
    const batchAt = patientApi.lastIndexOf("await db.batch([", actionAt);
    assert.notEqual(batchAt, -1, "mutation is not in a D1 batch: " + action);
    const auditAt = patientApi.indexOf("INSERT INTO audit_logs", batchAt);
    assert.ok(auditAt >= batchAt && auditAt < actionAt, "audit insert is not in the same batch: " + action);
  }
  for (const action of actions) {
    assert.ok(!patientApi.includes("await audit(db, session.organization_id, session.user_id, \"" + action + "\""),
      "mutation audit must not be written after the transaction: " + action);
  }
});


test("patient timeline events are inserted atomically with their source mutations", async () => {
  const patientApi = readFileSync(new URL("../mahya-patient-api.js", import.meta.url), "utf8");
  assert.match(patientApi, /async function timelineStatement\([\s\S]*?INSERT INTO patient_timeline_events[\s\S]*?SELECT \?,\?,\?,\?,\?,\?,\?,\?,\?,\? WHERE EXISTS \(/);
  assert.doesNotMatch(patientApi, /appendTimeline\(/);

  const expectedGuards = [
    ["access_revoked", "patient_access_grants"],
    ["access_granted", "patient_access_grants"],
    ["patient_registered", "patients"],
    ["encounter_created", "patient_encounters"],
    ["workflow_task_created", "workflow_tasks"],
    ["clinical_record_created", "clinical_records"]
  ];
  for (const [event, table] of expectedGuards) {
    const eventAt = patientApi.indexOf('"'+event+'"');
    assert.notEqual(eventAt, -1, "missing timeline event: " + event);
    const statementAt = patientApi.lastIndexOf("timelineStatement(", eventAt);
    assert.notEqual(statementAt, -1, "timeline event is not prepared before its batch: " + event);
    const batchAt = patientApi.indexOf("await db.batch([", statementAt);
    assert.ok(batchAt > eventAt, "timeline statement must be included in the source mutation batch: " + event);
    const tableGuardAt = patientApi.indexOf("SELECT 1 FROM " + table, statementAt);
    assert.ok(tableGuardAt > statementAt && tableGuardAt < batchAt, "timeline guard must check the committed source row: " + event);
  }

  let batchStatements = [];
  let random = 0;
  const db = {
    prepare(sql) {
      return {
        sql,
        bind(...values) { return { sql, values, first: async () => ({ code: "reception" }) }; },
        async first() { return { code: "reception" }; }
      };
    },
    async batch(statements) {
      batchStatements = statements;
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
  const helpers = {
    db,
    json: (data, status = 200) => new Response(JSON.stringify(data), { status }),
    fail: (message, status = 400) => new Response(JSON.stringify({ error: message }), { status }),
    bodyJson: async () => ({ fullName: "Test Patient" }),
    validText: (value, min, max) => typeof value === "string" && value.trim().length >= min && value.trim().length <= max,
    randomHex: length => (++random).toString(16).padStart(length * 2, "0").slice(-length * 2),
    audit: async () => {}
  };
  const response = await handlePatientApi(
    new Request("https://example.test/api/org/patients", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fullName: "Test Patient" })
    }),
    { ORG_DB: db, PATIENT_DATA_ENCRYPTION_KEY: "a".repeat(64), PATIENT_DATA_KEY_VERSION: 1 },
    { organization_id: "org", user_id: "user", department_id: "org:reception", role: "department_manager" },
    helpers
  );
  assert.equal(response.status, 201);
  assert.ok(batchStatements.length > 3);
  assert.ok(batchStatements.some(statement => statement.sql.includes('patient_search_index')));
  assert.ok(batchStatements.some(statement => statement.sql.includes("INSERT INTO patients")));
  assert.ok(batchStatements.some(statement => statement.sql.includes("INSERT INTO audit_logs")));
  assert.ok(batchStatements.some(statement => statement.sql.includes("INSERT INTO patient_timeline_events")));
  const timeline = batchStatements.find(statement => statement.sql.includes("INSERT INTO patient_timeline_events"));
  assert.match(timeline.sql, /WHERE EXISTS \(SELECT 1 FROM patients WHERE id=\? AND organization_id=\?\)/);
});


test("logout revokes the management session and writes its audit record atomically", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const start = organization.indexOf('if(path==="/api/org/logout"&&method==="POST")');
  const end = organization.indexOf("const session=await getSession", start);
  assert.notEqual(start, -1);
  const logout = organization.slice(start, end);
  assert.ok(logout.includes("await db.batch(["));
  assert.ok(logout.includes("UPDATE management_sessions SET revoked_at"));
  assert.ok(logout.includes("INSERT INTO audit_logs"));
  assert.ok(logout.includes("'logout','session'"));
  assert.ok(logout.includes("WHERE id_hash=? AND revoked_at=?"));
  assert.doesNotMatch(logout, /\.run\(\)/);
});


test("exceptional patient grants are limited to active clinical department managers", () => {
  const grantStart = patientApi.indexOf('const grantMatch = path.match(');
  const grantEnd = patientApi.indexOf('const patientMatch = path.match(', grantStart);
  const grant = patientApi.slice(grantStart, grantEnd);
  assert.match(grant, /JOIN departments d ON d\.id=u\.department_id AND d\.organization_id=u\.organization_id/);
  assert.match(grant, /u\.role='department_manager' AND d\.active=1/);
  assert.match(grant, /d\.code IN \('doctors','nursing','laboratory','radiology','pharmacy','reception'\)/);
  assert.doesNotMatch(grant, /SELECT id,active FROM users/);
});

test("finance department can invoice only patients with an active billing workflow task", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const start = organization.indexOf('if(path==="/api/org/finance/invoices"&&method==="POST")');
  const end = organization.indexOf('const invoicePayment=path.match(', start);
  const route = organization.slice(start, end);
  assert.match(route, /wt\.target_department_id=\? AND wt\.task_type='billing' AND wt\.status IN \('pending','accepted','in_progress','awaiting_approval'\)/);
  assert.match(route, /canManage\?1:0/);
});

test("appointment status changes follow pending-confirmed-completed and cancellation transitions", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const start = organization.indexOf('const match=path.match(/^\\/api\\/org\\/appointments');
  const end = organization.indexOf('return fail("مسیر نوبت‌دهی پیدا نشد."', start);
  const route = organization.slice(start, end);
  assert.match(route, /b\.status==="confirmed"\?\["pending"\]:b\.status==="completed"\?\["confirmed"\]:\["pending","confirmed"\]/);
  assert.match(route, /status IN \("\+statusSlots\+"\)/);
  assert.match(route, /\.\.\.allowedFrom/);
  assert.match(organization, /scheduledAt%60000!==0/);
  assert.match(organization, /catch\(_error\)\{return fail\("در پردازش درخواست سازمانی خطای داخلی رخ داد/);
});


test("inventory movement history joins items within the same organization", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  assert.ok(organization.includes("JOIN inventory_items i ON i.id=m.item_id AND i.organization_id=m.organization_id"));
});

 
test("public chat remains nested inside its public-view and chat-card containers", () => {
  const marker = "const INDEX_HTML = ";
  const start = worker.indexOf(marker);
  const end = worker.indexOf(";\nconst STYLES_CSS", start + marker.length);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const html = JSON.parse(worker.slice(start + marker.length, end));
  const publicStart = html.indexOf('<div id="public-view">');
  const chatStart = html.indexOf('<section class="chat-card"');
  const messagesStart = html.indexOf('<div id="messages"');
  const chatEnd = html.indexOf("</section>", chatStart);
  const publicEnd = html.indexOf("</div>", chatEnd);
  assert.ok(publicStart >= 0 && chatStart > publicStart);
  assert.ok(messagesStart > chatStart && chatEnd > messagesStart);
  assert.ok(publicEnd > chatEnd);
  assert.ok(html.slice(publicStart, publicEnd).includes('id="messages"'));
});

test("owner AI chat receives authenticated identity and aggregated, Kabul-day management counts", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const start = organization.indexOf('if(path==="/api/org/chat/send"&&method==="POST")');
  const end = organization.indexOf("const patientResponse =", start);
  const chat = organization.slice(start, end);
  assert.ok(chat.includes('userName:session.display_name||session.username'));
  assert.ok(chat.includes('roleLabel:roleLabels[session.role]'));
  assert.ok(chat.includes('if(session.role==="owner"||session.role==="general_manager")'));
  assert.ok(chat.includes('FROM departments WHERE organization_id=? AND active=1'));
  assert.ok(chat.includes("role='general_manager' AND active=1"));
  assert.ok(chat.includes("role='department_manager' AND active=1"));
  assert.ok(chat.includes("COUNT(DISTINCT patient_id) AS total FROM patient_encounters"));
  assert.ok(chat.includes("opened_at>=? AND opened_at<?"));
  assert.ok(chat.includes("timeZone:\"Asia/Kabul\""));
  assert.ok(chat.includes("uniquePatientsVisitedToday"));
  assert.ok(chat.includes("status='active'"));
  assert.ok(chat.includes("newPatientRegistrationsToday"));
  assert.ok(chat.includes("CONTEXT (trusted session data):"));
  assert.ok(chat.includes("فقط آمار تجمیعی"));
  assert.ok(!chat.includes("SELECT p.identity_ciphertext"));
});

test("organization AI conversations are private to the authenticated account and tenant", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const start = organization.indexOf("// Private durable AI conversations");
  const end = organization.indexOf("const patientResponse =", start);
  assert.notEqual(start, -1);
  const chat = organization.slice(start, end);
  assert.match(chat, /FROM org_chat_conversations c WHERE organization_id=\? AND user_id=\?/);
  assert.match(chat, /WHERE id=\? AND organization_id=\? AND user_id=\?/);
  assert.match(chat, /FROM org_chat_messages WHERE conversation_id=\? AND organization_id=\? AND user_id=\?/);
  assert.match(chat, /INSERT INTO org_chat_messages/);
  assert.match(chat, /DELETE FROM org_chat_conversations WHERE id=\? AND organization_id=\? AND user_id=\?/);
  assert.match(chat, /if\(!owner\)return fail\("گفتگو پیدا نشد یا به حساب شما تعلق ندارد\.",404\)/);
});

test("AI chat keeps a durable transcript and periodically refreshes a bounded memory summary", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../migrations/0007_mahya_chat_memory.sql", import.meta.url), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS org_chat_conversations/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS org_chat_messages/);
  assert.match(migration, /ON DELETE CASCADE/);
  assert.match(migration, /memory_summary TEXT NOT NULL DEFAULT ''/);
  assert.match(organization, /SELECT COUNT\(\*\) AS total FROM org_chat_messages/);
  assert.match(organization, /summary_message_count/);
  assert.match(organization, /خلاصه فشرده و دقیق حافظه این گفتگو/);
});

test("organization AI chat stores encrypted content and encrypted rolling summaries", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../migrations/0008_mahya_encrypt_chat_memory.sql", import.meta.url), "utf8");
  assert.match(organization, /encryptPatientPayload\(\{content:message\}/);
  assert.match(organization, /decryptPatientPayload\(row\.content_ciphertext/);
  assert.match(organization, /encryptPatientPayload\(\{summary\}/);
  assert.match(organization, /memory_summary_ciphertext/);
  assert.match(migration, /RENAME COLUMN content TO content_ciphertext/);
  assert.match(migration, /RENAME COLUMN memory_summary TO memory_summary_ciphertext/);
  assert.match(organization, /const history=fullHistory\.slice\(-12\)/);
});


test("every reception intake requires a complaint and is stored with encrypted intake details", () => {
  assert.match(patientApi, /path === "\/api\/org\/reception\/intakes" && method === "POST"/);
  assert.match(patientApi, /session\.role !== "department_manager" \|\| code !== "reception"/);
  assert.match(patientApi, /validText\(complaint, 3, 2000\)/);
  assert.match(patientApi, /encryptPatientPayload\(intake,env,encryptionContext\(session,encounterId,"encounter_chief_complaint"\)\)/);
  assert.match(patientApi, /await db\.batch\(\[[\s\S]*?INSERT INTO patients[\s\S]*?INSERT INTO patient_encounters/);
});

test("reception referral validates the selected doctor's current Kabul schedule and specialty", () => {
  assert.match(patientApi, /timeZone:env\.ORG_TIME_ZONE\|\|"Asia\/Kabul"/);
  assert.match(patientApi, /weekday=\? AND start_time<=\? AND end_time>\?/);
  assert.match(patientApi, /schedule\.specialty !== intake\.suggestedSpecialty/);
  assert.match(patientApi, /برنامه انتخاب‌شده اکنون فعال نیست/);
});

test("reception UI captures complaint, history, urgency and routes to the doctor's queue", () => {
  assert.match(orgUi, /علت مراجعه را به زبان خود مریض ثبت کنید/);
  assert.match(orgUi, /سابقه بیماری یا مراجعه قبلی/);
  assert.match(orgUi, /حالت اضطراری/);
  assert.match(orgUi, /\/api\/org\/reception\/intakes/);
  assert.match(orgUi, /ارسال به صف عمومی داکتران/);
  assert.match(orgUi, /داکتر ارجاع‌شده/);
});

test("urgent intake warns reception to bypass routine waiting and shows next scheduled doctor when none is active", () => {
  assert.match(orgUi, /ثبت در سیستم جایگزین رسیدگی فوری نیست/);
  assert.match(orgUi, /نزدیک‌ترین برنامه بعدی/);
});


test("appointment UI selects an accessible patient record and provides an explicit back control", () => {
  assert.match(orgUi, /api\("\/api\/org\/patients"\)/);
  assert.match(orgUi, /جست‌وجوی مریض/);
  assert.match(orgUi, /patients\/search\?q=/);
  assert.match(orgUi, /بازگشت به بخش قبلی/);
});

test("patient search is tenant-scoped and uses keyed HMAC blind indexes", () => {
  assert.match(patientApi, /patient_search_index/);
  assert.match(patientApi, /patientSearchHash/);
  assert.match(patientApi, /HMAC/);
  assert.ok(patientApi.includes("path===\"/api/org/patients/search\""));
  assert.match(patientApi, /HAVING COUNT\(DISTINCT si\.token_hash\)=\?/);
  assert.match(patientApi, /LIMIT 20/);
});
test("new patients and reception intakes write blind search indexes atomically", () => {
  assert.match(patientApi, /patientSearchStatements\(db,env,session,patientId,identity,patientNumber\)/);
  assert.match(patientApi, /patientSearchStatements\(db,env,session,id,identity,patientNumber\)/);
  assert.match(patientApi, /\.\.\.searchIndexStatements/);
});
test("appointment UI searches and selects a patient and can register a new one", () => {
  assert.match(orgUi, /\/api\/org\/patients\/search\?q=/);
  assert.match(orgUi, /ثبت مریض جدید/);
  assert.match(orgUi, /\/api\/org\/reception\/intakes/);
  assert.match(orgUi, /selectedPatientNumber/);
});

test("legacy patient search reindex is owner-only, paginated, decrypts identities and writes bounded blind-index batches", () => {
  assert.ok(patientApi.includes('path==="/api/org/patients/search/reindex" && method==="POST"'));
  assert.match(patientApi, /session\.role!=="owner"/);
  assert.match(patientApi, /NOT EXISTS \(SELECT 1 FROM patient_search_index/);
  assert.match(patientApi, /await readIdentity\(row,env,session\)/);
  assert.match(patientApi, /offset\+=80/);
  assert.match(patientApi, /nextCursor:last,complete:/);
});
test("owner UI can run the legacy patient search reindex until all pages complete", () => {
  assert.match(orgUi, /بازسازی جست‌وجوی پرونده‌های قبلی/);
  assert.match(orgUi, /patients\/search\/reindex\?after=/);
  assert.match(orgUi, /if\(result\.complete\)break/);
});


test("appointment UI uses active doctor schedules and displays appointment times in Afghanistan time", () => {
  assert.ok(orgUi.includes('api("/api/org/doctors/schedule")'));
  assert.ok(orgUi.includes('document.createElement("select");doctor.required=true'));
  assert.ok(orgUi.includes('timeZone:"Asia/Kabul"'));
  assert.ok(orgUi.includes("بیرون از ساعات برنامهٔ داکتر پذیرفته نمی‌شود"));
});

test("private chat conversation creation writes to the encrypted summary column", () => {
  assert.ok(organizationSource.includes("title,memory_summary_ciphertext,summary_message_count"));
  assert.ok(!organizationSource.includes("title,memory_summary,summary_message_count"));
});

test("workflow task transitions are forward-only and compare-and-set against the current status", () => {
  assert.ok(patientApi.includes('pending: ["accepted", "rejected"]'));
  assert.ok(patientApi.includes('accepted: ["in_progress", "rejected"]'));
  assert.ok(patientApi.includes('in_progress: ["completed", "rejected"]'));
  assert.ok(patientApi.includes('AND status=?'));
});
test("task queue UI presents only the next valid workflow actions", () => {
  assert.ok(orgUi.includes('task.status==="pending"?[["accepted","پذیرش"],["rejected","رد درخواست"]]'));
  assert.ok(orgUi.includes('taskStatusLabels[task.status]'));
});

test("doctor schedule screen describes and aggregates all appointment slots", () => {
  assert.ok(orgUi.includes("نوبت‌های مریضان را نیز از گزینهٔ مدیریت نوبت‌ها ثبت و پیگیری نمایید"));
  assert.ok(orgUi.includes("groupedSchedules.get(item.doctor_name).push(item)"));
  assert.ok(!orgUi.includes("این بخش هنوز نوبت‌دهی مریضان و تأیید ملاقات را انجام نمی‌دهد"));
});

test("inpatient admission is restricted to ward managers and requires active patient encounter and vacant bed", () => {
  assert.ok(organizationSource.includes('session.role==="department_manager"&&session.department_id===wardsId'));
  assert.ok(organizationSource.includes("status='vacant'"));
  assert.ok(organizationSource.includes("encounter_type='inpatient'"));
  assert.ok(organizationSource.includes("ward_admissions_one_active_bed"));
  assert.ok(organizationSource.includes("ward_admissions_one_active_patient"));
});
test("ward UI supports admission and discharge with bed release", () => {
  assert.ok(orgUi.includes('api("/api/org/wards/admissions",{method:"POST"'));
  assert.ok(orgUi.includes("ترخیص و آزادسازی بستر"));
  assert.ok(orgUi.includes('api("/api/org/wards/admissions/"+admission.id,{method:"PATCH"'));
});

test("manual bed status changes cannot fake occupancy or release an active admission", () => {
  assert.ok(organizationSource.includes('if(!["vacant","maintenance"].includes(b.status))'));
  assert.ok(organizationSource.includes("NOT EXISTS (SELECT 1 FROM ward_admissions a WHERE a.bed_id=ward_beds.id"));
  assert.ok(!orgUi.includes('occupied:"اشغال"'));
});


test("all department workspaces enforce assigned-manager scope and organization-wide read-only access", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  assert.ok(organization.includes('const departmentRouteMatch=path.match(/^\\/api\\/org\\/(hr|finance|wards|pharmacy|inventory|doctors\\/schedule)(?:\\/|$)/)'));
  assert.ok(organization.includes('session.role==="department_manager"&&session.department_id!==ownDepartment'));
  assert.ok(organization.includes('if(canManage&&method!=="GET")return fail("مالک و مدیر عمومی در محیط بخش‌ها فقط دسترسی مشاهده دارند.",403)'));
  assert.ok(organization.includes('allowedAppointmentDepartments=[session.organization_id+":reception",session.organization_id+":doctors"]'));
  assert.ok(organization.includes('if(path.startsWith("/api/org/planning/")&&canManage&&method!=="GET")'));
  for (const code of ["information","wards","equipment","general_services","public_relations"]) {
    assert.ok(organization.includes('"' + code + '"'), "Missing operational workspace: " + code);
  }
});

test("department managers cannot cross into another department through shared endpoints", () => {
  const organization = readFileSync(new URL("../organization.js", import.meta.url), "utf8");
  assert.ok(organization.includes('const ownDepartment=session.organization_id+":"+routeDepartmentCode'));
  assert.ok(organization.includes('allowedAppointmentDepartments.includes(session.department_id)'));
  assert.ok(organization.includes('routeDepartmentCode="appointments"'));
});


test("doctor department managers open the dedicated doctor schedule workspace", () => {
  assert.ok(orgUi.includes('if(code==="doctors"||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("داکتران"))){await openDoctorSchedule();'));
  assert.ok(orgUi.includes("async function openDoctorSchedule()"));
});


test("planning workspace defines and invokes its own plan-choice filter", () => {
  const start = orgUi.indexOf("async function openResourcePlanning()");
  const end = orgUi.indexOf("function enterModuleView()", start);
  const planning = orgUi.slice(start, end);
  assert.ok(planning.includes("const filterPlanChoices=()=>"));
  assert.ok(planning.includes("filterPlanChoices();"));
  assert.ok(planning.includes('eventDept.addEventListener("change",filterPlanChoices)'));
  assert.ok(!planning.includes("filterPlanChoicess"));
  const hrStart = orgUi.indexOf("async function openHrWorkspace()");
  const hrEnd = orgUi.indexOf("async function openBedsWorkspace()", hrStart);
  const hr = orgUi.slice(hrStart, hrEnd);
  assert.ok(!hr.includes("filterPlanChoices"));
});
