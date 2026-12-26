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
  if (session.role === "owner") return true;
  // General managers have organization-wide operational oversight, never clinical access,
  // even if an exceptional patient grant exists for their user account.
  if (session.role === "general_manager") return false;
  const grant = await hasGrant(db, session, patientId);
  if (grant) return true;
  // Creator-based access is limited to the active reception department.
  // Reassigning a user to another department must not preserve access to old patients.
  if (session.role === "department_manager") {
    const reception = await db.prepare("SELECT id FROM departments WHERE id=? AND organization_id=? AND code='reception' AND active=1")
      .bind(session.department_id, session.organization_id).first();
    if (reception) {
      const created = await db.prepare("SELECT id FROM patients WHERE organization_id=? AND id=? AND created_by=? LIMIT 1")
        .bind(session.organization_id, patientId, session.user_id).first();
      if (created) return true;
    }
  }
  if (session.role !== "department_manager") return false;
  const row = await db.prepare(
    "SELECT id FROM patient_encounters WHERE organization_id=? AND patient_id=? AND assigned_department_id=? LIMIT 1"
  ).bind(session.organization_id, patientId, session.department_id).first();
  if (row) return true;
  const task = await db.prepare(
    "SELECT wt.id FROM workflow_tasks wt JOIN patient_encounters e ON e.id=wt.encounter_id AND e.organization_id=wt.organization_id WHERE wt.organization_id=? AND e.patient_id=? AND wt.target_department_id=? AND wt.status NOT IN ('cancelled','rejected') LIMIT 1"
  ).bind(session.organization_id, patientId, session.department_id).first();
  return !!task;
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

async function timelineStatement(db, session, env, randomHex, patientId, encounterId, eventType, departmentId, payload, guardSql, guardBindings) {
  const eventId = randomHex(16), createdAt = now();
  const encryptedPayload = payload
    ? await encryptPatientPayload(payload, env, encryptionContext(session, eventId, "timeline:" + eventType))
    : null;
  return db.prepare(
    "INSERT INTO patient_timeline_events (id,organization_id,patient_id,encounter_id,event_type,department_id,actor_user_id,encrypted_payload,encryption_key_version,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (" + guardSql + ")"
  ).bind(eventId, session.organization_id, patientId, encounterId, eventType, departmentId, session.user_id,
    encryptedPayload, encryptedPayload ? Number(env.PATIENT_DATA_KEY_VERSION || 1) : null, createdAt, ...guardBindings);
}

