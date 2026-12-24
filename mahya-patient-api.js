import { encryptPatientPayload, decryptPatientPayload } from "./mahya-crypto.js";

const CLINICAL_DEPARTMENTS = new Set(["doctors", "nursing", "laboratory", "radiology", "pharmacy", "reception"]);
const RECORD_TYPES_BY_DEPARTMENT = {
  doctors: new Set(["clinical_note", "diagnosis", "prescription", "discharge_summary", "other"]),
  nursing: new Set(["clinical_note", "other"]),
  laboratory: new Set(["lab_result"]),
  radiology: new Set(["imaging_report"]),
  pharmacy: new Set(["other"])
};
const now = () => Date.now();
const validId = value => typeof value === "string" && /^[a-f0-9]{32}$/i.test(value);
const clean = value => typeof value === "string" ? value.trim() : "";

async function departmentCode(db, session) {
  if (!session.department_id) return null;
  const row = await db.prepare("SELECT code FROM departments WHERE id=? AND organization_id=? AND active=1")
    .bind(session.department_id, session.organization_id).first();
  return row?.code || null;
}

async function hasGrant(db, session, patientId) {
  const row = await db.prepare(
    "SELECT id FROM patient_access_grants WHERE organization_id=? AND patient_id=? AND user_id=? AND revoked_at IS NULL AND expires_at>? LIMIT 1"
  ).bind(session.organization_id, patientId, session.user_id, now()).first();
  return !!row;
}

async function canAccessPatient(db, session, patientId) {
  const grant = await hasGrant(db, session, patientId);
  if (grant) return true;
  const created = await db.prepare("SELECT id FROM patients WHERE organization_id=? AND id=? AND created_by=? LIMIT 1")
    .bind(session.organization_id, patientId, session.user_id).first();
  if (created) return true;
  if (session.role !== "department_manager") return false;
  const row = await db.prepare(
    "SELECT id FROM patient_encounters WHERE organization_id=? AND patient_id=? AND assigned_department_id=? LIMIT 1"
  ).bind(session.organization_id, patientId, session.department_id).first();
  return !!row;
}

function encryptionContext(session, recordId, purpose) {
  return { organizationId: session.organization_id, recordId, purpose };
}

async function readIdentity(row, env, session) {
  return decryptPatientPayload(
    row.identity_ciphertext,
    env,
    encryptionContext(session, row.id, "patient_identity")
  );
}

async function readClinicalRecord(row, env, session) {
  return decryptPatientPayload(
    row.payload_ciphertext,
    env,
    encryptionContext(session, row.id, "clinical_record:" + row.record_type)
  );
}

async function appendTimeline(db, session, env, randomHex, patientId, encounterId, eventType, departmentId, payload = null) {
  const eventId = randomHex(16), createdAt = now();
  const encryptedPayload = payload
    ? await encryptPatientPayload(payload, env, encryptionContext(session, eventId, "timeline:" + eventType))
    : null;
  await db.prepare(
    "INSERT INTO patient_timeline_events (id,organization_id,patient_id,encounter_id,event_type,department_id,actor_user_id,encrypted_payload,encryption_key_version,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
  ).bind(eventId, session.organization_id, patientId, encounterId, eventType, departmentId, session.user_id,
    encryptedPayload, encryptedPayload ? Number(env.PATIENT_DATA_KEY_VERSION || 1) : null, createdAt).run();
}