function normalizePatientSearch(value){return String(value||'').replace(/[۰-۹]/g,d=>'0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).replace(/[٠-٩]/g,d=>'0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]).normalize('NFKC').toLowerCase().replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');}
async function patientSearchHash(env,type,value){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(env.PATIENT_DATA_ENCRYPTION_KEY||'')));const k=await crypto.subtle.importKey('raw',d,{name:'HMAC',hash:'SHA-256'},false,['sign']);const s=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(type+':'+value));return Array.from(new Uint8Array(s),b=>b.toString(16).padStart(2,'0')).join('');}
async function patientSearchStatements(db,env,session,id,identity,patientNumber){const values=new Map(),name=normalizePatientSearch(identity.fullName);for(const part of new Set([name,...name.split(' ')].filter(Boolean)))for(let n=2;n<=Math.min(part.length,56);n++)values.set('name:'+part.slice(0,n),['name',part.slice(0,n)]);const phone=String(identity.phone||'').replace(/[۰-۹]/g,d=>'0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).replace(/[٠-٩]/g,d=>'0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]).replace(/\D/g,'');for(let n=2;n<=Math.min(phone.length,16);n++)values.set('phone:'+phone.slice(0,n),['phone',phone.slice(0,n)]);const number=String(patientNumber||'').toUpperCase().replace(/[^A-Z0-9-]/g,'');for(let n=2;n<=Math.min(number.length,18);n++)values.set('patient_number:'+number.slice(0,n),['patient_number',number.slice(0,n)]);const out=[];for(const [type,value] of values.values()){const hash=await patientSearchHash(env,type,value);out.push(db.prepare('INSERT OR IGNORE INTO patient_search_index (organization_id,patient_id,index_type,token_hash,created_at) VALUES (?,?,?,?,?)').bind(session.organization_id,id,type,hash,now()));}return out;}
export async function handlePatientApi(request, env, session, helpers) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (!path.startsWith("/api/org/patients") && !path.startsWith("/api/org/reception/") && !path.startsWith("/api/org/encounters/") && !path.startsWith("/api/org/tasks") && !path.startsWith("/api/org/security/")) return null;

  const { db, json, fail, bodyJson, validText, randomHex, audit } = helpers;
  if (path === "/api/org/security/health" && method === "GET") {
    if (!["owner", "general_manager"].includes(session.role)) return fail("اجازه مشاهده وضعیت امنیت را ندارید.", 403);
    const configured = !!env.PATIENT_DATA_ENCRYPTION_KEY;
    const version = configured ? Number(env.PATIENT_DATA_KEY_VERSION || 1) : null;
    return json({ encryptionConfigured: configured, keyVersion: version, patientApiEnabled: configured && !!env.ORG_DB });
  }
  if (!env.PATIENT_DATA_ENCRYPTION_KEY) {
    return fail("رمزگذاری اطلاعات مریضان هنوز در Secrets سرور تنظیم نشده است؛ ذخیره یا نمایش اطلاعات مریض مسدود است.", 503);
  }

  const code = await departmentCode(db, session);
  const taskOnlyRoute = path.startsWith("/api/org/tasks");
  if (session.role === "department_manager" && !CLINICAL_DEPARTMENTS.has(code) && !(code === "finance" && taskOnlyRoute)) {
    return fail("این بخش اجازه دسترسی به پرونده‌های مریضان را ندارد.", 403);
  }

  const revokeMatch = path.match(/^\/api\/org\/patients\/([a-f0-9]{32})\/grants\/([a-f0-9]{32})$/i);
  if (revokeMatch && method === "DELETE") {
    if (session.role !== "owner") return fail("فقط مالک سازمان می‌تواند دسترسی استثنایی را لغو کند.", 403);
    const [, patientId, grantId] = revokeMatch;
    const revokedAt = now();
    const timeline = await timelineStatement(db, session, env, randomHex, patientId, null, "access_revoked", null, { grantId },
      "SELECT 1 FROM patient_access_grants WHERE id=? AND patient_id=? AND organization_id=? AND revoked_at=?", [grantId, patientId, session.organization_id, revokedAt]);
    const result = await db.batch([
      db.prepare("UPDATE patient_access_grants SET revoked_at=? WHERE id=? AND patient_id=? AND organization_id=? AND revoked_at IS NULL")
        .bind(revokedAt, grantId, patientId, session.organization_id),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,details_json,created_at) SELECT ?,?,?,'patient',?,?,? WHERE EXISTS (SELECT 1 FROM patient_access_grants WHERE id=? AND patient_id=? AND organization_id=? AND revoked_at=?)")
        .bind(session.organization_id, session.user_id, "patient_access_revoked", patientId, JSON.stringify({ grantId }), revokedAt, grantId, patientId, session.organization_id, revokedAt),
      timeline
    ]);
    if (!result[0]?.meta?.changes) return fail("دسترسی فعال پیدا نشد.", 404);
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
    const allowedReasons = new Set(["emergency", "continuity_of_care", "patient_safety", "other"]);
    if (!validId(body.userId) || !allowedReasons.has(body.reason)) {
      return fail("شناسه کاربر و یکی از دلیل‌های مجاز دسترسی را انتخاب کنید.");
    }
    const minutes = Number(body.durationMinutes ?? 60);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      return fail("مدت دسترسی باید بین ۱ تا ۱۴۴۰ دقیقه باشد.");
    }
    const target = await db.prepare("SELECT u.id FROM users u JOIN departments d ON d.id=u.department_id AND d.organization_id=u.organization_id WHERE u.id=? AND u.organization_id=? AND u.active=1 AND u.role='department_manager' AND d.active=1 AND d.code IN ('doctors','nursing','laboratory','radiology','pharmacy','reception')")
      .bind(body.userId, session.organization_id).first();
    if (!target) return fail("دسترسی استثنایی فقط برای مدیر فعال یکی از بخش‌های بالینی مجاز است.", 404);
    const grantId = randomHex(16), createdAt = now(), expiresAt = createdAt + minutes * 60000;
    const timeline = await timelineStatement(db, session, env, randomHex, patientId, null, "access_granted", null,
      { targetUserId: body.userId, durationMinutes: minutes, reasonCode: body.reason },
      "SELECT 1 FROM patient_access_grants WHERE id=? AND organization_id=?", [grantId, session.organization_id]);
    await db.batch([
      db.prepare("INSERT INTO patient_access_grants (id,organization_id,patient_id,user_id,granted_by,reason,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(grantId, session.organization_id, patientId, body.userId, session.user_id, body.reason, expiresAt, createdAt),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,details_json,created_at) SELECT ?,?,?,'patient',?,?,? WHERE EXISTS (SELECT 1 FROM patient_access_grants WHERE id=? AND organization_id=?)")
        .bind(session.organization_id, session.user_id, "patient_access_granted", patientId, JSON.stringify({ targetUserId: body.userId, durationMinutes: minutes, reasonCode: body.reason }), createdAt, grantId, session.organization_id),
      timeline
    ]);
    return json({ ok: true, grantId, expiresAt }, 201);
  }

  if (path === "/api/org/reception/intakes" && method === "POST") {
    if (session.role !== "department_manager" || code !== "reception") return fail("ثبت مراجعه فقط از بخش پذیرش مجاز است.", 403);
    const body = await bodyJson(request);
    const identity = { fullName: clean(body.fullName), nationalId: clean(body.nationalId), birthDate: clean(body.birthDate), sex: clean(body.sex), phone: clean(body.phone), guardianName: clean(body.guardianName) };
    if (!validText(identity.fullName, 2, 160)) return fail("نام کامل مریض را وارد کنید.");
    const complaint = clean(body.chiefComplaint);
    if (!validText(complaint, 3, 2000)) return fail("علت مراجعه برای ثبت مراجعه الزامی است.");
    const doctors = await db.prepare("SELECT id FROM departments WHERE organization_id=? AND code='doctors' AND active=1").bind(session.organization_id).first();
    if (!doctors) return fail("بخش داکتران فعال نیست؛ ارجاع انجام نشد.", 503);
    const intake = { text: complaint, onset: clean(body.onset).slice(0,240), symptoms: clean(body.symptoms).slice(0,1200), history: clean(body.history).slice(0,1200), allergies: clean(body.allergies).slice(0,600), medications: clean(body.medications).slice(0,600), urgency: ["routine","urgent","emergency"].includes(body.urgency) ? body.urgency : "routine", suggestedSpecialty: clean(body.suggestedSpecialty).slice(0,100), assignedDoctor: "", room: "", scheduleId: "" };
    if (body.doctorScheduleId) {
      await db.prepare("CREATE TABLE IF NOT EXISTS doctor_schedules (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,doctor_name TEXT NOT NULL,specialty TEXT,weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),start_time TEXT NOT NULL,end_time TEXT NOT NULL,location TEXT,active INTEGER NOT NULL DEFAULT 1,created_by TEXT,created_at INTEGER NOT NULL)").run();
      const clockParts = new Intl.DateTimeFormat("en-US",{timeZone:env.ORG_TIME_ZONE||"Asia/Kabul",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(now()));
      const clock = Object.fromEntries(clockParts.map(part=>[part.type,part.value]));
      const weekday = ({Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6})[clock.weekday];
      const localTime = clock.hour + ":" + clock.minute;
      const schedule = await db.prepare("SELECT id,doctor_name,specialty,location FROM doctor_schedules WHERE id=? AND organization_id=? AND active=1 AND weekday=? AND start_time<=? AND end_time>?").bind(String(body.doctorScheduleId),session.organization_id,weekday,localTime,localTime).first();
      if (!schedule) return fail("برنامه انتخاب‌شده اکنون فعال نیست؛ داکتر دیگری را انتخاب کنید یا به صف داکتران بفرستید.",409);
      if (intake.suggestedSpecialty && schedule.specialty !== intake.suggestedSpecialty) return fail("تخصص داکتر با تخصص پیشنهادی مطابقت ندارد.",409);
      intake.assignedDoctor = schedule.doctor_name; intake.room = schedule.location || ""; intake.scheduleId = schedule.id;
    }
    const patientId=randomHex(16), encounterId=randomHex(16), createdAt=now();
    const date=new Date(createdAt).toISOString().slice(0,10).replaceAll("-","");
    const patientNumber="P-"+date+"-"+randomHex(3).toUpperCase(), encounterNumber="E-"+date+"-"+randomHex(3).toUpperCase();
    const encryptedIdentity=await encryptPatientPayload(identity,env,encryptionContext(session,patientId,"patient_identity"));
    const searchIndexStatements=await patientSearchStatements(db,env,session,patientId,identity,patientNumber);
    const encryptedComplaint=await encryptPatientPayload(intake,env,encryptionContext(session,encounterId,"encounter_chief_complaint"));
    const timeline=await timelineStatement(db,session,env,randomHex,patientId,encounterId,"reception_intake_created",doctors.id,{urgency:intake.urgency,suggestedSpecialty:intake.suggestedSpecialty,assignedDoctor:intake.assignedDoctor||null},"SELECT 1 FROM patient_encounters WHERE id=? AND organization_id=?",[encounterId,session.organization_id]);
    await db.batch([
      db.prepare("INSERT INTO patients (id,organization_id,patient_number,identity_ciphertext,encryption_key_version,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'active',?,?,?)").bind(patientId,session.organization_id,patientNumber,encryptedIdentity,Number(env.PATIENT_DATA_KEY_VERSION||1),session.user_id,createdAt,createdAt),
      ...searchIndexStatements,
      db.prepare("INSERT INTO patient_encounters (id,organization_id,patient_id,encounter_number,encounter_type,status,chief_complaint_ciphertext,encryption_key_version,opened_at,created_by,assigned_department_id,attending_user_id) VALUES (?,?,?,?,?,'open',?,?,?,?,?,NULL)").bind(encounterId,session.organization_id,patientId,encounterNumber,intake.urgency==="emergency"?"emergency":"outpatient",encryptedComplaint,Number(env.PATIENT_DATA_KEY_VERSION||1),createdAt,session.user_id,doctors.id),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'encounter',?,?,?,? WHERE EXISTS (SELECT 1 FROM patient_encounters WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"reception_intake_created",encounterId,doctors.id,JSON.stringify({patientNumber,urgency:intake.urgency}),createdAt,encounterId,session.organization_id),
      timeline
    ]);
    return json({ok:true,id:patientId,patientNumber,encounterId,encounterNumber,assignedDoctor:intake.assignedDoctor,room:intake.room,queued:!intake.assignedDoctor},201);
  }

  if(path==="/api/org/patients/search/reindex" && method==="POST"){
    if(session.role!=="owner")return fail("بازسازی شاخص جست‌وجو فقط برای مالک سازمان مجاز است.",403);
    const after=clean(url.searchParams.get("after"));
    if(after&&!validId(after))return fail("نشانگر ادامه معتبر نیست.");
    const rows=await db.prepare("SELECT p.id,p.patient_number,p.identity_ciphertext FROM patients p WHERE p.organization_id=? AND p.id>? AND NOT EXISTS (SELECT 1 FROM patient_search_index si WHERE si.organization_id=p.organization_id AND si.patient_id=p.id AND si.index_type='patient_number') ORDER BY p.id ASC LIMIT 10")
      .bind(session.organization_id,after).all();
    let indexed=0;
    for(const row of rows.results||[]){
      const identity=await readIdentity(row,env,session);
      const statements=await patientSearchStatements(db,env,session,row.id,identity,row.patient_number);
      for(let offset=0;offset<statements.length;offset+=80)await db.batch(statements.slice(offset,offset+80));
      indexed++;
    }
    const last=(rows.results||[]).at(-1)?.id||after;
    await audit(db,session.organization_id,session.user_id,"patient_search_reindex_batch","patient",null,null,{indexed,complete:(rows.results||[]).length<10});
    return json({indexed,nextCursor:last,complete:(rows.results||[]).length<10});
  }
  if(path==="/api/org/patients/search" && method==="GET"){
    if(!["department_manager","owner"].includes(session.role)||(session.role==="department_manager"&&!CLINICAL_DEPARTMENTS.has(code)))return fail("اجازه جست‌وجوی پرونده‌ها را ندارید.",403);
    const raw=clean(url.searchParams.get("q")).slice(0,80),normalized=normalizePatientSearch(raw);if(normalized.length<2)return json({patients:[]});
    const asciiRaw=raw.replace(/[۰-۹]/g,d=>"0123456789"["۰۱۲۳۴۵۶۷۸۹".indexOf(d)]).replace(/[٠-٩]/g,d=>"0123456789"["٠١٢٣٤٥٦٧٨٩".indexOf(d)]);const digits=asciiRaw.replace(/\D/g,"");let type,tokens;if(/^P[-\s]/i.test(asciiRaw)){type="patient_number";tokens=[asciiRaw.toUpperCase().replace(/[^A-Z0-9-]/g,"")];}else if(/^[0-9+()\-\s]+$/.test(asciiRaw)&&digits.length>=2){type="phone";tokens=[digits];}else{type="name";tokens=[...new Set(normalized.split(" ").filter(x=>x.length>=2))].slice(0,4);}
    const hashes=await Promise.all(tokens.map(x=>patientSearchHash(env,type,x))),marks=hashes.map(()=>"?").join(",");
    const sql="SELECT p.id,p.patient_number,p.identity_ciphertext,p.created_at FROM patient_search_index si JOIN patients p ON p.id=si.patient_id AND p.organization_id=si.organization_id WHERE si.organization_id=? AND si.index_type=? AND si.token_hash IN ("+marks+") AND (?=1 OR EXISTS (SELECT 1 FROM patient_encounters e WHERE e.organization_id=p.organization_id AND e.patient_id=p.id AND e.assigned_department_id=?) OR EXISTS (SELECT 1 FROM patient_access_grants g WHERE g.organization_id=p.organization_id AND g.patient_id=p.id AND g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?) OR (?=? AND p.created_by=?) OR EXISTS (SELECT 1 FROM workflow_tasks wt JOIN patient_encounters e ON e.id=wt.encounter_id AND e.organization_id=wt.organization_id WHERE e.patient_id=p.id AND wt.organization_id=p.organization_id AND wt.target_department_id=? AND wt.status NOT IN (?,?))) GROUP BY p.id HAVING COUNT(DISTINCT si.token_hash)=? ORDER BY p.created_at DESC LIMIT 20";
    const rows=await db.prepare(sql).bind(session.organization_id,type,...hashes,session.role==="owner"?1:0,session.department_id,session.user_id,now(),code,"reception",session.user_id,session.department_id,"cancelled","rejected",hashes.length).all();
    const patients=[];for(const row of rows.results||[]){const identity=await readIdentity(row,env,session);patients.push({id:row.id,patientNumber:row.patient_number,fullName:identity.fullName,phone:identity.phone||""});}await audit(db,session.organization_id,session.user_id,"patient_search","patient",null,session.department_id,{resultCount:patients.length});return json({patients});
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
    const searchIndexStatements=await patientSearchStatements(db,env,session,id,identity,patientNumber);
    const timeline = await timelineStatement(db, session, env, randomHex, id, null, "patient_registered", session.department_id, null,
      "SELECT 1 FROM patients WHERE id=? AND organization_id=?", [id, session.organization_id]);
    await db.batch([
      db.prepare("INSERT INTO patients (id,organization_id,patient_number,identity_ciphertext,encryption_key_version,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'active',?,?,?)")
        .bind(id, session.organization_id, patientNumber, encrypted, Number(env.PATIENT_DATA_KEY_VERSION || 1), session.user_id, createdAt, createdAt),
      ...searchIndexStatements,
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'patient',?,?,?,? WHERE EXISTS (SELECT 1 FROM patients WHERE id=? AND organization_id=?)")
        .bind(session.organization_id, session.user_id, "patient_registered", id, session.department_id, JSON.stringify({ patientNumber }), createdAt, id, session.organization_id),
      timeline
    ]);
    return json({ ok: true, id, patientNumber }, 201);
  }

  if (patientMatch && method === "GET" && !patientMatch[1]) {
    if (!["department_manager", "owner"].includes(session.role)) return fail("برای دیدن فهرست مریضان اجازه کافی ندارید.", 403);
    const rows = await db.prepare(
      "SELECT p.id,p.patient_number,p.identity_ciphertext,p.created_at,p.created_by FROM patients p WHERE p.organization_id=? AND (?=1 OR EXISTS (SELECT 1 FROM patient_encounters e WHERE e.organization_id=p.organization_id AND e.patient_id=p.id AND e.assigned_department_id=?) OR EXISTS (SELECT 1 FROM patient_access_grants g WHERE g.organization_id=p.organization_id AND g.patient_id=p.id AND g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?) OR (?='reception' AND p.created_by=?) OR EXISTS (SELECT 1 FROM workflow_tasks wt JOIN patient_encounters e ON e.id=wt.encounter_id AND e.organization_id=wt.organization_id WHERE e.patient_id=p.id AND wt.organization_id=p.organization_id AND wt.target_department_id=? AND wt.status NOT IN ('cancelled','rejected'))) ORDER BY p.created_at DESC LIMIT 50"
    ).bind(session.organization_id, session.role === "owner" ? 1 : 0, session.department_id, session.user_id, now(), code, code === "reception" ? session.user_id : null, session.department_id).all();
    const patients = [];
    for (const row of rows.results || []) {
      const direct = session.role === "owner" || (code === "reception" && row.created_by === session.user_id) || !!(await db.prepare(
        "SELECT id FROM patient_encounters WHERE organization_id=? AND patient_id=? AND assigned_department_id=? LIMIT 1"
      ).bind(session.organization_id, row.id, session.department_id).first());
      const identity = await readIdentity(row, env, session);
      const visibleIdentity = direct ? identity : { fullName: identity.fullName };
      patients.push({ id: row.id, patientNumber: row.patient_number, createdAt: row.created_at, ...visibleIdentity });
    }
    await audit(db, session.organization_id, session.user_id, "patient_list_read", "patient", null, session.department_id, { count: patients.length });
    return json({ patients });
  }

  if (patientMatch && method === "GET" && patientMatch[1]) {
    const patientId = patientMatch[1];
    if (!await canAccessPatient(db, session, patientId)) return fail("دسترسی به این پرونده مجاز نیست.", 403);
    const patient = await db.prepare(
      "SELECT id,patient_number,identity_ciphertext,created_at,created_by FROM patients WHERE id=? AND organization_id=?"
    ).bind(patientId, session.organization_id).first();
    if (!patient) return fail("پرونده مریض پیدا نشد.", 404);
    const granted = await hasGrant(db, session, patientId);
    const encounterRows = await db.prepare(
      "SELECT id,encounter_number,encounter_type,status,chief_complaint_ciphertext,encryption_key_version,opened_at,closed_at,assigned_department_id FROM patient_encounters WHERE organization_id=? AND patient_id=? AND (?=1 OR assigned_department_id=? OR (?='reception' AND EXISTS (SELECT 1 FROM patients px WHERE px.id=patient_encounters.patient_id AND px.organization_id=patient_encounters.organization_id AND px.created_by=?)) OR EXISTS (SELECT 1 FROM workflow_tasks wt WHERE wt.organization_id=patient_encounters.organization_id AND wt.encounter_id=patient_encounters.id AND wt.target_department_id=? AND wt.status NOT IN ('cancelled','rejected'))) ORDER BY opened_at DESC LIMIT 100"
    ).bind(session.organization_id, patientId, granted || session.role === "owner" ? 1 : 0, session.department_id || "", code, session.user_id, session.department_id || "").all();
    const encounters = [];
    for (const row of encounterRows.results || []) {
      let chiefComplaint = null;
      if (row.chief_complaint_ciphertext && (granted || session.role === "owner" || row.assigned_department_id === session.department_id || (code === "reception" && patient.created_by === session.user_id))) {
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
    const directAccess = session.role === "owner" || (code === "reception" && patient.created_by === session.user_id) || (encounterRows.results || []).some(row => row.assigned_department_id === session.department_id);
    const visibleIdentity = directAccess ? identity : { fullName: identity.fullName };
    await audit(db, session.organization_id, session.user_id, "patient_record_read", "patient", patientId, session.department_id);
    return json({ patient: { id: patient.id, patientNumber: patient.patient_number, createdAt: patient.created_at, ...visibleIdentity }, encounters });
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
    if (!await canAccessPatient(db, session, patientId)) return fail("دسترسی به این پرونده مجاز نیست.", 403);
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
    if (!validText(complaint, 3, 2000)) return fail("علت مراجعه برای ثبت هر مراجعه الزامی است.");
    const id = randomHex(16), createdAt = now();
    const encounterNumber = "E-" + new Date(createdAt).toISOString().slice(0, 10).replaceAll("-", "") + "-" + randomHex(3).toUpperCase();
    const encryptedComplaint = complaint
      ? await encryptPatientPayload({ text: complaint }, env, encryptionContext(session, id, "encounter_chief_complaint"))
      : null;
    const timeline = await timelineStatement(db, session, env, randomHex, patientId, id, "encounter_created", targetDepartmentId, { type },
      "SELECT 1 FROM patient_encounters WHERE id=? AND organization_id=?", [id, session.organization_id]);
    await db.batch([
      db.prepare("INSERT INTO patient_encounters (id,organization_id,patient_id,encounter_number,encounter_type,status,chief_complaint_ciphertext,encryption_key_version,opened_at,created_by,assigned_department_id,attending_user_id) VALUES (?,?,?,?,?,'open',?,?,?,?,?,?)")
        .bind(id, session.organization_id, patientId, encounterNumber, type, encryptedComplaint, Number(env.PATIENT_DATA_KEY_VERSION || 1), createdAt, session.user_id, targetDepartmentId, targetDepartmentId === session.department_id && code === "doctors" ? session.user_id : null),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'encounter',?,?,?,? WHERE EXISTS (SELECT 1 FROM patient_encounters WHERE id=? AND organization_id=?)")
        .bind(session.organization_id, session.user_id, "patient_encounter_created", id, targetDepartmentId, JSON.stringify({ patientId, type }), createdAt, id, session.organization_id),
      timeline
    ]);
    return json({ ok: true, id, encounterNumber }, 201);
  }

  const taskCreateMatch = path.match(/^\/api\/org\/encounters\/([a-f0-9]{32})\/tasks$/i);
  if (taskCreateMatch && method === "POST") {
    if (session.role !== "department_manager" || code !== "doctors") return fail("ارسال درخواست بین‌بخشی فقط از بخش داکتران مجاز است.", 403);
    const encounterId = taskCreateMatch[1];
    const encounter = await db.prepare("SELECT id,patient_id,assigned_department_id FROM patient_encounters WHERE id=? AND organization_id=?")
      .bind(encounterId, session.organization_id).first();
    if (!encounter || encounter.assigned_department_id !== session.department_id) return fail("مراجعه به بخش شما اختصاص ندارد.", 404);
    const body = await bodyJson(request);
    const routes = { laboratory: "laboratory", radiology: "radiology", pharmacy: "pharmacy", finance: "billing" };
    if (!routes[body.targetDepartmentCode] || !validText(body.description, 3, 2000)) return fail("بخش مقصد و شرح درخواست را درست وارد کنید.");
    const target = await db.prepare("SELECT id FROM departments WHERE organization_id=? AND code=? AND active=1")
      .bind(session.organization_id, body.targetDepartmentCode).first();
    if (!target) return fail("بخش مقصد پیدا نشد.", 404);
    const taskId = randomHex(16), createdAt = now(), taskType = routes[body.targetDepartmentCode];
    const priority = ["low", "normal", "high", "urgent"].includes(body.priority) ? body.priority : "normal";
    const encrypted = await encryptPatientPayload({ description: body.description.trim() }, env,
      encryptionContext(session, taskId, "workflow_task:" + taskType));
    const timeline = await timelineStatement(db, session, env, randomHex, encounter.patient_id, encounterId, "workflow_task_created",
      session.department_id, { taskId, taskType, targetDepartmentCode: body.targetDepartmentCode, priority },
      "SELECT 1 FROM workflow_tasks WHERE id=? AND organization_id=?", [taskId, session.organization_id]);
    await db.batch([
      db.prepare("INSERT INTO workflow_tasks (id,organization_id,encounter_id,task_type,source_department_id,target_department_id,requested_by,status,priority,encrypted_payload,encryption_key_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'pending',?,?,?,?,?)")
        .bind(taskId, session.organization_id, encounterId, taskType, session.department_id, target.id, session.user_id,
          priority, encrypted, Number(env.PATIENT_DATA_KEY_VERSION || 1), createdAt, createdAt),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'workflow_task',?,?,?,? WHERE EXISTS (SELECT 1 FROM workflow_tasks WHERE id=? AND organization_id=?)")
        .bind(session.organization_id, session.user_id, "workflow_task_created", taskId, target.id, JSON.stringify({ encounterId, taskType, priority }), createdAt, taskId, session.organization_id),
      timeline
    ]);
    return json({ ok: true, taskId }, 201);
  }

  if (path === "/api/org/tasks" && method === "GET") {
    if (session.role !== "department_manager") return fail("فقط مدیر بخش می‌تواند درخواست‌های بخش را ببیند.", 403);
    const rows = await db.prepare(
      "SELECT wt.id,wt.encounter_id,wt.task_type,wt.status,wt.priority,wt.encrypted_payload,wt.created_at,wt.updated_at,e.patient_id,e.encounter_number,p.patient_number,p.identity_ciphertext FROM workflow_tasks wt JOIN patient_encounters e ON e.id=wt.encounter_id AND e.organization_id=wt.organization_id JOIN patients p ON p.id=e.patient_id AND p.organization_id=e.organization_id WHERE wt.organization_id=? AND wt.target_department_id=? AND wt.status NOT IN ('cancelled','rejected') ORDER BY CASE wt.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,wt.created_at LIMIT 100"
    ).bind(session.organization_id, session.department_id).all();
    const tasks = [];
    for (const row of rows.results || []) {
      const payload = await decryptPatientPayload(row.encrypted_payload, env,
        encryptionContext(session, row.id, "workflow_task:" + row.task_type));
      let patientName = null;
      if (code !== "finance") {
        const identity = await readIdentity({ id: row.patient_id, identity_ciphertext: row.identity_ciphertext }, env, session);
        patientName = identity.fullName;
      }
      tasks.push({ id: row.id, encounterId: row.encounter_id, encounterNumber: row.encounter_number,
        patientNumber: row.patient_number, patientName, type: row.task_type,
        status: row.status, priority: row.priority, description: payload.description,
        createdAt: row.created_at, updatedAt: row.updated_at });
    }
    await audit(db, session.organization_id, session.user_id, "workflow_task_list_read", "workflow_task", null,
      session.department_id, { count: tasks.length });
    return json({ tasks });
  }

  const taskStatusMatch = path.match(/^\/api\/org\/tasks\/([a-f0-9]{32})\/status$/i);
  if (taskStatusMatch && method === "POST") {
    if (session.role !== "department_manager") return fail("فقط مدیر بخش می‌تواند وضعیت درخواست را تغییر دهد.", 403);
    const taskId = taskStatusMatch[1], body = await bodyJson(request);
    if (!["accepted", "in_progress", "completed", "rejected"].includes(body.status)) return fail("وضعیت درخواست معتبر نیست.");
    const task = await db.prepare(
      "SELECT id,assigned_to,status FROM workflow_tasks WHERE id=? AND organization_id=? AND target_department_id=?"
    ).bind(taskId, session.organization_id, session.department_id).first();
    if (!task || ["cancelled", "rejected", "completed"].includes(task.status)) return fail("درخواست فعال پیدا نشد.", 404);
    if (task.assigned_to && task.assigned_to !== session.user_id) return fail("این درخواست به مدیر دیگری سپرده شده است.", 403);
    const allowedTransitions = {
      pending: ["accepted", "rejected"],
      accepted: ["in_progress", "rejected"],
      in_progress: ["completed", "rejected"],
      awaiting_approval: ["completed", "rejected"]
    };
    if (!allowedTransitions[task.status]?.includes(body.status)) return fail("این تغییر وضعیت با مرحلهٔ فعلی درخواست سازگار نیست.", 409);
    const assignedTo = ["accepted", "in_progress", "completed"].includes(body.status)
      ? session.user_id : task.assigned_to;
    const updatedAt = now();
    const changed = await db.batch([
      db.prepare("UPDATE workflow_tasks SET status=?,assigned_to=?,updated_at=?,completed_at=? WHERE id=? AND organization_id=? AND target_department_id=? AND status=?")
        .bind(body.status, assignedTo, updatedAt, body.status === "completed" ? updatedAt : null,
          taskId, session.organization_id, session.department_id, task.status),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'workflow_task',?,?,?,? WHERE EXISTS (SELECT 1 FROM workflow_tasks WHERE id=? AND organization_id=? AND target_department_id=? AND updated_at=? AND status=?)")
        .bind(session.organization_id, session.user_id, "workflow_task_status_changed", taskId, session.department_id, JSON.stringify({ status: body.status }), updatedAt, taskId, session.organization_id, session.department_id, updatedAt, body.status)
    ]);
    if (!changed[0]?.meta?.changes) return fail("وضعیت درخواست تغییر نکرد؛ فهرست را تازه کنید.", 409);
    return json({ ok: true });
  }

  const recordsMatch = path.match(/^\/api\/org\/encounters\/([a-f0-9]{32})\/records$/i);
  if (recordsMatch && (method === "GET" || method === "POST")) {
    if (!["department_manager", "owner"].includes(session.role)) return fail("دسترسی به یادداشت‌های بالینی مجاز نیست.", 403);
    if (method === "POST" && session.role === "owner") return fail("دسترسی مالک به معلومات بالینی فقط خواندنی است.", 403);
    const encounterId = recordsMatch[1];
    const encounter = await db.prepare(
      "SELECT id,patient_id,assigned_department_id FROM patient_encounters WHERE id=? AND organization_id=?"
    ).bind(encounterId, session.organization_id).first();
    if (!encounter) return fail("مراجعه پیدا نشد.", 404);
    const granted = await hasGrant(db, session, encounter.patient_id);
    const taskAccess = session.role === "department_manager" && await db.prepare(
      "SELECT id FROM workflow_tasks WHERE organization_id=? AND encounter_id=? AND target_department_id=? AND status NOT IN ('cancelled','rejected') LIMIT 1"
    ).bind(session.organization_id, encounterId, session.department_id).first();
    if (!granted && session.role !== "owner" && (session.role !== "department_manager" || (encounter.assigned_department_id !== session.department_id && !taskAccess))) {
      return fail("این مراجعه به بخش شما اختصاص ندارد.", 403);
    }
    if (method === "GET") {
      const rows = await db.prepare(
        "SELECT id,record_type,payload_ciphertext,status,signed_at,created_at,department_id FROM clinical_records WHERE organization_id=? AND encounter_id=? AND (?=1 OR department_id=?) ORDER BY created_at"
      ).bind(session.organization_id, encounterId, granted || session.role === "owner" ? 1 : 0, session.department_id).all();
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
    const timeline = await timelineStatement(db, session, env, randomHex, encounter.patient_id, encounterId, "clinical_record_created", session.department_id, { recordType: body.type },
      "SELECT 1 FROM clinical_records WHERE id=? AND organization_id=?", [recordId, session.organization_id]);
    await db.batch([
      db.prepare("INSERT INTO clinical_records (id,organization_id,encounter_id,department_id,record_type,payload_ciphertext,encryption_key_version,author_user_id,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?, 'draft',?,?)")
        .bind(recordId, session.organization_id, encounterId, session.department_id, body.type, encrypted, Number(env.PATIENT_DATA_KEY_VERSION || 1), session.user_id, createdAt, createdAt),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'clinical_record',?,?,?,? WHERE EXISTS (SELECT 1 FROM clinical_records WHERE id=? AND organization_id=?)")
        .bind(session.organization_id, session.user_id, "clinical_record_created", recordId, session.department_id, JSON.stringify({ encounterId, type: body.type }), createdAt, recordId, session.organization_id),
      timeline
    ]);
    return json({ ok: true, id: recordId }, 201);
  }

  return null;
}