export async function handlePatientApi(request, env, session, helpers) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (!path.startsWith("/api/org/patients") && !path.startsWith("/api/org/encounters/")) return null;

  const { db, json, fail, bodyJson, validText, randomHex, audit } = helpers;
  if (!env.PATIENT_DATA_ENCRYPTION_KEY) {
    return fail("رمزگذاری اطلاعات مریضان هنوز در Secrets سرور تنظیم نشده است؛ ذخیره یا نمایش اطلاعات مریض مسدود است.", 503);
  }

  const code = await departmentCode(db, session);
  if (session.role === "department_manager" && !CLINICAL_DEPARTMENTS.has(code)) {
    return fail("این بخش اجازه دسترسی به پرونده‌های مریضان را ندارد.", 403);
  }

  const revokeMatch = path.match(/^\/api\/org\/patients\/([a-f0-9]{32})\/grants\/([a-f0-9]{32})$/i);
  if (revokeMatch && method === "DELETE") {
    if (session.role !== "owner") return fail("فقط مالک سازمان می‌تواند دسترسی استثنایی را لغو کند.", 403);
    const [, patientId, grantId] = revokeMatch;
    const result = await db.prepare(
      "UPDATE patient_access_grants SET revoked_at=? WHERE id=? AND patient_id=? AND organization_id=? AND revoked_at IS NULL"
    ).bind(now(), grantId, patientId, session.organization_id).run();
    if (!result.meta?.changes) return fail("دسترسی فعال پیدا نشد.", 404);
    await audit(db, session.organization_id, session.user_id, "patient_access_revoked", "patient", patientId, null, { grantId });
    await appendTimeline(db, session, env, randomHex, patientId, null, "access_revoked", null, { grantId });
    return json({ ok: true });
  }

  const grantMatch = path.match(/^\/api\/org\/patients\/([a-f0-9]{32})\/grants$/i);
  if (grantMatch && method === "POST") {
    if (session.role !== "owner") return fail("فقط مالک سازمان می‌تواند دسترسی استثنایی صادر کند.", 403);
    const patientId = grantMatch[1];
    const patient = await db.prepare("SELECT id FROM patients WHERE id=? AND organization_id=?")
      .bind(patientId, session.organization_id).first();
    if (!patient) return fail("پرونده مریض پیدا نشد.", 404);
    const body = await bodyJson(request);
    if (!validId(body.userId) || !validText(body.reason, 8, 500)) {
      return fail("شناسه کاربر و دلیل روشن دسترسی لازم است.");
    }
    const minutes = Number(body.durationMinutes ?? 60);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      return fail("مدت دسترسی باید بین ۱ تا ۱۴۴۰ دقیقه باشد.");
    }
    const target = await db.prepare("SELECT id,active FROM users WHERE id=? AND organization_id=?")
      .bind(body.userId, session.organization_id).first();
    if (!target || !target.active) return fail("حساب کاربری فعال در این سازمان پیدا نشد.", 404);
    const grantId = randomHex(16), createdAt = now(), expiresAt = createdAt + minutes * 60000;
    await db.prepare(
      "INSERT INTO patient_access_grants (id,organization_id,patient_id,user_id,granted_by,reason,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?)"
    ).bind(grantId, session.organization_id, patientId, body.userId, session.user_id, body.reason.trim(), expiresAt, createdAt).run();
    await audit(db, session.organization_id, session.user_id, "patient_access_granted", "patient", patientId, null,
      { targetUserId: body.userId, durationMinutes: minutes, reason: body.reason.trim() });
    await appendTimeline(db, session, env, randomHex, patientId, null, "access_granted", null,
      { targetUserId: body.userId, durationMinutes: minutes, reason: body.reason.trim() });
    return json({ ok: true, grantId, expiresAt }, 201);
  }

  const patientMatch = path.match(/^\/api\/org\/patients(?:\/([a-f0-9]{32}))?$/i);
  if (patientMatch && method === "POST" && !patientMatch[1]) {
    if (session.role !== "department_manager" || code !== "reception") {
      return fail("ثبت پرونده جدید فقط از بخش پذیرش مجاز است.", 403);
    }
    const body = await bodyJson(request);
    const identity = {
      fullName: clean(body.fullName),
      nationalId: clean(body.nationalId),
      birthDate: clean(body.birthDate),
      sex: clean(body.sex),
      phone: clean(body.phone),
      guardianName: clean(body.guardianName)
    };
    if (!validText(identity.fullName, 2, 160)) return fail("نام کامل مریض را وارد کنید.");
    if (identity.nationalId.length > 80 || identity.birthDate.length > 20 || identity.sex.length > 30 ||
        identity.phone.length > 40 || identity.guardianName.length > 160) {
      return fail("یکی از مشخصات واردشده بیش از حد طولانی است.");
    }
    const id = randomHex(16), createdAt = now();
    const encrypted = await encryptPatientPayload(identity, env, encryptionContext(session, id, "patient_identity"));
    const patientNumber = "P-" + new Date(createdAt).toISOString().slice(0, 10).replaceAll("-", "") + "-" + randomHex(3).toUpperCase();
    await db.prepare(
      "INSERT INTO patients (id,organization_id,patient_number,identity_ciphertext,encryption_key_version,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'active',?,?,?)"
    ).bind(id, session.organization_id, patientNumber, encrypted, Number(env.PATIENT_DATA_KEY_VERSION || 1), session.user_id, createdAt, createdAt).run();
    await audit(db, session.organization_id, session.user_id, "patient_registered", "patient", id, session.department_id, { patientNumber });
    await appendTimeline(db, session, env, randomHex, id, null, "patient_registered", session.department_id);
    return json({ ok: true, id, patientNumber }, 201);
  }

  if (patientMatch && method === "GET" && !patientMatch[1]) {
    if (session.role !== "department_manager") return fail("برای دیدن فهرست مریضان باید حساب مدیر بخش داشته باشید.", 403);
    const rows = await db.prepare(
      "SELECT p.id,p.patient_number,p.identity_ciphertext,p.created_at FROM patients p WHERE p.organization_id=? AND (EXISTS (SELECT 1 FROM patient_encounters e WHERE e.organization_id=p.organization_id AND e.patient_id=p.id AND e.assigned_department_id=?) OR EXISTS (SELECT 1 FROM patient_access_grants g WHERE g.organization_id=p.organization_id AND g.patient_id=p.id AND g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?) OR p.created_by=?) ORDER BY p.created_at DESC LIMIT 50"
    ).bind(session.organization_id, session.department_id, session.user_id, now(), session.user_id).all();
    const patients = [];
    for (const row of rows.results || []) {
      const identity = await readIdentity(row, env, session);
      patients.push({ id: row.id, patientNumber: row.patient_number, createdAt: row.created_at, ...identity });
    }
    await audit(db, session.organization_id, session.user_id, "patient_list_read", "patient", null, session.department_id, { count: patients.length });
    return json({ patients });
  }

  if (patientMatch && method === "GET" && patientMatch[1]) {
    const patientId = patientMatch[1];
    if (!await canAccessPatient(db, session, patientId)) return fail("دسترسی به این پرونده مجاز نیست.", 403);
    const patient = await db.prepare(
      "SELECT id,patient_number,identity_ciphertext,created_at FROM patients WHERE id=? AND organization_id=?"
    ).bind(patientId, session.organization_id).first();
    if (!patient) return fail("پرونده مریض پیدا نشد.", 404);
    const granted = await hasGrant(db, session, patientId);
    const encounterRows = await db.prepare(
      "SELECT id,encounter_number,encounter_type,status,chief_complaint_ciphertext,encryption_key_version,opened_at,closed_at,assigned_department_id FROM patient_encounters WHERE organization_id=? AND patient_id=? AND (?=1 OR assigned_department_id=?) ORDER BY opened_at DESC LIMIT 100"
    ).bind(session.organization_id, patientId, granted ? 1 : 0, session.department_id || "").all();
    const encounters = [];
    for (const row of encounterRows.results || []) {
      let chiefComplaint = null;
      if (row.chief_complaint_ciphertext) {
        chiefComplaint = await decryptPatientPayload(
          row.chief_complaint_ciphertext, env,
          encryptionContext(session, row.id, "encounter_chief_complaint")
        );
      }
      encounters.push({
        id: row.id, encounterNumber: row.encounter_number, type: row.encounter_type,
        status: row.status, chiefComplaint, openedAt: row.opened_at, closedAt: row.closed_at
      });
    }
    const identity = await readIdentity(patient, env, session);
    await audit(db, session.organization_id, session.user_id, "patient_record_read", "patient", patientId, session.department_id);
    return json({ patient: { id: patient.id, patientNumber: patient.patient_number, createdAt: patient.created_at, ...identity }, encounters });
  }

  const encounterMatch = path.match(/^\/api\/org\/patients\/([a-f0-9]{32})\/encounters$/i);
  if (encounterMatch && method === "POST") {
    const patientId = encounterMatch[1];
    if (session.role !== "department_manager" || !["doctors", "reception"].includes(code)) {
      return fail("ایجاد مراجعه فقط از بخش داکتران یا پذیرش مجاز است.", 403);
    }
    const patient = await db.prepare("SELECT id FROM patients WHERE id=? AND organization_id=?")
      .bind(patientId, session.organization_id).first();
    if (!patient) return fail("پرونده مریض پیدا نشد.", 404);
    if (code === "doctors" && !await canAccessPatient(db, session, patientId)) return fail("دسترسی به این پرونده مجاز نیست.", 403);
    const body = await bodyJson(request);
    const type = ["outpatient", "emergency", "inpatient", "follow_up"].includes(body.type) ? body.type : "outpatient";
    let targetDepartmentId = session.department_id;
    if (code === "reception") {
      const targetCode = body.targetDepartmentCode || "doctors";
      if (!["doctors", "reception"].includes(targetCode)) return fail("بخش مقصد معتبر نیست.");
      const target = await db.prepare("SELECT id FROM departments WHERE organization_id=? AND code=? AND active=1")
        .bind(session.organization_id, targetCode).first();
      if (!target) return fail("بخش مقصد پیدا نشد.", 404);
      targetDepartmentId = target.id;
    }
    const complaint = clean(body.chiefComplaint);
    if (complaint.length > 2000) return fail("شرح مراجعه بیش از حد طولانی است.");
    const id = randomHex(16), createdAt = now();
    const encounterNumber = "E-" + new Date(createdAt).toISOString().slice(0, 10).replaceAll("-", "") + "-" + randomHex(3).toUpperCase();
    const encryptedComplaint = complaint
      ? await encryptPatientPayload({ text: complaint }, env, encryptionContext(session, id, "encounter_chief_complaint"))
      : null;
    await db.prepare(
      "INSERT INTO patient_encounters (id,organization_id,patient_id,encounter_number,encounter_type,status,chief_complaint_ciphertext,encryption_key_version,opened_at,created_by,assigned_department_id,attending_user_id) VALUES (?,?,?,?,?,'open',?,?,?,?,?,?)"
    ).bind(id, session.organization_id, patientId, encounterNumber, type, encryptedComplaint, Number(env.PATIENT_DATA_KEY_VERSION || 1), createdAt, session.user_id, targetDepartmentId, targetDepartmentId === session.department_id && code === "doctors" ? session.user_id : null).run();
    await audit(db, session.organization_id, session.user_id, "patient_encounter_created", "encounter", id, targetDepartmentId, { patientId, type });
    await appendTimeline(db, session, env, randomHex, patientId, id, "encounter_created", targetDepartmentId, { type });
    return json({ ok: true, id, encounterNumber }, 201);
  }

  const recordsMatch = path.match(/^\/api\/org\/encounters\/([a-f0-9]{32})\/records$/i);
  if (recordsMatch && (method === "GET" || method === "POST")) {
    if (!["department_manager", "owner", "general_manager"].includes(session.role)) return fail("دسترسی به یادداشت‌های بالینی مجاز نیست.", 403);
    const encounterId = recordsMatch[1];
    const encounter = await db.prepare(
      "SELECT id,patient_id,assigned_department_id FROM patient_encounters WHERE id=? AND organization_id=?"
    ).bind(encounterId, session.organization_id).first();
    if (!encounter) return fail("مراجعه پیدا نشد.", 404);
    const granted = await hasGrant(db, session, encounter.patient_id);
    if (!granted && (session.role !== "department_manager" || encounter.assigned_department_id !== session.department_id)) {
      return fail("این مراجعه به بخش شما اختصاص ندارد.", 403);
    }
    if (method === "GET") {
      const rows = await db.prepare(
        "SELECT id,record_type,payload_ciphertext,status,signed_at,created_at,department_id FROM clinical_records WHERE organization_id=? AND encounter_id=? AND (?=1 OR department_id=?) ORDER BY created_at"
      ).bind(session.organization_id, encounterId, granted ? 1 : 0, session.department_id).all();
      const records = [];
      for (const row of rows.results || []) {
        records.push({
          id: row.id, type: row.record_type, status: row.status, signedAt: row.signed_at,
          createdAt: row.created_at, departmentId: row.department_id,
          payload: await readClinicalRecord(row, env, session)
        });
      }
      await audit(db, session.organization_id, session.user_id, "clinical_records_read", "encounter", encounterId, session.department_id, { count: records.length });
      return json({ records });
    }
    if (!RECORD_TYPES_BY_DEPARTMENT[code]) return fail("این بخش اجازه ثبت یادداشت بالینی ندارد.", 403);
    const body = await bodyJson(request);
    if (!RECORD_TYPES_BY_DEPARTMENT[code].has(body.type)) return fail("نوع یادداشت با صلاحیت بخش شما مطابقت ندارد.", 403);
    if (!body.payload || typeof body.payload !== "object" || Array.isArray(body.payload)) return fail("محتوای یادداشت معتبر نیست.");
    const recordId = randomHex(16), createdAt = now();
    const encrypted = await encryptPatientPayload(body.payload, env, encryptionContext(session, recordId, "clinical_record:" + body.type));
    await db.prepare(
      "INSERT INTO clinical_records (id,organization_id,encounter_id,department_id,record_type,payload_ciphertext,encryption_key_version,author_user_id,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?, 'draft',?,?)"
    ).bind(recordId, session.organization_id, encounterId, session.department_id, body.type, encrypted, Number(env.PATIENT_DATA_KEY_VERSION || 1), session.user_id, createdAt, createdAt).run();
    await audit(db, session.organization_id, session.user_id, "clinical_record_created", "clinical_record", recordId, session.department_id, { encounterId, type: body.type });
    await appendTimeline(db, session, env, randomHex, encounter.patient_id, encounterId, "clinical_record_created", session.department_id, { recordType: body.type });
    return json({ ok: true, id: recordId }, 201);
  }

  return null;
}
