import { handlePatientApi } from "./mahya-patient-api.js";
import { encryptPatientPayload, decryptPatientPayload } from "./mahya-crypto.js";

const COOKIE = "hy_org_session";
const SESSION_SECONDS = 8 * 60 * 60;
// Cloudflare Workers WebCrypto currently rejects PBKDF2 iteration counts above 100000.
const PBKDF2_ITERATIONS = 100000;
const DEPARTMENTS = [
  ["finance","مالی"],["information","معلومات"],["pharmacy","دواخانه"],
  ["logistics","لوجستیک و گدام"],["hr","منابع بشری"],["laboratory","لابراتوار"],
  ["radiology","رادیولوژی"],["reception","پذیرش"],["nursing","پرستاری"],
  ["wards","بخش‌های بستر"],["doctors","داکتران و نوبت‌دهی"],["equipment","تجهیزات"],
  ["general_services","خدمات عمومی"],["public_relations","روابط عمومی"]
];
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const fail = (message,status=400,headers={}) => json({error:message},status,headers);
const randomHex = (n=32) => { const b=new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b,x=>x.toString(16).padStart(2,"0")).join(""); };
const bytes = s => new TextEncoder().encode(s);
async function sha256(s){const h=await crypto.subtle.digest("SHA-256",bytes(s));return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,"0")).join("");}
async function passwordHash(password,saltHex,iterations=PBKDF2_ITERATIONS){
 const salt=new Uint8Array(saltHex.match(/.{2}/g).map(x=>parseInt(x,16)));
 const key=await crypto.subtle.importKey("raw",bytes(password),"PBKDF2",false,["deriveBits"]);
 const bits=await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt,iterations},key,256);
 return Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,"0")).join("");
}
function safeEqual(a,b){a=String(a||"");b=String(b||"");let d=a.length^b.length,n=Math.max(a.length,b.length);for(let i=0;i<n;i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;}
function cookieValue(req){const x=(req.headers.get("cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(COOKIE+"="));if(!x)return "";try{return decodeURIComponent(x.slice(COOKIE.length+1));}catch{return "";}}
function cookieHeader(value,maxAge=SESSION_SECONDS){return COOKIE+"="+encodeURIComponent(value)+"; Path=/api/org; HttpOnly; Secure; SameSite=Strict; Max-Age="+maxAge;}
function sameOrigin(req){const origin=req.headers.get("origin");if(!origin)return false;try{return new URL(origin).origin===new URL(req.url).origin;}catch{return false;}}
async function bodyJson(req){if(!req.headers.get("content-type")?.includes("application/json"))throw new Error("نوع درخواست معتبر نیست.");return await req.json();}
function validText(v,min,max){return typeof v==="string"&&v.trim().length>=min&&v.trim().length<=max;}
function validDateOnly(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;}
async function audit(db,org,actor,action,targetType=null,targetId=null,dept=null,details=null){
 await db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(org,actor,action,targetType,targetId,dept,details?JSON.stringify(details):null,Date.now()).run();
}
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_BLOCK_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
async function loginRateKeys(request, orgId, username) {
 const ip = request.headers.get("cf-connecting-ip") || "unknown";
 const normalized = String(username || "").trim().toLowerCase();
 return [
   "ip:" + await sha256(orgId + ":" + ip),
   "user:" + await sha256(orgId + ":" + normalized)
 ];
}
async function ensureLoginRateTable(db) {
 await db.prepare("CREATE TABLE IF NOT EXISTS login_rate_limits (key_hash TEXT PRIMARY KEY, window_started_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, blocked_until INTEGER NOT NULL DEFAULT 0)").run();
}
async function isLoginBlocked(db, keys, now) {
 const rows = await db.prepare("SELECT MAX(blocked_until) AS blocked_until FROM login_rate_limits WHERE key_hash IN (?,?)")
   .bind(keys[0], keys[1]).first();
 return Number(rows?.blocked_until || 0) > now;
}
async function recordLoginFailure(db, keys, now) {
 for (const key of keys) {
   await db.prepare("INSERT INTO login_rate_limits (key_hash,window_started_at,attempts,blocked_until) VALUES (?,?,1,0) ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN login_rate_limits.window_started_at<=? THEN 1 ELSE login_rate_limits.attempts+1 END, window_started_at=CASE WHEN login_rate_limits.window_started_at<=? THEN excluded.window_started_at ELSE login_rate_limits.window_started_at END, blocked_until=CASE WHEN (CASE WHEN login_rate_limits.window_started_at<=? THEN 1 ELSE login_rate_limits.attempts+1 END)>=? THEN ? ELSE login_rate_limits.blocked_until END")
     .bind(key, now, now - LOGIN_WINDOW_MS, now - LOGIN_WINDOW_MS, now - LOGIN_WINDOW_MS, LOGIN_MAX_FAILURES, now + LOGIN_BLOCK_MS).run();
 }
}
async function clearLoginFailures(db, keys) {
 await db.batch(keys.map(key => db.prepare("DELETE FROM login_rate_limits WHERE key_hash=?").bind(key)));
}
async function getSession(req,env){
 const token=cookieValue(req);if(!token||!env.ORG_DB)return null;
 return await env.ORG_DB.prepare("SELECT s.id_hash,s.user_id,s.organization_id,u.username,u.display_name,u.role,u.department_id,u.active,u.must_change_password,o.name AS organization_name,o.status AS organization_status FROM management_sessions s JOIN users u ON u.id=s.user_id JOIN organizations o ON o.id=s.organization_id LEFT JOIN departments d ON d.id=u.department_id AND d.organization_id=u.organization_id WHERE s.id_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.active=1 AND o.status='active' AND (u.role<>'department_manager' OR d.active=1) LIMIT 1").bind(await sha256(token),Date.now()).first();
}
export async function handleOrganizationRequest(request,env){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 if(!path.startsWith("/api/org/"))return null;
 if(!env.ORG_DB)return fail("پایگاه داده سازمانی (ORG_DB) هنوز وصل نشده است.",503);
 if(["POST","PATCH","PUT","DELETE"].includes(method)&&!sameOrigin(request))return fail("درخواست از مبدأ نامعتبر رد شد.",403);
 const db=env.ORG_DB;
 try{
  if(path==="/api/org/bootstrap"&&method==="POST"){
   if(!env.ORG_BOOTSTRAP_SECRET||!env.ORG_ID||!env.ORG_NAME)return fail("تنظیمات اولیه سازمان در Secrets/Variables کامل نیست.",503);
   const b=await bodyJson(request);
   const bootstrapKeys=await loginRateKeys(request,env.ORG_ID,"bootstrap");
   await ensureLoginRateTable(db);
   const bootstrapNow=Date.now();
   if(await isLoginBlocked(db,bootstrapKeys,bootstrapNow))return fail("تلاش‌های راه‌اندازی بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره کوشش کنید.",429,{"retry-after":"900"});
   if(!safeEqual(b.bootstrapSecret,env.ORG_BOOTSTRAP_SECRET)){await recordLoginFailure(db,bootstrapKeys,bootstrapNow);return fail("کلید راه‌اندازی نادرست است.",403);}
   await clearLoginFailures(db,bootstrapKeys);
   if(!validText(b.username,3,50)||!validText(b.displayName,2,100)||!validText(b.password,12,128))return fail("نام کاربری، نام نمایشی یا رمز عبور معتبر نیست؛ رمز باید حداقل ۱۲ حرف باشد.");
   const exists=await db.prepare("SELECT id FROM users WHERE organization_id=? LIMIT 1").bind(env.ORG_ID).first();
   if(exists)return fail("حساب مالک قبلاً ساخته شده؛ راه‌اندازی دوباره مجاز نیست.",409);
   const now=Date.now(),salt=randomHex(16),hash=await passwordHash(b.password,salt),userId=randomHex(16);
   await db.prepare("INSERT INTO organizations (id,name,status,created_at) VALUES (?,?, 'active',?) ON CONFLICT(id) DO NOTHING").bind(env.ORG_ID,env.ORG_NAME,now).run();
   const org=await db.prepare("SELECT status FROM organizations WHERE id=?").bind(env.ORG_ID).first();
   if(!org||org.status!=="active")return fail("وضعیت سازمان اجازه راه‌اندازی نمی‌دهد.",403);
   const statements=DEPARTMENTS.map(([code,name])=>db.prepare("INSERT INTO departments (id,organization_id,code,name,active) VALUES (?,?,?,?,1) ON CONFLICT(organization_id,code) DO NOTHING").bind(env.ORG_ID+":"+code,env.ORG_ID,code,name));
   statements.push(db.prepare("INSERT INTO users (id,organization_id,username,display_name,role,department_id,password_hash,password_salt,password_iterations,active,must_change_password,created_at,updated_at) VALUES (?,?,?,?, 'owner',NULL,?,?,?,1,0,?,?)").bind(userId,env.ORG_ID,b.username.trim().toLowerCase(),b.displayName.trim(),hash,salt,PBKDF2_ITERATIONS,now,now));
   statements.push(db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,created_at) SELECT ?,?,?,'user',?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND organization_id=?)").bind(env.ORG_ID,userId,"bootstrap_owner_created",userId,now,userId,env.ORG_ID));
   await db.batch(statements);
   return json({ok:true,message:"حساب مالک ساخته شد. اکنون از مسیر ورود سازمانی وارد شوید."},201);
  }
  if(path==="/api/org/login"&&method==="POST"){
   const b=await bodyJson(request);
   if(!validText(b.username,1,50)||!validText(b.password,1,128))return fail("شناسه یا رمز عبور نادرست است.",401);
   const orgId=env.ORG_ID||"habib-yar", username=b.username.trim().toLowerCase();
   const rateKeys=await loginRateKeys(request,orgId,username), loginNow=Date.now();
   await ensureLoginRateTable(db);
   if(await isLoginBlocked(db,rateKeys,loginNow))return fail("تلاش‌های ورود بیش از حد مجاز است؛ ۱۵ دقیقه بعد دوباره کوشش کنید.",429,{"retry-after":"900"});
   const u=await db.prepare("SELECT id,organization_id,username,password_hash,password_salt,password_iterations,active FROM users WHERE organization_id=? AND username=? LIMIT 1").bind(orgId,username).first();
   if(!u||!u.active){await recordLoginFailure(db,rateKeys,loginNow);return fail("شناسه یا رمز عبور نادرست است.",401);}
   const candidate=await passwordHash(b.password,u.password_salt,u.password_iterations);
   if(!safeEqual(candidate,u.password_hash)){await recordLoginFailure(db,rateKeys,loginNow);return fail("شناسه یا رمز عبور نادرست است.",401);}
   await clearLoginFailures(db,rateKeys);
   const token=randomHex(32),now=Date.now(),expires=now+SESSION_SECONDS*1000;
   const tokenHash=await sha256(token);
   await db.batch([
    db.prepare("INSERT INTO management_sessions (id_hash,user_id,organization_id,created_at,expires_at,user_agent) VALUES (?,?,?,?,?,?)").bind(tokenHash,u.id,u.organization_id,now,expires,(request.headers.get("user-agent")||"").slice(0,300)),
    db.prepare("UPDATE users SET last_login_at=? WHERE id=?").bind(now,u.id),
    db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,created_at) SELECT ?,?,?,'session',? WHERE EXISTS (SELECT 1 FROM management_sessions WHERE id_hash=? AND user_id=? AND organization_id=?)").bind(u.organization_id,u.id,"login",now,tokenHash,u.id,u.organization_id)
   ]);
   return json({ok:true},200,{"set-cookie":cookieHeader(token)});
  }
  if(path==="/api/org/session"&&method==="GET"){
   const s=await getSession(request,env);if(!s)return json({authenticated:false},401);
   return json({authenticated:true,user:{id:s.user_id,username:s.username,displayName:s.display_name,role:s.role,departmentId:s.department_id,mustChangePassword:!!s.must_change_password},organization:{id:s.organization_id,name:s.organization_name}});
  }
  if(path==="/api/org/logout"&&method==="POST"){
   const token=cookieValue(request);
   if(token){
    const revokedAt=Date.now(),tokenHash=await sha256(token);
    await db.batch([
     db.prepare("UPDATE management_sessions SET revoked_at=? WHERE id_hash=? AND revoked_at IS NULL").bind(revokedAt,tokenHash),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,created_at) SELECT organization_id,user_id,'logout','session',user_id,? FROM management_sessions WHERE id_hash=? AND revoked_at=?")
      .bind(revokedAt,tokenHash,revokedAt)
    ]);
   }
   return json({ok:true},200,{"set-cookie":cookieHeader("",0)});
  }
  const session=await getSession(request,env);if(!session)return fail("برای این کار باید وارد پنل سازمانی شوید.",401);
  if(path==="/api/org/change-password"&&method==="POST"){
   const b=await bodyJson(request);
   if(!validText(b.currentPassword,1,128)||!validText(b.newPassword,12,128))return fail("رمز فعلی را وارد کنید و رمز تازه حداقل ۱۲ حرف داشته باشد.");
   const current=await db.prepare("SELECT password_hash,password_salt,password_iterations FROM users WHERE id=? AND organization_id=? AND active=1").bind(session.user_id,session.organization_id).first();
   if(!current||!safeEqual(await passwordHash(b.currentPassword,current.password_salt,current.password_iterations),current.password_hash))return fail("رمز فعلی درست نیست.",401);
   const salt=randomHex(16),hash=await passwordHash(b.newPassword,salt),now=Date.now();
   await db.batch([
    db.prepare("UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,must_change_password=0,updated_at=? WHERE id=? AND organization_id=?").bind(hash,salt,PBKDF2_ITERATIONS,now,session.user_id,session.organization_id),
    db.prepare("UPDATE management_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(now,session.user_id),
    db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,created_at) SELECT ?,?,?,'user',?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND organization_id=? AND updated_at=?)").bind(session.organization_id,session.user_id,"password_changed",session.user_id,now,session.user_id,session.organization_id,now)
   ]);
   return json({ok:true,message:"رمز تغییر کرد؛ لطفاً دوباره وارد شوید."},200,{"set-cookie":cookieHeader("",0)});
  }
  if(session.must_change_password)return fail("برای ادامه، ابتدا باید رمز موقت خود را تغییر دهید.",403);

  // Ensure the encrypted chat schema exists and upgrade legacy column names safely.
  if(path.startsWith("/api/org/chat/")){
   await db.prepare("CREATE TABLE IF NOT EXISTS org_chat_conversations (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL DEFAULT 'گفتگوی تازه',memory_summary_ciphertext TEXT NOT NULL DEFAULT '',summary_message_count INTEGER NOT NULL DEFAULT 0 CHECK(summary_message_count>=0),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,UNIQUE(id,organization_id,user_id))").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS org_chat_messages (id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL,organization_id TEXT NOT NULL,user_id TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('user','assistant')),content_ciphertext TEXT NOT NULL CHECK(length(content_ciphertext)>0),created_at INTEGER NOT NULL,FOREIGN KEY(conversation_id,organization_id,user_id) REFERENCES org_chat_conversations(id,organization_id,user_id) ON DELETE CASCADE)").run();
   const conversationColumns=await db.prepare("PRAGMA table_info(org_chat_conversations)").all();
   const conversationNames=new Set((conversationColumns.results||[]).map(column=>column.name));
   if(conversationNames.has("memory_summary")&&!conversationNames.has("memory_summary_ciphertext"))await db.prepare("ALTER TABLE org_chat_conversations RENAME COLUMN memory_summary TO memory_summary_ciphertext").run();
   const messageColumns=await db.prepare("PRAGMA table_info(org_chat_messages)").all();
   const messageNames=new Set((messageColumns.results||[]).map(column=>column.name));
   if(messageNames.has("content")&&!messageNames.has("content_ciphertext"))await db.prepare("ALTER TABLE org_chat_messages RENAME COLUMN content TO content_ciphertext").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_org_chat_conversations_owner ON org_chat_conversations(organization_id,user_id,updated_at DESC)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS idx_org_chat_messages_history ON org_chat_messages(conversation_id,organization_id,user_id,created_at,id)").run();
  }
  // Private durable AI conversations, strictly scoped to the authenticated user and organization.
  if(path==="/api/org/chat/conversations"&&method==="GET"){
   const rows=await db.prepare("SELECT id,title,created_at,updated_at,(SELECT COUNT(*) FROM org_chat_messages m WHERE m.conversation_id=c.id AND m.organization_id=c.organization_id AND m.user_id=c.user_id) AS message_count FROM org_chat_conversations c WHERE organization_id=? AND user_id=? ORDER BY updated_at DESC LIMIT 100").bind(session.organization_id,session.user_id).all();
   return json({conversations:rows.results||[]});
  }
  if(path==="/api/org/chat/conversations"&&method==="POST"){
   const b=await bodyJson(request),title=typeof b.title==="string"?b.title.trim().slice(0,80):"گفتگوی تازه";
   const id=randomHex(16),now=Date.now();
   await db.prepare("INSERT INTO org_chat_conversations (id,organization_id,user_id,title,memory_summary_ciphertext,summary_message_count,created_at,updated_at) VALUES (?,?,?,?,'',0,?,?)").bind(id,session.organization_id,session.user_id,title||"گفتگوی تازه",now,now).run();
   await audit(db,session.organization_id,session.user_id,"ai_conversation_created","ai_conversation",id,session.department_id);
   return json({conversation:{id,title:title||"گفتگوی تازه",created_at:now,updated_at:now}},201);
  }
  const chatConversationMatch=path.match(/^\/api\/org\/chat\/conversations\/([a-f0-9]{32})$/i);
  if(chatConversationMatch&&method==="DELETE"){
   const id=chatConversationMatch[1];
   const result=await db.prepare("DELETE FROM org_chat_conversations WHERE id=? AND organization_id=? AND user_id=?").bind(id,session.organization_id,session.user_id).run();
   if(!result.meta?.changes)return fail("گفتگو پیدا نشد یا به حساب شما تعلق ندارد.",404);
   await audit(db,session.organization_id,session.user_id,"ai_conversation_deleted","ai_conversation",id,session.department_id);
   return json({ok:true});
  }
  if(path==="/api/org/chat/messages"&&method==="GET"){
   const id=url.searchParams.get("conversationId")||"";
   if(!/^[a-f0-9]{32}$/i.test(id))return fail("شناسه گفتگو معتبر نیست.");
   const owner=await db.prepare("SELECT id FROM org_chat_conversations WHERE id=? AND organization_id=? AND user_id=?").bind(id,session.organization_id,session.user_id).first();
   if(!owner)return fail("گفتگو پیدا نشد یا به حساب شما تعلق ندارد.",404);
   if(!env.PATIENT_DATA_ENCRYPTION_KEY)return fail("کلید رمزگذاری حافظه گفتگو تنظیم نشده است.",503);
   const rows=await db.prepare("SELECT id,role,content_ciphertext,created_at FROM org_chat_messages WHERE conversation_id=? AND organization_id=? AND user_id=? ORDER BY created_at ASC,id ASC LIMIT 500").bind(id,session.organization_id,session.user_id).all();
   const messages=[];
   try{
    for(const row of rows.results||[]){
     const payload=await decryptPatientPayload(row.content_ciphertext,env,{organizationId:session.organization_id,recordId:row.id,purpose:"org_ai_chat_message"});
     messages.push({id:row.id,role:row.role,content:String(payload.content||""),created_at:row.created_at});
    }
   }catch(_){return fail("خواندن حافظه گفتگو به دلیل مشکل رمزگذاری ممکن نشد.",503);}
   return json({messages});
  }
  if(path==="/api/org/chat/send"&&method==="POST"){
   const b=await bodyJson(request),message=typeof b.message==="string"?b.message.trim():"";
   if(!message||message.length>2500)return fail("پیام باید بین ۱ تا ۲۵۰۰ حرف باشد.");
   let conversationId=typeof b.conversationId==="string"?b.conversationId:"";
   if(conversationId&&!/^[a-f0-9]{32}$/i.test(conversationId))return fail("شناسه گفتگو معتبر نیست.");
   let conversation;
   if(conversationId){
    conversation=await db.prepare("SELECT id,title,memory_summary_ciphertext,summary_message_count FROM org_chat_conversations WHERE id=? AND organization_id=? AND user_id=?").bind(conversationId,session.organization_id,session.user_id).first();
    if(!conversation)return fail("گفتگو پیدا نشد یا به حساب شما تعلق ندارد.",404);
   }else{
    conversationId=randomHex(16);const now=Date.now();
    await db.prepare("INSERT INTO org_chat_conversations (id,organization_id,user_id,title,memory_summary_ciphertext,summary_message_count,created_at,updated_at) VALUES (?,?,?,'گفتگوی تازه','',0,?,?)").bind(conversationId,session.organization_id,session.user_id,now,now).run();
    conversation={id:conversationId,title:"گفتگوی تازه",memory_summary_ciphertext:"",summary_message_count:0};
   }
   if(!env.PATIENT_DATA_ENCRYPTION_KEY)return fail("کلید رمزگذاری حافظه گفتگو تنظیم نشده است.",503);
   if(!env.AI)return fail("موتور هوش مصنوعی هنوز فعال نیست.",503);
   const rateNow=Date.now();
   const rate=await db.prepare("SELECT COUNT(*) AS total FROM org_chat_messages WHERE organization_id=? AND user_id=? AND role='user' AND created_at>?").bind(session.organization_id,session.user_id,rateNow-60000).first();
   if(Number(rate?.total||0)>=8)return fail("برای جلوگیری از مصرف ناخواسته، در هر دقیقه حداکثر ۸ پیام مجاز است.",429,{"retry-after":"60"});
   const daily=await db.prepare("SELECT COUNT(*) AS total FROM org_chat_messages WHERE organization_id=? AND user_id=? AND role='user' AND created_at>?").bind(session.organization_id,session.user_id,rateNow-86400000).first();
   if(Number(daily?.total||0)>=300)return fail("سقف آزمایشی ۳۰۰ پیام در ۲۴ ساعت تکمیل شده است.",429);
   const recent=await db.prepare("SELECT id,role,content_ciphertext FROM org_chat_messages WHERE conversation_id=? AND organization_id=? AND user_id=? ORDER BY created_at DESC,id DESC LIMIT 24").bind(conversationId,session.organization_id,session.user_id).all();
   const fullHistory=[];
   try{
    for(const row of (recent.results||[]).reverse()){
     const stored=await decryptPatientPayload(row.content_ciphertext,env,{organizationId:session.organization_id,recordId:row.id,purpose:"org_ai_chat_message"});
     fullHistory.push({role:row.role,content:String(stored.content||"").slice(0,2500)});
    }
   }catch(_){return fail("خواندن پیام‌های قبلی به دلیل مشکل رمزگذاری ممکن نشد.",503);}
   const history=fullHistory.slice(-12).map(m=>({role:m.role,content:m.content.slice(0,1800)}));
   let memorySummary="";
   if(conversation.memory_summary_ciphertext){
    try{const stored=await decryptPatientPayload(conversation.memory_summary_ciphertext,env,{organizationId:session.organization_id,recordId:conversationId,purpose:"org_ai_chat_memory_summary"});memorySummary=String(stored.summary||"");}
    catch(_){return fail("خواندن خلاصه حافظه گفتگو به دلیل مشکل رمزگذاری ممکن نشد.",503);}
   }
   const roleLabels={owner:"مالک شفاخانه",general_manager:"مدیر عمومی",department_manager:"مدیر بخش"};
   let departmentName=null;
   if(session.role==="department_manager"&&session.department_id){
    const department=await db.prepare("SELECT name FROM departments WHERE id=? AND organization_id=? AND active=1").bind(session.department_id,session.organization_id).first();
    departmentName=department?.name||null;
   }
   const identityContext={
    organization:session.organization_name,
    userName:session.display_name||session.username,
    username:session.username,
    role:session.role,
    roleLabel:roleLabels[session.role]||"کاربر سازمانی",
    department:departmentName
   };
   let managementContext={access:"restricted",note:"این نقش به گزارش سراسری سازمان دسترسی ندارد."};
   if(session.role==="owner"||session.role==="general_manager"){
    try{
     const localParts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kabul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(rateNow));
     const part=type=>localParts.find(x=>x.type===type)?.value||"0";
     const localYear=Number(part("year")),localMonth=Number(part("month")),localDay=Number(part("day"));
     const dayStart=Date.UTC(localYear,localMonth-1,localDay)-270*60*1000;
     const dayEnd=dayStart+86400000;
     const count=async(sql,...values)=>{const row=await db.prepare(sql).bind(...values).first();return Number(row?.total||0);};
     const [departments,generalManagers,departmentManagers,totalPatients,patientsVisitedToday,newPatientsToday]=await Promise.all([
      count("SELECT COUNT(*) AS total FROM departments WHERE organization_id=? AND active=1",session.organization_id),
      count("SELECT COUNT(*) AS total FROM users WHERE organization_id=? AND role='general_manager' AND active=1",session.organization_id),
      count("SELECT COUNT(*) AS total FROM users WHERE organization_id=? AND role='department_manager' AND active=1",session.organization_id),
      count("SELECT COUNT(*) AS total FROM patients WHERE organization_id=? AND status='active'",session.organization_id),
      count("SELECT COUNT(DISTINCT patient_id) AS total FROM patient_encounters WHERE organization_id=? AND opened_at>=? AND opened_at<?",session.organization_id,dayStart,dayEnd),
      count("SELECT COUNT(*) AS total FROM patients WHERE organization_id=? AND created_at>=? AND created_at<?",session.organization_id,dayStart,dayEnd)
     ]);
     managementContext={access:"organization_summary_only",date: new Intl.DateTimeFormat("fa-AF-u-ca-gregory",{timeZone:"Asia/Kabul",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(rateNow)),timeZone:"Asia/Kabul",activeDepartments:departments,activeGeneralManagers:generalManagers,activeDepartmentManagers:departmentManagers,totalActivePatients:totalPatients,uniquePatientsVisitedToday:patientsVisitedToday,newPatientRegistrationsToday:newPatientsToday,privacy:"فقط آمار تجمیعی؛ بدون نام، شماره، پرونده، تشخیص یا نسخه مریضان."};
    }catch(_){
     managementContext={access:"organization_summary_only",dataStatus:"unavailable",note:"خواندن بخشی از آمار مدیریتی از پایگاه داده ممکن نشد؛ هیچ عددی را حدس نزن و صریحاً بگو داده در دسترس نیست."};
    }
   }
   const trustedContext=JSON.stringify({identity:identityContext,management:managementContext});
   const systemText="تو دستیار هوشمند داخلی محیا برای شفاخانه بین‌المللی حبیب‌یار هستی. این گفتگو فقط از مسیر احراز هویت‌شده سازمانی اجرا می‌شود. اطلاعات زمینه‌ای معتبر و مخصوص همین نشست در بخش CONTEXT آمده است. اگر پرسیدند «من کی هستم؟»، نام نمایشی و نقش ثبت‌شده همان نشست را از identity بگو؛ اگر نام نمایشی موجود نبود، username را بگو. هرگز ادعا نکن هویت کاربر را نمی‌دانی وقتی در CONTEXT ثبت شده است. اگر مالک یا مدیر عمومی درباره تعداد مدیریت‌ها پرسید، تعداد بخش‌های فعال، مدیران عمومی فعال و مدیران بخش فعال را جداگانه از management گزارش کن. اگر درباره تعداد مریضان امروز پرسید، uniquePatientsVisitedToday را به‌عنوان تعداد مریضان یکتایی که امروز در پذیرش برایشان مراجعه/encounter ثبت شده گزارش کن؛ newPatientRegistrationsToday را جداگانه فقط در صورت نیاز توضیح بده. totalActivePatients تعداد کل پرونده‌های ثبت‌شده است، نه تعداد مریضان امروز. تاریخ و روز بر اساس ساعت افغانستان است. فقط از اعداد موجود در CONTEXT استفاده کن؛ هرگز حدس نزن یا اعداد نمونه بساز. اگر dataStatus برابر unavailable است یا مقدار لازم وجود ندارد، روشن بگو که آمار از دیتابیس خوانده نشد. نقش‌های غیر مالک و غیر مدیر عمومی حق دیدن آمار سراسری را ندارند؛ اطلاعات مدیریتی را برای آنان افشا نکن. این چت به اطلاعات شخصی یا بالینی مریضان دسترسی ندارد و نباید درباره نام، شماره تماس، تشخیص، نسخه یا پرونده هیچ مریضی پاسخ دهد. اطلاعات را فقط در محدوده نقش مجاز کاربر بیان کن. زبان پیام تازه را تشخیص بده و فقط به همان زبان پاسخ بده. این چت جایگزین تشخیص یا دستور درمانی نیست. خلاصه حافظه همین گفتگوی شخصی: "+memorySummary.slice(0,4000)+"\\nCONTEXT (trusted session data): "+trustedContext;
   const messages=[{role:"system",content:systemText},...history,{role:"user",content:message}];
   let result=null;
   for(const model of ["@cf/meta/llama-3.3-70b-instruct-fp8-fast","@cf/meta/llama-3.1-8b-instruct-fast"]){try{result=await env.AI.run(model,{messages,max_tokens:700,temperature:0.25});break;}catch(_){}}
   const answer=result?.response||result?.result?.response||result?.choices?.[0]?.message?.content;
   if(!answer)return fail("پاسخی از هوش مصنوعی دریافت نشد؛ پیام ذخیره نشد. لطفاً دوباره تلاش کنید.",502);
   const now=Date.now(),userMessageId=randomHex(16),assistantMessageId=randomHex(16);
   const title=conversation.title==="گفتگوی تازه"?"گفتگو — "+new Date(now).toISOString().slice(0,10):conversation.title;
   const userCipher=await encryptPatientPayload({content:message},env,{organizationId:session.organization_id,recordId:userMessageId,purpose:"org_ai_chat_message"});
   const assistantCipher=await encryptPatientPayload({content:String(answer).slice(0,2000)},env,{organizationId:session.organization_id,recordId:assistantMessageId,purpose:"org_ai_chat_message"});
   const writes=[
    db.prepare("INSERT INTO org_chat_messages (id,conversation_id,organization_id,user_id,role,content_ciphertext,created_at) VALUES (?,?,?,?, 'user',?,?)").bind(userMessageId,conversationId,session.organization_id,session.user_id,userCipher,now),
    db.prepare("INSERT INTO org_chat_messages (id,conversation_id,organization_id,user_id,role,content_ciphertext,created_at) VALUES (?,?,?,?, 'assistant',?,?)").bind(assistantMessageId,conversationId,session.organization_id,session.user_id,assistantCipher,now+1),
    db.prepare("UPDATE org_chat_conversations SET title=?,updated_at=? WHERE id=? AND organization_id=? AND user_id=?").bind(title,now+1,conversationId,session.organization_id,session.user_id)
   ];
   const priorCount=await db.prepare("SELECT COUNT(*) AS total FROM org_chat_messages WHERE conversation_id=? AND organization_id=? AND user_id=?").bind(conversationId,session.organization_id,session.user_id).first();
   const total=Number(priorCount?.total||0)+2;
   if(total-Number(conversation.summary_message_count||0)>=24){
    try{
     const sum=await env.AI.run("@cf/meta/llama-3.1-8b-instruct-fast",{messages:[{role:"system",content:"خلاصه فشرده و دقیق حافظه این گفتگو را به زبان دری بنویس. تصمیم‌ها، ترجیحات و کارهای باز را نگه‌دار؛ رمزها، اسرار و اطلاعات شناسایی مریضان را حذف کن. حداکثر ۱۲۰۰ حرف."},{role:"user",content:JSON.stringify({previousSummary:memorySummary,recentMessages:[...fullHistory,{role:"user",content:message},{role:"assistant",content:String(answer)}]}).slice(-16000)}],max_tokens:450,temperature:0.1});
     const summary=String(sum?.response||"").slice(0,1000);
     if(summary){
      const summaryCipher=await encryptPatientPayload({summary},env,{organizationId:session.organization_id,recordId:conversationId,purpose:"org_ai_chat_memory_summary"});
      writes.push(db.prepare("UPDATE org_chat_conversations SET memory_summary_ciphertext=?,summary_message_count=? WHERE id=? AND organization_id=? AND user_id=?").bind(summaryCipher,total,conversationId,session.organization_id,session.user_id));
     }
    }catch(_){}
   }
   writes.push(db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,'ai_chat_message_sent','ai_conversation',?,?,?,? WHERE EXISTS (SELECT 1 FROM org_chat_conversations WHERE id=? AND organization_id=? AND user_id=?)").bind(session.organization_id,session.user_id,conversationId,session.department_id,JSON.stringify({messageLength:message.length}),now,conversationId,session.organization_id,session.user_id));
   await db.batch(writes);
   return json({ok:true,conversationId,title,answer:String(answer).slice(0,2000),saved:true});
  }

  const patientResponse = await handlePatientApi(request, env, session, { db, json, fail, bodyJson, validText, randomHex, audit });
  if(patientResponse)return patientResponse;
  const canManage=session.role==="owner"||session.role==="general_manager";
  // One server-side policy for every department workspace: department managers
  // are confined to their assigned department; organization-wide managers are read-only.
  const departmentRouteMatch=path.match(/^\/api\/org\/(hr|finance|wards|pharmacy|inventory|doctors\/schedule)(?:\/|$)/);
  let routeDepartmentCode=departmentRouteMatch?({
   hr:"hr",finance:"finance",wards:"wards",pharmacy:"pharmacy",
   inventory:"logistics","doctors/schedule":"doctors"
  })[departmentRouteMatch[1]]:null;
  const operationRouteMatch=path.match(/^\/api\/org\/operations\/([a-z_]+)(?:\/|$)/);
  if(operationRouteMatch&&["information","wards","equipment","general_services","public_relations"].includes(operationRouteMatch[1]))routeDepartmentCode=operationRouteMatch[1];
  if(path.startsWith("/api/org/appointments"))routeDepartmentCode="appointments";
  if(routeDepartmentCode==="appointments"){
   const allowedAppointmentDepartments=[session.organization_id+":reception",session.organization_id+":doctors"];
   if(session.role==="department_manager"&&!allowedAppointmentDepartments.includes(session.department_id))return fail("دسترسی به نوبت‌دهی فقط برای مدیر پذیرش یا مدیر داکتران مجاز است.",403);
   if(canManage&&method!=="GET")return fail("مالک و مدیر عمومی در بخش نوبت‌دهی فقط گزارش و معلومات را مشاهده می‌کنند.",403);
  }else if(routeDepartmentCode){
   const ownDepartment=session.organization_id+":"+routeDepartmentCode;
   if(session.role==="department_manager"&&session.department_id!==ownDepartment)return fail("دسترسی شما فقط به بخش تعیین‌شده خودتان مجاز است.",403);
   if(canManage&&method!=="GET")return fail("مالک و مدیر عمومی در محیط بخش‌ها فقط دسترسی مشاهده دارند.",403);
   if(!canManage&&session.role!=="department_manager")return fail("دسترسی به این بخش مجاز نیست.",403);
  }
  if(path.startsWith("/api/org/planning/")&&canManage&&method!=="GET")return fail("مالک و مدیر عمومی پلان‌های عملیاتی را تغییر نمی‌دهند؛ این کار با مسئول همان بخش است.",403);
  if(path==="/api/org/departments"&&method==="GET"){
   const rows=await db.prepare("SELECT id,code,name FROM departments WHERE organization_id=? AND active=1 ORDER BY name").bind(session.organization_id).all();
   return json({departments:rows.results||[]});
  }
  if(path==="/api/org/general-managers"&&method==="GET"){
   if(session.role!=="owner")return fail("فقط مالک سازمان می‌تواند حساب‌های مدیر عمومی را مدیریت کند.",403);
   const rows=await db.prepare("SELECT id,username,display_name,active,must_change_password,created_at,last_login_at FROM users WHERE organization_id=? AND role='general_manager' ORDER BY display_name").bind(session.organization_id).all();
   return json({users:rows.results||[]});
  }
  if(path==="/api/org/general-managers"&&method==="POST"){
   if(session.role!=="owner")return fail("فقط مالک سازمان می‌تواند مدیر عمومی بسازد.",403);
   const b=await bodyJson(request);
   if(!validText(b.username,3,50)||!validText(b.displayName,2,100)||!validText(b.password,12,128))return fail("نام، شناسه کاربری و رمز حداقل ۱۲ حرفی لازم است.");
   const id=randomHex(16),salt=randomHex(16),hash=await passwordHash(b.password,salt),now=Date.now();
   try{
    await db.batch([
     db.prepare("INSERT INTO users (id,organization_id,username,display_name,role,department_id,password_hash,password_salt,password_iterations,active,must_change_password,created_by,created_at,updated_at) VALUES (?,?,?,?,'general_manager',NULL,?,?,?,1,1,?,?,?)").bind(id,session.organization_id,b.username.trim().toLowerCase(),b.displayName.trim(),hash,salt,PBKDF2_ITERATIONS,session.user_id,now,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,created_at) SELECT ?,?,?,'user',?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"general_manager_created",id,now,id,session.organization_id)
    ]);
   }catch(e){if(String(e).includes("UNIQUE"))return fail("این شناسه قبلاً استفاده شده است.",409);throw e;}
   return json({ok:true,id},201);
  }
  const generalManagerMatch=path.match(/^\/api\/org\/general-managers\/([a-f0-9]+)$/);
  if(generalManagerMatch&&method==="PATCH"){
   if(session.role!=="owner")return fail("فقط مالک سازمان می‌تواند حساب مدیر عمومی را تغییر دهد.",403);
   const id=generalManagerMatch[1],b=await bodyJson(request);
   const target=await db.prepare("SELECT id FROM users WHERE id=? AND organization_id=? AND role='general_manager'").bind(id,session.organization_id).first();
   if(!target)return fail("حساب مدیر عمومی پیدا نشد.",404);
   if(b.active!==undefined&&typeof b.active!=="boolean")return fail("وضعیت حساب معتبر نیست.");
   if(b.password!==undefined&&!validText(b.password,12,128))return fail("رمز تازه باید حداقل ۱۲ حرف باشد.");
   if(b.displayName!==undefined&&!validText(b.displayName,2,100))return fail("نام نمایشی معتبر نیست.");
   const sets=[],vals=[];
   if(b.active!==undefined){sets.push("active=?");vals.push(b.active?1:0);}
   if(b.displayName!==undefined){sets.push("display_name=?");vals.push(b.displayName.trim());}
   if(b.password!==undefined){const salt=randomHex(16),hash=await passwordHash(b.password,salt);sets.push("password_hash=?","password_salt=?","password_iterations=?","must_change_password=1");vals.push(hash,salt,PBKDF2_ITERATIONS);}
   if(!sets.length)return fail("هیچ تغییری فرستاده نشده است.");
   const changedAt=Date.now();sets.push("updated_at=?");vals.push(changedAt,id,session.organization_id);
   const statements=[db.prepare("UPDATE users SET "+sets.join(",")+" WHERE id=? AND organization_id=? AND role='general_manager'").bind(...vals)];
   if(b.active===false||b.password!==undefined)statements.push(db.prepare("UPDATE management_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(changedAt,id));
   statements.push(db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,details_json,created_at) SELECT ?,?,?,'user',?,?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND organization_id=? AND role='general_manager' AND updated_at=?)").bind(session.organization_id,session.user_id,"general_manager_updated",id,JSON.stringify({active:b.active,passwordChanged:b.password!==undefined}),changedAt,id,session.organization_id,changedAt));
   const changed=await db.batch(statements);if(!changed[0]?.meta?.changes)return fail("حساب مدیر عمومی تغییر نکرد؛ دوباره فهرست را تازه کنید.",409);
   return json({ok:true});
  }

  if(path==="/api/org/users"&&method==="GET"){
   if(!canManage)return fail("اجازه مشاهده حساب‌ها را ندارید.",403);
   const rows=await db.prepare("SELECT u.id,u.username,u.display_name,u.role,u.department_id,u.active,u.must_change_password,u.created_at,u.last_login_at,d.name AS department_name FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.organization_id=? AND u.role='department_manager' ORDER BY d.name,u.display_name").bind(session.organization_id).all();
   return json({users:rows.results||[]});
  }
  if(path==="/api/org/users"&&method==="POST"){
   if(!canManage)return fail("فقط مالک و مدیر عمومی می‌توانند حساب مدیر بخش بسازند.",403);
   const b=await bodyJson(request);
   if(!validText(b.username,3,50)||!validText(b.displayName,2,100)||!validText(b.password,12,128)||!validText(b.departmentId,1,100))return fail("نام کاربری، نام، رمز حداقل ۱۲ حرفی و بخش را درست وارد کنید.");
   const dept=await db.prepare("SELECT id FROM departments WHERE id=? AND organization_id=? AND active=1").bind(b.departmentId,session.organization_id).first();
   if(!dept)return fail("بخش انتخاب‌شده معتبر نیست.");
   const id=randomHex(16),salt=randomHex(16),hash=await passwordHash(b.password,salt),now=Date.now();
   try{
    await db.batch([
     db.prepare("INSERT INTO users (id,organization_id,username,display_name,role,department_id,password_hash,password_salt,password_iterations,active,must_change_password,created_by,created_at,updated_at) VALUES (?,?,?,?, 'department_manager',?,?,?,?,1,1,?,?,?)").bind(id,session.organization_id,b.username.trim().toLowerCase(),b.displayName.trim(),b.departmentId,hash,salt,PBKDF2_ITERATIONS,session.user_id,now,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,created_at) SELECT ?,?,?,'user',?,?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"department_manager_created",id,b.departmentId,now,id,session.organization_id)
    ]);
   }catch(e){if(String(e).includes("UNIQUE"))return fail("این شناسه قبلاً استفاده شده است.",409);throw e;}
   return json({ok:true,id},201);
  }
  const match=path.match(/^\/api\/org\/users\/([a-f0-9]+)$/);
  if(match&&method==="PATCH"){
   if(!canManage)return fail("اجازه تغییر حساب‌ها را ندارید.",403);
   const id=match[1],b=await bodyJson(request);
   const target=await db.prepare("SELECT id,role,department_id FROM users WHERE id=? AND organization_id=?").bind(id,session.organization_id).first();
   if(!target||target.role!=="department_manager")return fail("حساب مدیر بخش پیدا نشد.",404);
   if(b.active!==undefined&&typeof b.active!=="boolean")return fail("وضعیت حساب معتبر نیست.");
   if(b.password!==undefined&&!validText(b.password,12,128))return fail("رمز جدید باید حداقل ۱۲ حرف باشد.");
   if(b.displayName!==undefined&&!validText(b.displayName,2,100))return fail("نام نمایشی معتبر نیست.");
   if(b.departmentId!==undefined&&!validText(b.departmentId,1,100))return fail("بخش انتخاب‌شده معتبر نیست.");
   if(b.departmentId!==undefined){
    const department=await db.prepare("SELECT id FROM departments WHERE id=? AND organization_id=? AND active=1").bind(b.departmentId,session.organization_id).first();
    if(!department)return fail("بخش انتخاب‌شده در این سازمان فعال نیست.",404);
   }
   const sets=[],vals=[];
   if(b.active!==undefined){sets.push("active=?");vals.push(b.active?1:0);}
   if(b.displayName!==undefined){sets.push("display_name=?");vals.push(b.displayName.trim());}
   if(b.departmentId!==undefined){sets.push("department_id=?");vals.push(b.departmentId);}
   if(b.password!==undefined){const salt=randomHex(16),hash=await passwordHash(b.password,salt);sets.push("password_hash=?","password_salt=?","password_iterations=?","must_change_password=1");vals.push(hash,salt,PBKDF2_ITERATIONS);}
   if(!sets.length)return fail("هیچ تغییری فرستاده نشده است.");
   const changedAt=Date.now();sets.push("updated_at=?");vals.push(changedAt,id,session.organization_id);
   const statements=[db.prepare("UPDATE users SET "+sets.join(",")+" WHERE id=? AND organization_id=? AND role='department_manager'").bind(...vals)];
   if(b.active===false||b.password!==undefined||b.departmentId!==undefined)statements.push(db.prepare("UPDATE management_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(changedAt,id));
   statements.push(db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,'user',?,?,?,? WHERE EXISTS (SELECT 1 FROM users WHERE id=? AND organization_id=? AND role='department_manager' AND updated_at=?)").bind(session.organization_id,session.user_id,"department_manager_updated",id,target.department_id,JSON.stringify({active:b.active,passwordChanged:b.password!==undefined,displayNameChanged:b.displayName!==undefined}),changedAt,id,session.organization_id,changedAt));
   const changed=await db.batch(statements);if(!changed[0]?.meta?.changes)return fail("حساب مدیر بخش تغییر نکرد؛ دوباره فهرست را تازه کنید.",409);
   return json({ok:true});
  }






  if(path==="/api/org/audit-logs"&&method==="GET"){
   if(!canManage)return fail("فقط مالک و مدیر عمومی می‌توانند گزارش رویدادها را ببینند.",403);
   const requestedLimit=Number.parseInt(url.searchParams.get("limit")||"100",10);
   const limit=Number.isFinite(requestedLimit)?Math.min(200,Math.max(1,requestedLimit)):100;
   const rows=await db.prepare("SELECT a.id,a.actor_user_id,u.display_name AS actor_name,a.action,a.target_type,a.target_id,a.department_id,d.name AS department_name,a.created_at FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id AND u.organization_id=a.organization_id LEFT JOIN departments d ON d.id=a.department_id AND d.organization_id=a.organization_id WHERE a.organization_id=? ORDER BY a.created_at DESC LIMIT ?").bind(session.organization_id,limit).all();
   return json({events:rows.results||[]});
  }
  if(path==="/api/org/reports/overview"&&method==="GET"){
   if(!canManage)return fail("فقط مالک و مدیر عمومی می‌توانند گزارش کلی سازمان را ببینند.",403);
   let report;
   try{
    const count=async(sql,...values)=>{const row=await db.prepare(sql).bind(...values).first();return Number(row?.total||0);};
    const [departments,activeUsers,departmentManagers,patients,encounters,pendingTasks,financeEntries,staff,operations,inventoryLow,pendingAppointments,totalBeds,occupiedBeds,pharmacyLow,expiredMedicines,activeSchedules]=await Promise.all([
     count("SELECT COUNT(*) AS total FROM departments WHERE organization_id=? AND active=1",session.organization_id),
     count("SELECT COUNT(*) AS total FROM users WHERE organization_id=? AND active=1",session.organization_id),
     count("SELECT COUNT(*) AS total FROM users WHERE organization_id=? AND role='department_manager' AND active=1",session.organization_id),
     count("SELECT COUNT(*) AS total FROM patients WHERE organization_id=?",session.organization_id),
     count("SELECT COUNT(*) AS total FROM patient_encounters WHERE organization_id=? AND status IN ('open','in_progress','waiting')",session.organization_id),
     count("SELECT COUNT(*) AS total FROM workflow_tasks WHERE organization_id=? AND status IN ('pending','accepted','in_progress','awaiting_approval')",session.organization_id),
     count("SELECT COUNT(*) AS total FROM finance_entries WHERE organization_id=?",session.organization_id),
     count("SELECT COUNT(*) AS total FROM hr_staff_records WHERE organization_id=? AND status='active'",session.organization_id),
     count("SELECT COUNT(*) AS total FROM organization_operation_records WHERE organization_id=? AND status IN ('pending','in_progress')",session.organization_id),
     count("SELECT COUNT(*) AS total FROM inventory_items WHERE organization_id=? AND active=1 AND quantity<=min_quantity",session.organization_id),
     count("SELECT COUNT(*) AS total FROM doctor_appointments WHERE organization_id=? AND status='pending'",session.organization_id),
     count("SELECT COUNT(*) AS total FROM ward_beds WHERE organization_id=?",session.organization_id),
     count("SELECT COUNT(*) AS total FROM ward_beds WHERE organization_id=? AND status='occupied'",session.organization_id),
     count("SELECT COUNT(*) AS total FROM pharmacy_items WHERE organization_id=? AND active=1 AND quantity<=min_quantity",session.organization_id),
     count("SELECT COUNT(*) AS total FROM pharmacy_items WHERE organization_id=? AND active=1 AND expiry_date IS NOT NULL AND expiry_date<date('now')",session.organization_id),
     count("SELECT COUNT(*) AS total FROM doctor_schedules WHERE organization_id=? AND active=1",session.organization_id)
    ]);
    const finance=await db.prepare("SELECT currency,SUM(CASE WHEN entry_type='income' THEN amount_minor ELSE 0 END) AS income_minor,SUM(CASE WHEN entry_type='expense' THEN amount_minor ELSE 0 END) AS expense_minor FROM finance_entries WHERE organization_id=? GROUP BY currency").bind(session.organization_id).all();
    report={summary:{departments,activeUsers,departmentManagers,patients,openEncounters:encounters,pendingTasks,financeEntries,activeStaff:staff,openOperations:operations,lowStockItems:inventoryLow,pendingAppointments,totalBeds,occupiedBeds,pharmacyLowStock:pharmacyLow,expiredMedicines,activeDoctorSchedules:activeSchedules},finance:finance.results||[]};
   }catch(_){
    return fail("گزارش مدیریتی کامل نیست؛ یکی از ماژول‌ها یا جدول‌های مورد نیاز آماده نیست. پس از بررسی پایگاه داده دوباره کوشش کنید.",503);
   }
   await audit(db,session.organization_id,session.user_id,"management_overview_read","organization",session.organization_id);
   return json(report);
  }

  if(path.startsWith("/api/org/hr/attendance")||path.startsWith("/api/org/hr/leaves")){
   const hrAccess=canManage||(session.role==="department_manager"&&session.department_id===session.organization_id+":hr");
   if(!hrAccess)return fail("دسترسی به منابع بشری مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS hr_attendance (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,staff_id TEXT NOT NULL,work_date TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('present','absent','late','leave')),note TEXT,created_by TEXT,created_at INTEGER NOT NULL,UNIQUE(organization_id,staff_id,work_date))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS hr_attendance_org_date ON hr_attendance(organization_id,work_date DESC)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS hr_leave_requests (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,staff_id TEXT NOT NULL,start_date TEXT NOT NULL,end_date TEXT NOT NULL,reason TEXT,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),created_by TEXT,reviewed_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS hr_leaves_org_status ON hr_leave_requests(organization_id,status,start_date)").run();
   if(path==="/api/org/hr/attendance"&&method==="GET"){
    const rows=await db.prepare("SELECT id,staff_id,work_date,status,note,created_at FROM hr_attendance WHERE organization_id=? ORDER BY work_date DESC,created_at DESC LIMIT 300").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"hr_attendance_list_read","hr_attendance",null,session.department_id,{count:(rows.results||[]).length});
    return json({attendance:rows.results||[]});
   }
   if(path==="/api/org/hr/attendance"&&method==="POST"){
    const b=await bodyJson(request);
    if(!validText(b.staffId,32,32)||!validDateOnly(b.workDate)||!["present","absent","late","leave"].includes(b.status))return fail("کارمند، تاریخ و وضعیت حاضری را درست انتخاب کنید.");
    const staff=await db.prepare("SELECT id FROM hr_staff_records WHERE id=? AND organization_id=? AND status='active'").bind(b.staffId,session.organization_id).first();
    if(!staff)return fail("کارمند فعال پیدا نشد.",404);
    const id=randomHex(16),createdAt=Date.now();
    try{await db.batch([
     db.prepare("INSERT INTO hr_attendance (id,organization_id,staff_id,work_date,status,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(id,session.organization_id,b.staffId,b.workDate,b.status,validText(b.note,1,250)?b.note.trim():null,session.user_id,createdAt),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'hr_attendance',?,?,?,? WHERE EXISTS (SELECT 1 FROM hr_attendance WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"hr_attendance_recorded",id,session.department_id,JSON.stringify({workDate:b.workDate,status:b.status}),createdAt,id,session.organization_id)
    ]);}
    catch(e){if(String(e).includes("UNIQUE"))return fail("حاضری این کارمند برای این تاریخ قبلاً ثبت شده است.",409);throw e;}
    return json({ok:true,id},201);
   }
   if(path==="/api/org/hr/leaves"&&method==="GET"){
    const rows=await db.prepare("SELECT id,staff_id,start_date,end_date,reason,status,created_at,updated_at FROM hr_leave_requests WHERE organization_id=? ORDER BY created_at DESC LIMIT 200").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"hr_leave_list_read","hr_leave",null,session.department_id,{count:(rows.results||[]).length});
    return json({leaves:rows.results||[]});
   }
   if(path==="/api/org/hr/leaves"&&method==="POST"){
    const b=await bodyJson(request);
    if(!validText(b.staffId,32,32)||!validDateOnly(b.startDate)||!validDateOnly(b.endDate)||b.endDate<b.startDate)return fail("کارمند و تاریخ شروع و ختم رخصتی را درست وارد کنید.");
    const staff=await db.prepare("SELECT id FROM hr_staff_records WHERE id=? AND organization_id=? AND status='active'").bind(b.staffId,session.organization_id).first();
    if(!staff)return fail("کارمند فعال پیدا نشد.",404);
    if(b.reason!==undefined&&!validText(b.reason,1,300))return fail("دلیل رخصتی معتبر نیست.");
    const id=randomHex(16),now=Date.now();
    await db.batch([
     db.prepare("INSERT INTO hr_leave_requests (id,organization_id,staff_id,start_date,end_date,reason,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,'pending',?,?,?)").bind(id,session.organization_id,b.staffId,b.startDate,b.endDate,b.reason?b.reason.trim():null,session.user_id,now,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'hr_leave',?,?,?,? WHERE EXISTS (SELECT 1 FROM hr_leave_requests WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"hr_leave_requested",id,session.department_id,null,now,id,session.organization_id)
    ]);
    return json({ok:true,id},201);
   }
   const leaveMatch=path.match(/^\/api\/org\/hr\/leaves\/([a-f0-9]{32})$/i);
   if(leaveMatch&&method==="PATCH"){
    const b=await bodyJson(request);
    if(!["approved","rejected"].includes(b.status))return fail("وضعیت بررسی رخصتی معتبر نیست.");
    const reviewedAt=Date.now();
    const result=await db.batch([
     db.prepare("UPDATE hr_leave_requests SET status=?,reviewed_by=?,updated_at=? WHERE id=? AND organization_id=? AND status='pending'").bind(b.status,session.user_id,reviewedAt,leaveMatch[1],session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'hr_leave',?,?,?,? WHERE EXISTS (SELECT 1 FROM hr_leave_requests WHERE id=? AND organization_id=? AND status=? AND updated_at=?)").bind(session.organization_id,session.user_id,"hr_leave_reviewed",leaveMatch[1],session.department_id,JSON.stringify({status:b.status}),reviewedAt,leaveMatch[1],session.organization_id,b.status,reviewedAt)
    ]);
    if(!result[0]?.meta?.changes)return fail("درخواست رخصتی در انتظار پیدا نشد.",404);
    return json({ok:true});
   }
   return fail("مسیر منابع بشری پیدا نشد.",404);
  }
  if(path==="/api/org/hr/staff"||/^\/api\/org\/hr\/staff\/[a-f0-9]{32}$/i.test(path)){
   const hrAccess=canManage||(session.role==="department_manager"&&session.department_id===session.organization_id+":hr");
   if(!hrAccess)return fail("دسترسی به معلومات منابع بشری مجاز نیست.",403);
   if(!env.PATIENT_DATA_ENCRYPTION_KEY)return fail("کلید رمزگذاری معلومات محرمانه تنظیم نشده است.",503);
   await db.prepare("CREATE TABLE IF NOT EXISTS hr_staff_records (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, payload_ciphertext TEXT NOT NULL, encryption_key_version INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')), created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS hr_staff_org_created ON hr_staff_records(organization_id,created_at DESC)").run();
   const context=id=>({organizationId:session.organization_id,recordId:id,purpose:"hr_staff_record"});
   if(path==="/api/org/hr/staff"&&method==="GET"){
    const rows=await db.prepare("SELECT id,payload_ciphertext,encryption_key_version,status,created_at,updated_at FROM hr_staff_records WHERE organization_id=? ORDER BY created_at DESC LIMIT 300").bind(session.organization_id).all();
    const staff=[];
    for(const row of rows.results||[])staff.push({id:row.id,...await decryptPatientPayload(row.payload_ciphertext,env,context(row.id)),status:row.status,createdAt:row.created_at,updatedAt:row.updated_at});
    await audit(db,session.organization_id,session.user_id,"hr_staff_list_read","hr_staff",null,session.department_id,{count:staff.length});
    return json({staff});
   }
   if(path==="/api/org/hr/staff"&&method==="POST"){
    const b=await bodyJson(request);
    const payload={fullName:String(b.fullName||"").trim(),jobTitle:String(b.jobTitle||"").trim(),employeeCode:String(b.employeeCode||"").trim(),department:String(b.department||"").trim()};
    if(!validText(payload.fullName,2,120)||!validText(payload.jobTitle,2,100)||payload.employeeCode.length>50||payload.department.length>100)return fail("نام کارمند و عنوان وظیفه را درست وارد کنید.");
    const id=randomHex(16),createdAt=Date.now(),encrypted=await encryptPatientPayload(payload,env,context(id));
    await db.batch([
     db.prepare("INSERT INTO hr_staff_records (id,organization_id,payload_ciphertext,encryption_key_version,status,created_by,created_at,updated_at) VALUES (?,?,?,?, 'active',?,?,?)").bind(id,session.organization_id,encrypted,Number(env.PATIENT_DATA_KEY_VERSION||1),session.user_id,createdAt,createdAt),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'hr_staff',?,?,?,? WHERE EXISTS (SELECT 1 FROM hr_staff_records WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"hr_staff_created",id,session.department_id,null,createdAt,id,session.organization_id)
    ]);
    return json({ok:true,id},201);
   }
   const match=path.match(/^\/api\/org\/hr\/staff\/([a-f0-9]{32})$/i);
   if(match&&method==="PATCH"){
    const b=await bodyJson(request);
    if(typeof b.active!=="boolean")return fail("وضعیت کارمند معتبر نیست.");
    const changedAt=Date.now();
    const result=await db.batch([
     db.prepare("UPDATE hr_staff_records SET status=?,updated_at=? WHERE id=? AND organization_id=?").bind(b.active?"active":"inactive",changedAt,match[1],session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'hr_staff',?,?,?,? WHERE EXISTS (SELECT 1 FROM hr_staff_records WHERE id=? AND organization_id=? AND updated_at=? AND status=?)").bind(session.organization_id,session.user_id,"hr_staff_status_changed",match[1],session.department_id,JSON.stringify({active:b.active}),changedAt,match[1],session.organization_id,changedAt,b.active?"active":"inactive")
    ]);
    if(!result[0]?.meta?.changes)return fail("کارمند پیدا نشد.",404);
    return json({ok:true});
   }
   return fail("مسیر منابع بشری پیدا نشد.",404);
  }
  if(path.startsWith("/api/org/planning/")){
   const planPath=path==="/api/org/planning/plans";
   const eventPath=path==="/api/org/planning/events";
   if(!planPath&&!eventPath)return fail("مسیر پلان و عملیات پیدا نشد.",404);
   const allowedDepartment=async departmentId=>{
    const row=await db.prepare("SELECT id FROM departments WHERE id=? AND organization_id=? AND active=1").bind(departmentId,session.organization_id).first();
    if(!row)return false;
    if(canManage)return true;
    return session.role==="department_manager"&&departmentId===session.department_id;
   };
   await db.prepare("CREATE TABLE IF NOT EXISTS org_resource_plans (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,department_id TEXT NOT NULL,resource_type TEXT NOT NULL CHECK(resource_type IN ('doctor','staff','room','service','equipment')),resource_name TEXT NOT NULL,specialty TEXT,location TEXT,weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),start_time TEXT NOT NULL,end_time TEXT NOT NULL,capacity INTEGER NOT NULL DEFAULT 1 CHECK(capacity BETWEEN 1 AND 10000),effective_from TEXT NOT NULL,effective_to TEXT,active INTEGER NOT NULL DEFAULT 1,source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','his_import')),created_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS org_resource_plans_lookup ON org_resource_plans(organization_id,department_id,resource_type,weekday,active,effective_from)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS org_operational_events (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,department_id TEXT NOT NULL,plan_id TEXT,resource_type TEXT NOT NULL,resource_name TEXT NOT NULL,event_type TEXT NOT NULL CHECK(event_type IN ('present','absent','shift_started','shift_ended','room_open','room_closed','busy','available','queue_entered','queue_called','service_started','service_completed','cancelled','no_show')),event_at INTEGER NOT NULL,expires_at INTEGER,source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual','his_import','system')),actor_user_id TEXT,note TEXT,created_at INTEGER NOT NULL,FOREIGN KEY(plan_id) REFERENCES org_resource_plans(id))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS org_operational_events_latest ON org_operational_events(organization_id,department_id,resource_type,resource_name,event_at DESC)").run();
   if(planPath&&method==="GET"){
    const requestedDepartment=url.searchParams.get("departmentId")||(session.role==="department_manager"?session.department_id:null);
    if(requestedDepartment&&!await allowedDepartment(requestedDepartment))return fail("دسترسی به پلان این بخش مجاز نیست.",403);
    const plans=await db.prepare("SELECT p.id,p.department_id,p.resource_type,p.resource_name,p.specialty,p.location,p.weekday,p.start_time,p.end_time,p.capacity,p.effective_from,p.effective_to,p.active,p.source,p.created_at,p.updated_at,(SELECT e.event_type FROM org_operational_events e WHERE e.organization_id=p.organization_id AND e.plan_id=p.id AND e.event_at>? AND e.expires_at>? ORDER BY e.event_at DESC LIMIT 1) AS current_event,(SELECT e.event_at FROM org_operational_events e WHERE e.organization_id=p.organization_id AND e.plan_id=p.id AND e.event_at>? AND (e.expires_at IS NULL OR e.expires_at>?) ORDER BY e.event_at DESC LIMIT 1) AS event_at FROM org_resource_plans p WHERE p.organization_id=? AND (? IS NULL OR p.department_id=?) ORDER BY p.department_id,p.weekday,p.start_time,p.resource_name LIMIT 500").bind(Date.now()-15*60*1000,Date.now(),Date.now()-15*60*1000,Date.now(),session.organization_id,requestedDepartment,requestedDepartment).all();
    await audit(db,session.organization_id,session.user_id,"resource_plans_read","resource_plan",null,session.department_id,{count:(plans.results||[]).length});
    return json({plans:plans.results||[],asOf:Date.now(),liveStateAvailable:(plans.results||[]).length>0&&(plans.results||[]).every(p=>p.current_event!==null)});
   }
   if(planPath&&method==="POST"){
    const b=await bodyJson(request),weekday=Number(b.weekday),capacity=Number(b.capacity??1),departmentId=String(b.departmentId||"");
    if(!await allowedDepartment(departmentId))return fail("فقط مسئول مجاز همان بخش می‌تواند پلان آن را ثبت کند.",403);
    if(!["doctor","staff","room","service","equipment"].includes(b.resourceType)||!validText(b.resourceName,2,120)||!Number.isInteger(weekday)||weekday<0||weekday>6||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.startTime||"")||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.endTime||"")||b.endTime<=b.startTime||!Number.isInteger(capacity)||capacity<1||capacity>10000||!validDateOnly(b.effectiveFrom)||b.effectiveTo!==undefined&&b.effectiveTo!==null&&!validDateOnly(b.effectiveTo)||b.effectiveTo&&b.effectiveTo<b.effectiveFrom)return fail("نوع منبع، روز، ساعت، ظرفیت یا تاریخ اعتبار پلان معتبر نیست.");
    if(b.specialty!==undefined&&!validText(b.specialty,2,100))return fail("تخصص معتبر نیست.");
    const id=randomHex(16),now=Date.now();
    await db.batch([
     db.prepare("INSERT INTO org_resource_plans (id,organization_id,department_id,resource_type,resource_name,specialty,location,weekday,start_time,end_time,capacity,effective_from,effective_to,active,source,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,'manual',?,?,?)").bind(id,session.organization_id,departmentId,b.resourceType,b.resourceName.trim(),b.specialty?b.specialty.trim():null,validText(b.location,1,120)?b.location.trim():null,weekday,b.startTime,b.endTime,capacity,b.effectiveFrom,b.effectiveTo||null,session.user_id,now,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'resource_plan',?,?,?,? WHERE EXISTS (SELECT 1 FROM org_resource_plans WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"resource_plan_created",id,departmentId,JSON.stringify({resourceType:b.resourceType,weekday,capacity}),now,id,session.organization_id)
    ]);
    return json({ok:true,id},201);
   }
   const planMatch=path.match(/^\/api\/org\/planning\/plans\/([a-f0-9]{32})$/i);
   if(planMatch&&method==="PATCH"){
    const b=await bodyJson(request);
    if(typeof b.active!=="boolean")return fail("وضعیت پلان معتبر نیست.");
    const plan=await db.prepare("SELECT department_id FROM org_resource_plans WHERE id=? AND organization_id=?").bind(planMatch[1],session.organization_id).first();
    if(!plan)return fail("پلان پیدا نشد.",404);
    if(!await allowedDepartment(plan.department_id))return fail("دسترسی به پلان مجاز نیست.",403);
    const changedAt=Date.now();
    const result=await db.batch([
     db.prepare("UPDATE org_resource_plans SET active=?,updated_at=? WHERE id=? AND organization_id=?").bind(b.active?1:0,changedAt,planMatch[1],session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'resource_plan',?,?,?,? WHERE EXISTS (SELECT 1 FROM org_resource_plans WHERE id=? AND organization_id=? AND active=? AND updated_at=?)").bind(session.organization_id,session.user_id,"resource_plan_status_changed",planMatch[1],plan.department_id,JSON.stringify({active:b.active}),changedAt,planMatch[1],session.organization_id,b.active?1:0,changedAt)
    ]);
    if(!result[0]?.meta?.changes)return fail("پلان تغییر نکرد.",409);
    return json({ok:true});
   }
   if(eventPath&&method==="GET"){
    const departmentId=url.searchParams.get("departmentId")||(session.role==="department_manager"?session.department_id:null);
    if(departmentId&&!await allowedDepartment(departmentId))return fail("دسترسی به رویدادهای این بخش مجاز نیست.",403);
    const rows=await db.prepare("SELECT id,department_id,plan_id,resource_type,resource_name,event_type,event_at,expires_at,source,note FROM org_operational_events WHERE organization_id=? AND (? IS NULL OR department_id=?) ORDER BY event_at DESC LIMIT 200").bind(session.organization_id,departmentId,departmentId).all();
    await audit(db,session.organization_id,session.user_id,"operational_events_read","operational_event",null,session.department_id,{count:(rows.results||[]).length});
    return json({events:rows.results||[],asOf:Date.now()});
   }
   if(eventPath&&method==="POST"){
    const b=await bodyJson(request),departmentId=String(b.departmentId||""),eventAt=Number(b.eventAt??Date.now()),expiresAt=b.expiresAt===undefined||b.expiresAt===null?null:Number(b.expiresAt);
    const eventTypes=["present","absent","shift_started","shift_ended","room_open","room_closed","busy","available","queue_entered","queue_called","service_started","service_completed","cancelled","no_show"];
    if(!await allowedDepartment(departmentId))return fail("فقط مسئول مجاز همان بخش می‌تواند وضعیت عملیاتی را ثبت کند.",403);
    if(!["doctor","staff","room","service","equipment"].includes(b.resourceType)||!validText(b.resourceName,2,120)||!eventTypes.includes(b.eventType)||!Number.isFinite(eventAt)||eventAt>Date.now()+60000||eventAt<Date.now()-7*86400000||expiresAt===null||!Number.isFinite(expiresAt)||expiresAt<=Date.now()||expiresAt>Date.now()+24*60*60*1000||b.note!==undefined&&b.note!==null&&!validText(b.note,1,500))return fail("رویداد یا زمان اعتبار آن معتبر نیست.");
    let planId=null;
    if(b.planId!==undefined&&b.planId!==null){
     const plan=await db.prepare("SELECT id FROM org_resource_plans WHERE id=? AND organization_id=? AND department_id=? AND resource_type=? AND resource_name=? AND active=1").bind(b.planId,session.organization_id,departmentId,b.resourceType,b.resourceName.trim()).first();
     if(!plan)return fail("پلان فعال و مطابق با منبع رویداد پیدا نشد.",404);
     planId=plan.id;
    }
    const id=randomHex(16),createdAt=Date.now();
    await db.batch([
     db.prepare("INSERT INTO org_operational_events (id,organization_id,department_id,plan_id,resource_type,resource_name,event_type,event_at,expires_at,source,actor_user_id,note,created_at) VALUES (?,?,?,?,?,?,?,?,?,'manual',?,?,?)").bind(id,session.organization_id,departmentId,planId,b.resourceType,b.resourceName.trim(),b.eventType,eventAt,expiresAt,session.user_id,b.note?b.note.trim():null,createdAt),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'operational_event',?,?,?,? WHERE EXISTS (SELECT 1 FROM org_operational_events WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"operational_event_created",id,departmentId,JSON.stringify({resourceType:b.resourceType,eventType:b.eventType}),createdAt,id,session.organization_id)
    ]);
    return json({ok:true,id});
   }
   return fail("روش درخواست برای پلان و عملیات مجاز نیست.",405);
  }
  const operationalModules=new Set(["information","wards","equipment","general_services","public_relations"]);
  const operationMatch=path.match(/^\/api\/org\/operations\/([a-z_]+)(?:\/([a-f0-9]{32}))?$/i);
  if(operationMatch&&(method==="GET"||method==="POST"||method==="PATCH")){
   const moduleCode=operationMatch[1],recordId=operationMatch[2]||null;
   if(!operationalModules.has(moduleCode))return fail("این بخش برای ثبت عملیاتی آماده نشده است.",404);
   const ownDepartment=session.organization_id+":"+moduleCode;
   if(!canManage&&!(session.role==="department_manager"&&session.department_id===ownDepartment))return fail("دسترسی به ثبت‌های این بخش مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS organization_operation_records (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, module_code TEXT NOT NULL, title TEXT NOT NULL, details TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','in_progress','completed','inactive')), metadata_json TEXT, created_by TEXT, updated_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS org_operation_records_lookup ON organization_operation_records(organization_id,module_code,status,updated_at DESC)").run();
   if(method==="GET"){
    const rows=await db.prepare("SELECT id,module_code,title,details,status,metadata_json,created_at,updated_at FROM organization_operation_records WHERE organization_id=? AND module_code=? ORDER BY updated_at DESC LIMIT 200").bind(session.organization_id,moduleCode).all();
    await audit(db,session.organization_id,session.user_id,"operations_register_read","organization_record",null,session.department_id,{moduleCode,count:(rows.results||[]).length});
    return json({records:(rows.results||[]).map(row=>({...row,metadata:row.metadata_json?JSON.parse(row.metadata_json):{}}))});
   }
   if(method==="POST"){
    const b=await bodyJson(request);
    if(!validText(b.title,2,140)|| (b.details!==undefined&&(!validText(b.details,1,1000))))return fail("عنوان و توضیحات را درست وارد کنید.");
    const allowedStatus=["active","pending","in_progress","completed","inactive"];
    const status=b.status===undefined?(moduleCode==="public_relations"?"active":"pending"):b.status;
    if(!allowedStatus.includes(status))return fail("وضعیت ثبت معتبر نیست.");
    const metadata=b.metadata&&typeof b.metadata==="object"&&!Array.isArray(b.metadata)?b.metadata:{};
    const metadataText=JSON.stringify(metadata);
    if(metadataText.length>3000)return fail("معلومات تکمیلی بیش از حد طولانی است.");
    const id=randomHex(16),createdAt=Date.now();
    await db.batch([
     db.prepare("INSERT INTO organization_operation_records (id,organization_id,module_code,title,details,status,metadata_json,created_by,updated_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(id,session.organization_id,moduleCode,b.title.trim(),b.details?b.details.trim():null,status,metadataText,session.user_id,session.user_id,createdAt,createdAt),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'organization_record',?,?,?,? WHERE EXISTS (SELECT 1 FROM organization_operation_records WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"operation_record_created",id,session.department_id,JSON.stringify({moduleCode,status}),createdAt,id,session.organization_id)
    ]);
    return json({ok:true,id},201);
   }
   if(!recordId)return fail("شناسه ثبت معتبر نیست.");
   const b=await bodyJson(request);
   if(b.status!==undefined&&!["active","pending","in_progress","completed","inactive"].includes(b.status))return fail("وضعیت ثبت معتبر نیست.");
   if(b.title!==undefined&&!validText(b.title,2,140))return fail("عنوان معتبر نیست.");
   if(b.details!==undefined&&b.details!==null&&!validText(b.details,1,1000))return fail("توضیحات معتبر نیست.");
   const sets=[],values=[];
   for(const [field,column,max] of [["title","title",140],["details","details",1000],["status","status",0]]){
    if(b[field]!==undefined){sets.push(column+"=?");values.push(field==="title"||field==="details"?(b[field]===null?null:b[field].trim()):b[field]);}
   }
   if(!sets.length)return fail("تغییری برای ثبت فرستاده نشده است.");
   sets.push("updated_by=?","updated_at=?");values.push(session.user_id,Date.now(),recordId,session.organization_id,moduleCode);
   const changedAt=Date.now();
   values[values.length-2]=changedAt;
   const result=await db.batch([
    db.prepare("UPDATE organization_operation_records SET "+sets.join(",")+" WHERE id=? AND organization_id=? AND module_code=?").bind(...values),
    db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'organization_record',?,?,?,? WHERE EXISTS (SELECT 1 FROM organization_operation_records WHERE id=? AND organization_id=? AND module_code=? AND updated_at=?)").bind(session.organization_id,session.user_id,"operation_record_updated",recordId,session.department_id,JSON.stringify({moduleCode,changedFields:Object.keys(b)}),changedAt,recordId,session.organization_id,moduleCode,changedAt)
   ]);
   if(!result[0]?.meta?.changes)return fail("ثبت مورد نظر پیدا نشد.",404);
   return json({ok:true});
  }
  const financeAccess=canManage||(session.role==="department_manager"&&session.department_id===session.organization_id+":finance");
  if(path.startsWith("/api/org/finance/")){
   if(!financeAccess)return fail("دسترسی به امور مالی مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS finance_accounts (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, name TEXT NOT NULL, currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')), active INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at INTEGER NOT NULL, UNIQUE(organization_id,name,currency))").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS finance_entries (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, account_id TEXT NOT NULL, entry_type TEXT NOT NULL CHECK(entry_type IN ('income','expense')), category TEXT NOT NULL, amount_minor INTEGER NOT NULL CHECK(amount_minor>0), currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')), reference TEXT, description TEXT, created_by TEXT, created_at INTEGER NOT NULL, FOREIGN KEY(account_id) REFERENCES finance_accounts(id))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS finance_entries_org_created ON finance_entries(organization_id,created_at DESC)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS finance_invoices (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,invoice_number TEXT NOT NULL,patient_id TEXT,category TEXT NOT NULL,total_minor INTEGER NOT NULL CHECK(total_minor>0),currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')),status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partial','paid','cancelled')),created_by TEXT,created_at INTEGER NOT NULL,UNIQUE(organization_id,invoice_number))").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS finance_payments (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,invoice_id TEXT NOT NULL,account_id TEXT NOT NULL,amount_minor INTEGER NOT NULL CHECK(amount_minor>0),currency TEXT NOT NULL CHECK(currency IN ('AFN','USD')),method TEXT NOT NULL CHECK(method IN ('cash','transfer','card')),reference TEXT,created_by TEXT,created_at INTEGER NOT NULL,FOREIGN KEY(invoice_id) REFERENCES finance_invoices(id),FOREIGN KEY(account_id) REFERENCES finance_accounts(id))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS finance_invoices_org_date ON finance_invoices(organization_id,created_at DESC)").run();
   if(path==="/api/org/finance/accounts"&&method==="GET"){
    const accounts=await db.prepare("SELECT a.id,a.name,a.currency,a.active,a.created_at,COALESCE(SUM(CASE WHEN e.entry_type='income' THEN e.amount_minor WHEN e.entry_type='expense' THEN -e.amount_minor ELSE 0 END),0) AS balance_minor FROM finance_accounts a LEFT JOIN finance_entries e ON e.account_id=a.id AND e.organization_id=a.organization_id WHERE a.organization_id=? GROUP BY a.id ORDER BY a.name").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"finance_accounts_read","finance_account",null,session.department_id,{count:(accounts.results||[]).length});
    return json({accounts:accounts.results||[]});
   }
   if(path==="/api/org/finance/accounts"&&method==="POST"){
    const b=await bodyJson(request),name=String(b.name||"").trim(),currency=b.currency;
    if(!validText(name,2,80)||!["AFN","USD"].includes(currency))return fail("نام حساب و واحد پول معتبر را وارد کنید.");
    const id=randomHex(16),createdAt=Date.now();
    try{await db.batch([
     db.prepare("INSERT INTO finance_accounts (id,organization_id,name,currency,active,created_by,created_at) VALUES (?,?,?, ?,1,?,?)").bind(id,session.organization_id,name,currency,session.user_id,createdAt),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'finance_account',?,?,?,? WHERE EXISTS (SELECT 1 FROM finance_accounts WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"finance_account_created",id,session.department_id,JSON.stringify({currency}),createdAt,id,session.organization_id)
    ]);}
    catch(e){if(String(e).includes("UNIQUE"))return fail("این حساب با همین واحد پول قبلاً ساخته شده است.",409);throw e;}
    return json({ok:true,id},201);
   }
   if(path==="/api/org/finance/entries"&&method==="GET"){
    const rows=await db.prepare("SELECT e.id,e.account_id,a.name AS account_name,e.entry_type,e.category,e.amount_minor,e.currency,e.reference,e.description,e.created_at FROM finance_entries e JOIN finance_accounts a ON a.id=e.account_id AND a.organization_id=e.organization_id WHERE e.organization_id=? ORDER BY e.created_at DESC LIMIT 100").bind(session.organization_id).all();
    const totals=await db.prepare("SELECT currency,SUM(CASE WHEN entry_type='income' THEN amount_minor ELSE 0 END) AS income_minor,SUM(CASE WHEN entry_type='expense' THEN amount_minor ELSE 0 END) AS expense_minor FROM finance_entries WHERE organization_id=? GROUP BY currency").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"finance_ledger_read","finance_entry",null,session.department_id,{count:(rows.results||[]).length});
    return json({entries:rows.results||[],totals:totals.results||[]});
   }
   if(path==="/api/org/finance/entries"&&method==="POST"){
    const b=await bodyJson(request),type=b.type,category=String(b.category||"").trim(),currency=b.currency;
    const amount=Number(b.amount);
    if(!["income","expense"].includes(type)||!validText(category,2,80)||!["AFN","USD"].includes(currency)||!Number.isFinite(amount)||amount<=0||amount>100000000||Math.abs(amount*100-Math.round(amount*100))>0.0000001)return fail("نوع، کتگوری، واحد پول و مبلغ را درست وارد کنید؛ مبلغ تا دو رقم اعشار مجاز است.");
    const account=await db.prepare("SELECT id,currency FROM finance_accounts WHERE id=? AND organization_id=? AND active=1").bind(b.accountId,session.organization_id).first();
    if(!account)return fail("حساب فعال پیدا نشد.",404);
    if(account.currency!==currency)return fail("واحد پول ثبت با واحد پول حساب مطابقت ندارد.");
    if(b.reference!==undefined&&!validText(b.reference,1,100))return fail("شماره مرجع معتبر نیست.");
    if(b.description!==undefined&&(!validText(b.description,1,500)))return fail("توضیحات معتبر نیست.");
    const id=randomHex(16),createdAt=Date.now(),minor=Math.round(amount*100);
    await db.batch([
     db.prepare("INSERT INTO finance_entries (id,organization_id,account_id,entry_type,category,amount_minor,currency,reference,description,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(id,session.organization_id,account.id,type,category,minor,currency,b.reference?b.reference.trim():null,b.description?b.description.trim():null,session.user_id,createdAt),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM finance_entries WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,type==="income"?"finance_income_recorded":"finance_expense_recorded","finance_entry",id,session.department_id,JSON.stringify({amountMinor:minor,currency,category}),createdAt,id,session.organization_id)
    ]);
    return json({ok:true,id},201);
   }

   if(path==="/api/org/finance/invoices"&&method==="GET"){
    const rows=await db.prepare("SELECT i.id,i.invoice_number,i.patient_id,i.category,i.total_minor,i.currency,i.status,i.created_at,COALESCE(SUM(p.amount_minor),0) AS paid_minor FROM finance_invoices i LEFT JOIN finance_payments p ON p.invoice_id=i.id AND p.organization_id=i.organization_id WHERE i.organization_id=? GROUP BY i.id ORDER BY i.created_at DESC LIMIT 200").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"finance_invoices_read","finance_invoice",null,session.department_id,{count:(rows.results||[]).length});
    return json({invoices:rows.results||[]});
   }
   if(path==="/api/org/finance/invoices"&&method==="POST"){
    const b=await bodyJson(request),category=String(b.category||"").trim(),currency=b.currency,amount=Number(b.amount);
    if(!validText(category,2,80)||!["AFN","USD"].includes(currency)||!Number.isFinite(amount)||amount<=0||amount>100000000||Math.abs(amount*100-Math.round(amount*100))>0.0000001)return fail("کتگوری، واحد پول و مبلغ فاکتور را درست وارد کنید.");
    let patientId=null;
    if(b.patientNumber){const patient=await db.prepare("SELECT p.id FROM patients p WHERE p.organization_id=? AND p.patient_number=? AND (?=1 OR EXISTS (SELECT 1 FROM patient_encounters e JOIN workflow_tasks wt ON wt.encounter_id=e.id AND wt.organization_id=e.organization_id WHERE e.organization_id=p.organization_id AND e.patient_id=p.id AND wt.target_department_id=? AND wt.task_type='billing' AND wt.status IN ('pending','accepted','in_progress','awaiting_approval')))").bind(session.organization_id,String(b.patientNumber).trim(),canManage?1:0,session.department_id).first();if(!patient)return fail("شماره پرونده پیدا نشد یا درخواست مالی فعال به بخش شما سپرده نشده است.",404);patientId=patient.id;}
    const id=randomHex(16),now=Date.now(),invoiceNumber=validText(b.invoiceNumber,2,50)?b.invoiceNumber.trim():"INV-"+new Date(now).toISOString().slice(0,10).replaceAll("-","")+"-"+randomHex(3).toUpperCase();
    try{await db.batch([
     db.prepare("INSERT INTO finance_invoices (id,organization_id,invoice_number,patient_id,category,total_minor,currency,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,'pending',?,?)").bind(id,session.organization_id,invoiceNumber,patientId,category,Math.round(amount*100),currency,session.user_id,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'finance_invoice',?,?,?,? WHERE EXISTS (SELECT 1 FROM finance_invoices WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"finance_invoice_created",id,session.department_id,JSON.stringify({currency,amountMinor:Math.round(amount*100)}),now,id,session.organization_id)
    ]);}
    catch(e){if(String(e).includes("UNIQUE"))return fail("شماره فاکتور قبلاً استفاده شده است.",409);throw e;}
    return json({ok:true,id,invoiceNumber},201);
   }
   const invoicePayment=path.match(/^\/api\/org\/finance\/invoices\/([a-f0-9]{32})\/payments$/i);
   if(invoicePayment&&method==="POST"){
    const b=await bodyJson(request),amount=Number(b.amount);
    if(!Number.isFinite(amount)||amount<=0||amount>100000000||Math.abs(amount*100-Math.round(amount*100))>0.0000001||!["cash","transfer","card"].includes(b.method))return fail("مبلغ و روش پرداخت را درست وارد کنید.");
    const invoice=await db.prepare("SELECT id,invoice_number,total_minor,currency,status FROM finance_invoices WHERE id=? AND organization_id=?").bind(invoicePayment[1],session.organization_id).first();
    if(!invoice||invoice.status==="cancelled")return fail("فاکتور فعال پیدا نشد.",404);
    const account=await db.prepare("SELECT id,currency FROM finance_accounts WHERE id=? AND organization_id=? AND active=1").bind(b.accountId,session.organization_id).first();
    if(!account||account.currency!==invoice.currency)return fail("حساب فعال با واحد پول فاکتور انتخاب کنید.");
    const paid=await db.prepare("SELECT COALESCE(SUM(amount_minor),0) AS total FROM finance_payments WHERE invoice_id=? AND organization_id=?").bind(invoice.id,session.organization_id).first();
    const minor=Math.round(amount*100),remaining=Number(invoice.total_minor)-Number(paid?.total||0);
    if(minor>remaining)return fail("مبلغ پرداخت از باقی‌مانده فاکتور بیشتر است.",409);
    if(b.reference!==undefined&&!validText(b.reference,1,100))return fail("شماره مرجع معتبر نیست.");
    const id=randomHex(16),now=Date.now(),nextPaid=Number(paid?.total||0)+minor,nextStatus=nextPaid>=Number(invoice.total_minor)?"paid":"partial";
    const batch=await db.batch([
     db.prepare("INSERT INTO finance_payments (id,organization_id,invoice_id,account_id,amount_minor,currency,method,reference,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM finance_invoices i WHERE i.id=? AND i.organization_id=? AND i.status<>'cancelled' AND (SELECT COALESCE(SUM(p.amount_minor),0) FROM finance_payments p WHERE p.invoice_id=i.id AND p.organization_id=i.organization_id)+?<=i.total_minor)").bind(id,session.organization_id,invoice.id,account.id,minor,invoice.currency,b.method,b.reference?b.reference.trim():null,session.user_id,now,invoice.id,session.organization_id,minor),
     db.prepare("INSERT INTO finance_entries (id,organization_id,account_id,entry_type,category,amount_minor,currency,reference,description,created_by,created_at) SELECT ?,?,?, 'income',?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM finance_payments WHERE id=? AND organization_id=?)").bind(randomHex(16),session.organization_id,account.id,"دریافت فاکتور "+invoice.invoice_number,minor,invoice.currency,b.reference?b.reference.trim():invoice.invoice_number,"پرداخت فاکتور "+invoice.invoice_number,session.user_id,now,id,session.organization_id),
     db.prepare("UPDATE finance_invoices SET status=CASE WHEN (SELECT COALESCE(SUM(amount_minor),0) FROM finance_payments WHERE invoice_id=? AND organization_id=?)>=total_minor THEN 'paid' ELSE 'partial' END WHERE id=? AND organization_id=? AND EXISTS (SELECT 1 FROM finance_payments WHERE id=? AND organization_id=?)").bind(invoice.id,session.organization_id,invoice.id,session.organization_id,id,session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'finance_payment',?,?,?,? WHERE EXISTS (SELECT 1 FROM finance_payments WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"finance_invoice_payment_received",id,session.department_id,JSON.stringify({invoiceId:invoice.id,amountMinor:minor,currency:invoice.currency}),now,id,session.organization_id)
    ]);
    if(!batch[0]?.meta?.changes)return fail("پرداخت هم‌زمان ثبت شده یا مبلغ از باقی‌مانده فاکتور بیشتر است؛ فهرست را تازه کنید.",409);
    const refreshed=await db.prepare("SELECT status,(SELECT COALESCE(SUM(amount_minor),0) FROM finance_payments WHERE invoice_id=? AND organization_id=?) AS paid_minor,total_minor FROM finance_invoices WHERE id=? AND organization_id=?").bind(invoice.id,session.organization_id,invoice.id,session.organization_id).first();
    return json({ok:true,id,paidMinor:Number(refreshed?.paid_minor||0),remainingMinor:Number(refreshed?.total_minor||0)-Number(refreshed?.paid_minor||0),status:refreshed?.status||nextStatus},201);
   }
   return fail("مسیر مالی پیدا نشد.",404);
  }


  if(path.startsWith("/api/org/wards/admissions")){
   const wardsId=session.organization_id+":wards",isWardManager=session.role==="department_manager"&&session.department_id===wardsId;
   if(!isWardManager&&session.role!=="owner")return fail("دسترسی به مدیریت بستری‌ها مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS ward_beds (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,ward_name TEXT NOT NULL,room_number TEXT NOT NULL,bed_number TEXT NOT NULL,bed_type TEXT,status TEXT NOT NULL DEFAULT 'vacant' CHECK(status IN ('vacant','occupied','maintenance')),notes TEXT,created_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,UNIQUE(organization_id,ward_name,room_number,bed_number))").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS ward_admissions (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,patient_id TEXT NOT NULL,encounter_id TEXT NOT NULL,bed_id TEXT NOT NULL,admission_status TEXT NOT NULL DEFAULT 'admitted' CHECK(admission_status IN ('admitted','discharged','cancelled')),admitted_at INTEGER NOT NULL,discharged_at INTEGER,created_by TEXT NOT NULL,updated_at INTEGER NOT NULL,FOREIGN KEY(patient_id,organization_id) REFERENCES patients(id,organization_id),FOREIGN KEY(encounter_id,organization_id) REFERENCES patient_encounters(id,organization_id),FOREIGN KEY(bed_id) REFERENCES ward_beds(id))").run();
   await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS ward_admissions_one_active_bed ON ward_admissions(organization_id,bed_id) WHERE admission_status='admitted'").run();
   await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS ward_admissions_one_active_patient ON ward_admissions(organization_id,patient_id) WHERE admission_status='admitted'").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS ward_admissions_org_status ON ward_admissions(organization_id,admission_status,admitted_at DESC)").run();
   if(path==="/api/org/wards/admissions"&&method==="GET"){
    const rows=await db.prepare("SELECT a.id,a.patient_id,a.encounter_id,a.admitted_at,b.id AS bed_id,b.ward_name,b.room_number,b.bed_number,b.bed_type,p.patient_number FROM ward_admissions a JOIN patients p ON p.id=a.patient_id AND p.organization_id=a.organization_id JOIN ward_beds b ON b.id=a.bed_id AND b.organization_id=a.organization_id WHERE a.organization_id=? AND a.admission_status='admitted' ORDER BY a.admitted_at DESC LIMIT 200").bind(session.organization_id).all();
    return json({admissions:rows.results||[]});
   }
   if(path==="/api/org/wards/admissions"&&method==="POST"){
    if(!isWardManager)return fail("فقط مدیر بخش بسترها می‌تواند بستری جدید ثبت کند.",403);
    const b=await bodyJson(request);
    if(!validText(b.patientNumber,2,40)||!validText(b.bedId,32,32)||!/^[a-f0-9]{32}$/i.test(b.bedId))return fail("شماره پرونده و بستر معتبر را انتخاب کنید.");
    const patient=await db.prepare("SELECT id,patient_number FROM patients WHERE organization_id=? AND patient_number=? AND status='active'").bind(session.organization_id,b.patientNumber.trim()).first();
    if(!patient)return fail("پرونده فعال با این شماره پیدا نشد.",404);
    const encounter=await db.prepare("SELECT id,encounter_type FROM patient_encounters WHERE organization_id=? AND patient_id=? AND status IN ('open','in_progress','waiting') ORDER BY opened_at DESC LIMIT 1").bind(session.organization_id,patient.id).first();
    if(!encounter)return fail("برای این مریض مراجعه فعال وجود ندارد؛ ابتدا پذیرش باید مراجعه را ثبت کند.",409);
    if(encounter.encounter_type==="inpatient")return fail("این مراجعه قبلاً بستری ثبت شده است.",409);
    const bed=await db.prepare("SELECT id FROM ward_beds WHERE id=? AND organization_id=? AND status='vacant'").bind(b.bedId,session.organization_id).first();
    if(!bed)return fail("بستر خالی پیدا نشد؛ فهرست بسترها را تازه کنید.",409);
    const id=randomHex(16),now=Date.now();
    const result=await db.batch([
     db.prepare("INSERT INTO ward_admissions (id,organization_id,patient_id,encounter_id,bed_id,admission_status,admitted_at,created_by,updated_at) SELECT ?,?,?,?,?, 'admitted',?,?,? WHERE EXISTS (SELECT 1 FROM patients WHERE id=? AND organization_id=? AND status='active') AND EXISTS (SELECT 1 FROM patient_encounters WHERE id=? AND organization_id=? AND patient_id=? AND status IN ('open','in_progress','waiting')) AND EXISTS (SELECT 1 FROM ward_beds WHERE id=? AND organization_id=? AND status='vacant')").bind(id,session.organization_id,patient.id,encounter.id,bed.id,now,session.user_id,now,patient.id,session.organization_id,encounter.id,session.organization_id,patient.id,bed.id,session.organization_id),
     db.prepare("UPDATE ward_beds SET status='occupied',updated_at=? WHERE id=? AND organization_id=? AND status='vacant' AND EXISTS (SELECT 1 FROM ward_admissions WHERE id=? AND organization_id=? AND admission_status='admitted')").bind(now,bed.id,session.organization_id,id,session.organization_id),
     db.prepare("UPDATE patient_encounters SET encounter_type='inpatient',status='in_progress' WHERE id=? AND organization_id=? AND patient_id=? AND status IN ('open','in_progress','waiting') AND EXISTS (SELECT 1 FROM ward_admissions WHERE id=? AND organization_id=? AND admission_status='admitted')").bind(encounter.id,session.organization_id,patient.id,id,session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'ward_admission',?,?,?,? WHERE EXISTS (SELECT 1 FROM ward_admissions WHERE id=? AND organization_id=? AND admission_status='admitted')").bind(session.organization_id,session.user_id,"patient_admitted",id,wardsId,JSON.stringify({bedId:bed.id,encounterId:encounter.id}),now,id,session.organization_id)
    ]);
    if(!result[0]?.meta?.changes||!result[1]?.meta?.changes||!result[2]?.meta?.changes)return fail("ثبت بستری کامل نشد؛ وضعیت مریض و بستر را تازه کنید.",409);
    return json({ok:true,id,patientNumber:patient.patient_number},201);
   }
   const match=path.match(/^\/api\/org\/wards\/admissions\/([a-f0-9]{32})$/i);
   if(match&&method==="PATCH"){
    if(!isWardManager)return fail("فقط مدیر بخش بسترها می‌تواند ترخیص را ثبت کند.",403);
    const now=Date.now(),id=match[1];
    const result=await db.batch([
     db.prepare("UPDATE ward_admissions SET admission_status='discharged',discharged_at=?,updated_at=? WHERE id=? AND organization_id=? AND admission_status='admitted'").bind(now,now,id,session.organization_id),
     db.prepare("UPDATE ward_beds SET status='vacant',updated_at=? WHERE organization_id=? AND id=(SELECT bed_id FROM ward_admissions WHERE id=? AND organization_id=? AND admission_status='discharged') AND status='occupied' AND NOT EXISTS (SELECT 1 FROM ward_admissions a WHERE a.organization_id=? AND a.bed_id=ward_beds.id AND a.admission_status='admitted')").bind(now,session.organization_id,id,session.organization_id,session.organization_id),
     db.prepare("UPDATE patient_encounters SET status='completed',closed_at=? WHERE organization_id=? AND id=(SELECT encounter_id FROM ward_admissions WHERE id=? AND organization_id=? AND admission_status='discharged') AND encounter_type='inpatient' AND status IN ('open','in_progress','waiting')").bind(now,session.organization_id,id,session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,created_at) SELECT ?,?,?,'ward_admission',?,?,? WHERE EXISTS (SELECT 1 FROM ward_admissions WHERE id=? AND organization_id=? AND admission_status='discharged' AND discharged_at=?)").bind(session.organization_id,session.user_id,"patient_discharged",id,wardsId,now,id,session.organization_id,now)
    ]);
    if(!result[0]?.meta?.changes)return fail("بستری فعال پیدا نشد یا قبلاً ترخیص شده است.",404);
    return json({ok:true,bedReleased:!!result[1]?.meta?.changes});
   }
   return fail("مسیر بستری‌ها پیدا نشد.",404);
  }

  if(path.startsWith("/api/org/wards/beds")){
   const wardsId=session.organization_id+":wards";
   if(!canManage&&!(session.role==="department_manager"&&session.department_id===wardsId))return fail("دسترسی به مدیریت بسترها مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS ward_beds (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,ward_name TEXT NOT NULL,room_number TEXT NOT NULL,bed_number TEXT NOT NULL,bed_type TEXT,status TEXT NOT NULL DEFAULT 'vacant' CHECK(status IN ('vacant','occupied','maintenance')),notes TEXT,created_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,UNIQUE(organization_id,ward_name,room_number,bed_number))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS ward_beds_org_status ON ward_beds(organization_id,status,ward_name)").run();
   if(path==="/api/org/wards/beds"&&method==="GET"){
    const rows=await db.prepare("SELECT id,ward_name,room_number,bed_number,bed_type,status,notes,created_at,updated_at FROM ward_beds WHERE organization_id=? ORDER BY ward_name,room_number,bed_number").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"ward_beds_list_read","ward_bed",null,session.department_id,{count:(rows.results||[]).length});
    return json({beds:rows.results||[]});
   }
   if(path==="/api/org/wards/beds"&&method==="POST"){
    const b=await bodyJson(request);
    if(!validText(b.wardName,2,100)||!validText(b.roomNumber,1,30)||!validText(b.bedNumber,1,30))return fail("نام بخش، شماره اتاق و شماره بستر را وارد کنید.");
    if(b.status!==undefined&&!["vacant","maintenance"].includes(b.status))return fail("بستر هنگام ایجاد فقط خالی یا در حالت ترمیم ثبت می‌شود.");
    const id=randomHex(16),now=Date.now();
    try{await db.batch([
     db.prepare("INSERT INTO ward_beds (id,organization_id,ward_name,room_number,bed_number,bed_type,status,notes,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(id,session.organization_id,b.wardName.trim(),b.roomNumber.trim(),b.bedNumber.trim(),validText(b.bedType,1,60)?b.bedType.trim():null,b.status||"vacant",validText(b.notes,1,300)?b.notes.trim():null,session.user_id,now,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'ward_bed',?,?,?,? WHERE EXISTS (SELECT 1 FROM ward_beds WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"ward_bed_created",id,wardsId,null,now,id,session.organization_id)
    ]);}
    catch(e){if(String(e).includes("UNIQUE"))return fail("این بستر قبلاً ثبت شده است.",409);throw e;}
    return json({ok:true,id},201);
   }
   const bedMatch=path.match(/^\/api\/org\/wards\/beds\/([a-f0-9]{32})$/i);
   if(bedMatch&&method==="PATCH"){
    const b=await bodyJson(request);
    if(!["vacant","maintenance"].includes(b.status))return fail("وضعیت اشغال فقط با ثبت بستری مریض تعیین می‌شود.");
    const changedAt=Date.now();
    const result=await db.batch([
     db.prepare("UPDATE ward_beds SET status=?,updated_at=? WHERE id=? AND organization_id=? AND NOT EXISTS (SELECT 1 FROM ward_admissions a WHERE a.bed_id=ward_beds.id AND a.organization_id=ward_beds.organization_id AND a.admission_status='admitted')").bind(b.status,changedAt,bedMatch[1],session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'ward_bed',?,?,?,? WHERE EXISTS (SELECT 1 FROM ward_beds WHERE id=? AND organization_id=? AND updated_at=? AND status=?) AND NOT EXISTS (SELECT 1 FROM ward_admissions a WHERE a.bed_id=? AND a.organization_id=? AND a.admission_status='admitted')").bind(session.organization_id,session.user_id,"ward_bed_status_changed",bedMatch[1],wardsId,JSON.stringify({status:b.status}),changedAt,bedMatch[1],session.organization_id,changedAt,b.status,bedMatch[1],session.organization_id)
    ]);
    if(!result[0]?.meta?.changes)return fail("بستر پیدا نشد، یا مریضی در آن بستری است؛ برای آزادسازی از گزینهٔ ترخیص استفاده کنید.",409);
    return json({ok:true});
   }
   return fail("مسیر بسترها پیدا نشد.",404);
  }
  if(path.startsWith("/api/org/pharmacy/")){
   const pharmacyId=session.organization_id+":pharmacy";
   if(!canManage&&!(session.role==="department_manager"&&session.department_id===pharmacyId))return fail("دسترسی به مدیریت دواخانه مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS pharmacy_items (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,department_id TEXT NOT NULL,name TEXT NOT NULL,form TEXT,unit TEXT NOT NULL,batch_number TEXT,expiry_date TEXT,quantity REAL NOT NULL DEFAULT 0,min_quantity REAL NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1,created_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS pharmacy_items_org_expiry ON pharmacy_items(organization_id,department_id,expiry_date)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS pharmacy_movements (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,item_id TEXT NOT NULL,movement_type TEXT NOT NULL CHECK(movement_type IN ('opening','in','out','adjustment')),quantity REAL NOT NULL,note TEXT,actor_user_id TEXT,created_at INTEGER NOT NULL)").run();
   if(path==="/api/org/pharmacy/summary"&&method==="GET"){
    const rowsResult=await db.prepare("SELECT id,name,form,unit,batch_number,expiry_date,quantity,min_quantity,updated_at FROM pharmacy_items WHERE organization_id=? AND department_id=? AND active=1 ORDER BY name,expiry_date").bind(session.organization_id,pharmacyId).all();
    const rows=rowsResult.results||[],today=new Date().toISOString().slice(0,10),limit=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
    const moves=await db.prepare("SELECT pm.movement_type,COALESCE(SUM(pm.quantity),0) AS units FROM pharmacy_movements pm JOIN pharmacy_items pi ON pi.id=pm.item_id AND pi.organization_id=pm.organization_id WHERE pm.organization_id=? AND pi.department_id=? AND pm.created_at>=? GROUP BY pm.movement_type").bind(session.organization_id,pharmacyId,Date.now()-30*86400000).all();
    const out=(moves.results||[]).find(x=>x.movement_type==="out");
    await audit(db,session.organization_id,session.user_id,"pharmacy_summary_read","pharmacy_item",null,session.department_id,{count:rows.length});
    return json({itemCount:rows.length,totalUnits:rows.reduce((n,x)=>n+Number(x.quantity||0),0),lowStockCount:rows.filter(x=>Number(x.quantity||0)<=Number(x.min_quantity||0)).length,expiredCount:rows.filter(x=>x.expiry_date&&x.expiry_date<today).length,expiringSoonCount:rows.filter(x=>x.expiry_date&&x.expiry_date>=today&&x.expiry_date<=limit).length,outgoingUnits:Number(out?.units||0),updatedAt:Date.now(),items:rows});
   }
   if(path==="/api/org/pharmacy/items"&&method==="GET"){
    const rows=await db.prepare("SELECT id,name,form,unit,batch_number,expiry_date,quantity,min_quantity,active,updated_at FROM pharmacy_items WHERE organization_id=? AND department_id=? ORDER BY name,expiry_date").bind(session.organization_id,pharmacyId).all();
    await audit(db,session.organization_id,session.user_id,"pharmacy_inventory_read","pharmacy_item",null,session.department_id,{count:(rows.results||[]).length});
    return json({items:rows.results||[]});
   }
   if(method!=="GET"&&!(session.role==="department_manager"&&session.department_id===pharmacyId))return fail("فقط مدیر بخش دواخانه اجازه تغییر موجودی و ثبت گردش دوا را دارد.",403);
   if(path==="/api/org/pharmacy/items"&&method==="POST"){
    const b=await bodyJson(request),quantity=Number(b.quantity??0),minimum=Number(b.minQuantity??0);
    if(!validText(b.name,2,140)||!validText(b.unit,1,30)||!Number.isFinite(quantity)||!Number.isFinite(minimum)||quantity<0||minimum<0||quantity>10000000||minimum>10000000)return fail("نام دوا، واحد و مقدار موجودی را درست وارد کنید.");
    if(b.expiryDate!==undefined&&b.expiryDate!==""&&!validDateOnly(b.expiryDate))return fail("تاریخ انقضا باید به شکل سال-ماه-روز باشد.");
    const id=randomHex(16),now=Date.now();
    const statements=[db.prepare("INSERT INTO pharmacy_items (id,organization_id,department_id,name,form,unit,batch_number,expiry_date,quantity,min_quantity,active,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,?)").bind(id,session.organization_id,pharmacyId,b.name.trim(),validText(b.form,1,80)?b.form.trim():null,b.unit.trim(),validText(b.batchNumber,1,80)?b.batchNumber.trim():null,b.expiryDate||null,quantity,minimum,session.user_id,now,now)];
    if(quantity>0)statements.push(db.prepare("INSERT INTO pharmacy_movements (id,organization_id,item_id,movement_type,quantity,note,actor_user_id,created_at) VALUES (?,?,?,'opening',?,?,?,?)").bind(randomHex(16),session.organization_id,id,quantity,"موجودی ابتدایی",session.user_id,now));
    statements.push(db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'pharmacy_item',?,?,?,? WHERE EXISTS (SELECT 1 FROM pharmacy_items WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"pharmacy_item_created",id,pharmacyId,null,now,id,session.organization_id));
    await db.batch(statements);
    return json({ok:true,id},201);
   }
   const movement=path.match(/^\/api\/org\/pharmacy\/items\/([a-f0-9]{32})\/movements$/i);
   if(movement&&method==="POST"){
    const b=await bodyJson(request),amount=Number(b.quantity);
    if(!["in","out"].includes(b.type)||!Number.isFinite(amount)||amount<=0||amount>10000000)return fail("نوع و مقدار گردش دوا معتبر نیست.");
    const item=await db.prepare("SELECT id,quantity FROM pharmacy_items WHERE id=? AND organization_id=? AND department_id=? AND active=1").bind(movement[1],session.organization_id,pharmacyId).first();
    if(!item)return fail("قلم دوا پیدا نشد.",404);
    const now=Date.now();
    const movementId=randomHex(16);
    const batch=await db.batch([
     db.prepare("UPDATE pharmacy_items SET quantity=CASE WHEN ?='in' THEN quantity+? ELSE quantity-? END,updated_at=? WHERE id=? AND organization_id=? AND department_id=? AND active=1 AND (?='in' OR quantity>=?)").bind(b.type,amount,amount,now,item.id,session.organization_id,pharmacyId,b.type,amount),
     db.prepare("INSERT INTO pharmacy_movements (id,organization_id,item_id,movement_type,quantity,note,actor_user_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()>0").bind(movementId,session.organization_id,item.id,b.type,amount,validText(b.note,1,250)?b.note.trim():null,session.user_id,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM pharmacy_movements WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"pharmacy_stock_"+b.type,"pharmacy_item",item.id,pharmacyId,JSON.stringify({quantity:amount}),now,movementId,session.organization_id)
    ]);
    if(!batch[0]?.meta?.changes)return fail("موجودی دوا تغییر کرده یا برای خروج کافی نیست؛ فهرست را تازه کنید.",409);
    const current=await db.prepare("SELECT quantity FROM pharmacy_items WHERE id=? AND organization_id=?").bind(item.id,session.organization_id).first();
    return json({ok:true,quantity:Number(current?.quantity||0)});
   }
   return fail("مسیر دواخانه پیدا نشد.",404);
  }

  if(path.startsWith("/api/org/appointments")){
   const receptionId=session.organization_id+":reception",doctorsId=session.organization_id+":doctors";
   const managerAllowed=session.role==="department_manager"&&[receptionId,doctorsId].includes(session.department_id);
   if(!canManage&&!managerAllowed)return fail("دسترسی به نوبت‌دهی مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS doctor_appointments (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,patient_id TEXT NOT NULL,doctor_name TEXT NOT NULL,scheduled_at INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','confirmed','completed','cancelled')),created_by TEXT,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,FOREIGN KEY(patient_id,organization_id) REFERENCES patients(id,organization_id))").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS doctor_appointments_org_date ON doctor_appointments(organization_id,scheduled_at,status)").run();
   if(path==="/api/org/appointments"&&method==="GET"){
    const rows=await db.prepare("SELECT a.id,a.patient_id,p.patient_number,a.doctor_name,a.scheduled_at,a.status,a.created_at FROM doctor_appointments a JOIN patients p ON p.id=a.patient_id AND p.organization_id=a.organization_id WHERE a.organization_id=? AND (?=1 OR EXISTS(SELECT 1 FROM patients px WHERE px.id=a.patient_id AND px.organization_id=a.organization_id AND ((?='reception' AND px.created_by=?) OR EXISTS(SELECT 1 FROM patient_encounters e WHERE e.organization_id=a.organization_id AND e.patient_id=a.patient_id AND e.assigned_department_id=?) OR EXISTS(SELECT 1 FROM patient_access_grants g WHERE g.organization_id=a.organization_id AND g.patient_id=a.patient_id AND g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?)))) ORDER BY a.scheduled_at DESC LIMIT 200").bind(session.organization_id,canManage?1:0,session.department_id===receptionId?"reception":"",session.user_id,session.department_id,session.user_id,Date.now()).all();
    await audit(db,session.organization_id,session.user_id,"appointments_list_read","appointment",null,session.department_id,{count:(rows.results||[]).length});
    return json({appointments:rows.results||[]});
   }
   if(path==="/api/org/appointments"&&method==="POST"){
    if(session.role!=="department_manager"||!managerAllowed)return fail("فقط پذیرش یا مدیر داکتران می‌تواند نوبت ثبت کند.",403);
    const b=await bodyJson(request),patientNumber=String(b.patientNumber||"").trim(),doctorName=String(b.doctorName||"").trim(),scheduledAt=Date.parse(b.scheduledAt);
    if(!validText(patientNumber,2,40)||!validText(doctorName,2,120)||!Number.isFinite(scheduledAt)||scheduledAt<Date.now()-60000||scheduledAt%60000!==0)return fail("شماره پرونده، نام داکتر و زمان آینده را دقیق تا دقیقه وارد کنید.");
    const timeZone=env.ORG_TIME_ZONE||"Asia/Kabul";
    const localParts=new Intl.DateTimeFormat("en-US",{timeZone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(scheduledAt));
    const dateParts=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(scheduledAt));
    const localPart=(parts,key)=>parts.find(part=>part.type===key)?.value||"";
    const weekday={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[localPart(localParts,"weekday")];
    const localTime=localPart(localParts,"hour")+":"+localPart(localParts,"minute");
    const localDate=localPart(dateParts,"year")+"-"+localPart(dateParts,"month")+"-"+localPart(dateParts,"day");
    const centralPlanExists=await db.prepare("SELECT id FROM org_resource_plans WHERE organization_id=? AND department_id=? AND resource_type='doctor' AND active=1 LIMIT 1").bind(session.organization_id,doctorsId).first();
    const scheduledDoctor=centralPlanExists
     ?await db.prepare("SELECT id FROM org_resource_plans WHERE organization_id=? AND department_id=? AND resource_type='doctor' AND resource_name=? AND active=1 AND weekday=? AND start_time<=? AND end_time>? AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?) LIMIT 1").bind(session.organization_id,doctorsId,doctorName,weekday,localTime,localTime,localDate,localDate).first()
     :await db.prepare("SELECT id FROM doctor_schedules WHERE organization_id=? AND doctor_name=? AND active=1 AND weekday=? AND start_time<=? AND end_time>? LIMIT 1").bind(session.organization_id,doctorName,weekday,localTime,localTime).first();
    if(!scheduledDoctor)return fail("این داکتر در پلان رسمی و تاریخ انتخاب‌شده برنامه فعال ندارد.",409);
    const liveDoctorState=await db.prepare("SELECT event_type FROM org_operational_events WHERE organization_id=? AND department_id=? AND resource_type='doctor' AND resource_name=? AND event_at>? AND expires_at>? ORDER BY event_at DESC LIMIT 1").bind(session.organization_id,doctorsId,doctorName,Date.now()-15*60*1000,Date.now()).first();
    if(liveDoctorState&&["absent","shift_ended","busy"].includes(liveDoctorState.event_type))return fail("بر اساس آخرین وضعیت ثبت‌شده، این داکتر فعلاً برای نوبت‌دهی در دسترس تأیید نشده است؛ لطفاً گزینهٔ دیگری انتخاب کنید یا وضعیت را با مسئول بخش بررسی نمایید.",409);
    const conflict=await db.prepare("SELECT id FROM doctor_appointments WHERE organization_id=? AND doctor_name=? AND scheduled_at=? AND status IN ('pending','confirmed') LIMIT 1").bind(session.organization_id,doctorName,scheduledAt).first();
    if(conflict)return fail("برای این داکتر در همین زمان نوبت دیگری ثبت شده است.",409);
    const patient=await db.prepare("SELECT id FROM patients WHERE organization_id=? AND patient_number=?").bind(session.organization_id,patientNumber).first();
    if(!patient)return fail("شماره پرونده در این سازمان پیدا نشد.",404);
    const allowed=await db.prepare("SELECT id FROM patients p WHERE p.id=? AND p.organization_id=? AND ((?='reception' AND p.created_by=?) OR EXISTS(SELECT 1 FROM patient_encounters e WHERE e.organization_id=p.organization_id AND e.patient_id=p.id AND e.assigned_department_id=?) OR EXISTS(SELECT 1 FROM patient_access_grants g WHERE g.organization_id=p.organization_id AND g.patient_id=p.id AND g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?))").bind(patient.id,session.organization_id,session.department_id===receptionId?"reception":"",session.user_id,session.department_id,session.user_id,Date.now()).first();
    if(!allowed)return fail("به این پرونده برای نوبت‌دهی دسترسی ندارید.",403);
    const id=randomHex(16),now=Date.now();
    let inserted;
    try{
     inserted=await db.batch([
      db.prepare("INSERT INTO doctor_appointments (id,organization_id,patient_id,doctor_name,scheduled_at,status,created_by,created_at,updated_at) SELECT ?,?,?,?,?, 'pending',?,?,? WHERE NOT EXISTS (SELECT 1 FROM doctor_appointments WHERE organization_id=? AND doctor_name=? AND scheduled_at=? AND status IN ('pending','confirmed'))").bind(id,session.organization_id,patient.id,doctorName,scheduledAt,session.user_id,now,now,session.organization_id,doctorName,scheduledAt),
      db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM doctor_appointments WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"appointment_created","appointment",id,session.department_id,JSON.stringify({scheduledAt}),now,id,session.organization_id)
     ]);
    }catch(error){if(String(error).includes("UNIQUE"))return fail("این زمان برای داکتر قبلاً رزرو شده است؛ زمان دیگری انتخاب کنید.",409);throw error;}
    if(!inserted[0]?.meta?.changes)return fail("این زمان برای داکتر قبلاً رزرو شده است؛ زمان دیگری انتخاب کنید.",409);
    return json({ok:true,id},201);
   }
   const match=path.match(/^\/api\/org\/appointments\/([a-f0-9]{32})$/i);
   if(match&&method==="PATCH"){
    const b=await bodyJson(request);
    if(!["confirmed","completed","cancelled"].includes(b.status))return fail("وضعیت نوبت معتبر نیست.");
    if(b.status==="confirmed"){
     const appointment=await db.prepare("SELECT doctor_name,scheduled_at FROM doctor_appointments WHERE id=? AND organization_id=? AND status='pending'").bind(match[1],session.organization_id).first();
     if(!appointment)return fail("نوبت در حالت انتظار پیدا نشد.",404);
     const timeZone=env.ORG_TIME_ZONE||"Asia/Kabul",scheduledDate=new Date(appointment.scheduled_at);
     const parts=new Intl.DateTimeFormat("en-US",{timeZone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(scheduledDate);
     const dateParts=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(scheduledDate);
     const part=(items,key)=>items.find(x=>x.type===key)?.value||"";
     const weekday={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6}[part(parts,"weekday")],clock=part(parts,"hour")+":"+part(parts,"minute"),day=part(dateParts,"year")+"-"+part(dateParts,"month")+"-"+part(dateParts,"day");
     const central=await db.prepare("SELECT id FROM org_resource_plans WHERE organization_id=? AND department_id=? AND resource_type='doctor' AND active=1 LIMIT 1").bind(session.organization_id,doctorsId).first();
     const eligible=central
      ?await db.prepare("SELECT id FROM org_resource_plans WHERE organization_id=? AND department_id=? AND resource_type='doctor' AND resource_name=? AND active=1 AND weekday=? AND start_time<=? AND end_time>? AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?) LIMIT 1").bind(session.organization_id,doctorsId,appointment.doctor_name,weekday,clock,clock,day,day).first()
      :await db.prepare("SELECT id FROM doctor_schedules WHERE organization_id=? AND doctor_name=? AND active=1 AND weekday=? AND start_time<=? AND end_time>? LIMIT 1").bind(session.organization_id,appointment.doctor_name,weekday,clock,clock).first();
     if(!eligible)return fail("پلان داکتر برای زمان این نوبت دیگر معتبر نیست؛ پلان را بررسی کنید.",409);
     const state=await db.prepare("SELECT event_type FROM org_operational_events WHERE organization_id=? AND department_id=? AND resource_type='doctor' AND resource_name=? AND event_type IN ('present','absent','shift_started','shift_ended','busy','available') AND event_at>? AND (expires_at IS NULL OR expires_at>?) ORDER BY event_at DESC LIMIT 1").bind(session.organization_id,doctorsId,appointment.doctor_name,Date.now()-15*60*1000,Date.now()).first();
     if(!state||!["present","shift_started","available"].includes(state.event_type))return fail("حضور و آماده‌بودن داکتر با وضعیت زنده و تازه تأیید نشده است؛ نوبت قطعی ساخته نشد.",409);
    }
    const changedAt=Date.now();
    const allowedFrom=b.status==="confirmed"?["pending"]:b.status==="completed"?["confirmed"]:["pending","confirmed"];
    const statusSlots=allowedFrom.map(()=>"?").join(",");
    const result=await db.batch([
     db.prepare("UPDATE doctor_appointments SET status=?,updated_at=? WHERE id=? AND organization_id=? AND status IN ("+statusSlots+") AND (?=1 OR EXISTS(SELECT 1 FROM patients p WHERE p.id=doctor_appointments.patient_id AND p.organization_id=doctor_appointments.organization_id AND ((?=1 AND p.created_by=?) OR EXISTS(SELECT 1 FROM patient_encounters e WHERE e.organization_id=p.organization_id AND e.patient_id=p.id AND e.assigned_department_id=?) OR EXISTS(SELECT 1 FROM patient_access_grants g WHERE g.organization_id=p.organization_id AND g.patient_id=p.id AND g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>?))))").bind(b.status,changedAt,match[1],session.organization_id,...allowedFrom,canManage?1:0,session.department_id===receptionId?1:0,session.user_id,session.department_id,session.user_id,Date.now()),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'appointment',?,?,?,? WHERE EXISTS (SELECT 1 FROM doctor_appointments WHERE id=? AND organization_id=? AND updated_at=? AND status=?)").bind(session.organization_id,session.user_id,"appointment_status_changed",match[1],session.department_id,JSON.stringify({status:b.status}),changedAt,match[1],session.organization_id,changedAt,b.status)
    ]);
    if(!result[0]?.meta?.changes)return fail("نوبت پیدا نشد.",404);
    return json({ok:true});
   }
   return fail("مسیر نوبت‌دهی پیدا نشد.",404);
  }
  if(path.startsWith("/api/org/doctors/schedule")){
   const doctorsId=session.organization_id+":doctors";
   const receptionRead=method==="GET"&&session.role==="department_manager"&&session.department_id===session.organization_id+":reception";
   if(!canManage&&!receptionRead&&!(session.role==="department_manager"&&session.department_id===doctorsId))return fail("دسترسی به برنامه داکتران مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS doctor_schedules (id TEXT PRIMARY KEY,organization_id TEXT NOT NULL,doctor_name TEXT NOT NULL,specialty TEXT,weekday INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),start_time TEXT NOT NULL,end_time TEXT NOT NULL,location TEXT,active INTEGER NOT NULL DEFAULT 1,created_by TEXT,created_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE INDEX IF NOT EXISTS doctor_schedules_org_day ON doctor_schedules(organization_id,weekday,active)").run();
   if(path==="/api/org/doctors/schedule"&&method==="GET"){
    const rows=await db.prepare("SELECT id,doctor_name,specialty,weekday,start_time,end_time,location,active FROM doctor_schedules WHERE organization_id=? ORDER BY weekday,start_time,doctor_name").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"doctor_schedule_read","doctor_schedule",null,session.department_id,{count:(rows.results||[]).length});
    const parts=new Intl.DateTimeFormat("en-US",{timeZone:env.ORG_TIME_ZONE||"Asia/Kabul",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
    const clock=Object.fromEntries(parts.map(part=>[part.type,part.value]));
    return json({schedules:rows.results||[],currentWeekday:({Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6})[clock.weekday],currentTime:clock.hour+":"+clock.minute});
   }
   if(path==="/api/org/doctors/schedule"&&method==="POST"){
    const b=await bodyJson(request),weekday=Number(b.weekday);
    if(!validText(b.doctorName,2,120)||!Number.isInteger(weekday)||weekday<0||weekday>6||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.startTime||"")||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.endTime||"")||b.endTime<=b.startTime)return fail("نام داکتر، روز و ساعت شروع/ختم را درست وارد کنید.");
    if(b.specialty!==undefined&&!validText(b.specialty,2,100))return fail("تخصص معتبر نیست.");
    const id=randomHex(16),now=Date.now();
    await db.batch([
     db.prepare("INSERT INTO doctor_schedules (id,organization_id,doctor_name,specialty,weekday,start_time,end_time,location,active,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)").bind(id,session.organization_id,b.doctorName.trim(),b.specialty?b.specialty.trim():null,weekday,b.startTime,b.endTime,b.location&&validText(b.location,1,100)?b.location.trim():null,session.user_id,now),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'doctor_schedule',?,?,?,? WHERE EXISTS (SELECT 1 FROM doctor_schedules WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"doctor_schedule_created",id,doctorsId,null,now,id,session.organization_id)
    ]);
    return json({ok:true,id},201);
   }
   const scheduleMatch=path.match(/^\/api\/org\/doctors\/schedule\/([a-f0-9]{32})$/i);
   if(scheduleMatch&&method==="PATCH"){
    const b=await bodyJson(request);
    if(typeof b.active!=="boolean")return fail("وضعیت برنامه معتبر نیست.");
    const changedAt=Date.now();
    const result=await db.batch([
     db.prepare("UPDATE doctor_schedules SET active=? WHERE id=? AND organization_id=?").bind(b.active?1:0,scheduleMatch[1],session.organization_id),
     db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'doctor_schedule',?,?,?,? WHERE EXISTS (SELECT 1 FROM doctor_schedules WHERE id=? AND organization_id=? AND active=? AND created_at<=?)").bind(session.organization_id,session.user_id,"doctor_schedule_status_changed",scheduleMatch[1],doctorsId,JSON.stringify({active:b.active}),changedAt,scheduleMatch[1],session.organization_id,b.active?1:0,changedAt)
    ]);
    if(!result[0]?.meta?.changes)return fail("برنامه پیدا نشد.",404);
    return json({ok:true});
   }
   return fail("مسیر برنامه داکتران پیدا نشد.",404);
  }
  if(path==="/api/org/inventory"&&(method==="GET"||method==="POST")){
   const logisticsId=session.organization_id+":logistics";
   if(session.role==="department_manager"&&session.department_id!==logisticsId)return fail("دسترسی شما به گدام و تدارکات مجاز نیست.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS inventory_items (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, department_id TEXT NOT NULL, sku TEXT, name TEXT NOT NULL, unit TEXT NOT NULL, quantity REAL NOT NULL DEFAULT 0, min_quantity REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS inventory_items_org_sku ON inventory_items(organization_id,sku) WHERE sku IS NOT NULL AND sku<>''").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS inventory_movements (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, item_id TEXT NOT NULL, movement_type TEXT NOT NULL, quantity REAL NOT NULL, note TEXT, actor_user_id TEXT, created_at INTEGER NOT NULL)").run();
   if(method==="GET"){
    const rows=await db.prepare("SELECT id,sku,name,unit,quantity,min_quantity,active,updated_at FROM inventory_items WHERE organization_id=? AND department_id=? ORDER BY name").bind(session.organization_id,logisticsId).all();
    const movements=await db.prepare("SELECT m.id,m.movement_type,m.quantity,m.note,m.created_at,i.name AS item_name FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id AND i.organization_id=m.organization_id WHERE m.organization_id=? ORDER BY m.created_at DESC LIMIT 30").bind(session.organization_id).all();
    await audit(db,session.organization_id,session.user_id,"inventory_read","inventory_item",null,session.department_id,{count:(rows.results||[]).length});
    return json({items:rows.results||[],movements:movements.results||[]});
   }
   if(session.role==="department_manager"&&session.department_id!==logisticsId)return fail("فقط مدیر گدام می‌تواند اقلام را ثبت کند.",403);
   if(!canManage&&session.role!=="department_manager")return fail("اجازه ثبت اقلام را ندارید.",403);
   const b=await bodyJson(request);
   if(!validText(b.name,2,120)||!validText(b.unit,1,30))return fail("نام جنس و واحد اندازه‌گیری را وارد کنید.");
   const quantity=Number(b.quantity??0),minimum=Number(b.minQuantity??0);
   if(!Number.isFinite(quantity)||!Number.isFinite(minimum)||quantity<0||minimum<0||quantity>100000000||minimum>100000000)return fail("مقدار موجودی یا حداقل موجودی معتبر نیست.");
   const id=randomHex(16),now=Date.now();
   try{
    const statements=[db.prepare("INSERT INTO inventory_items (id,organization_id,department_id,sku,name,unit,quantity,min_quantity,active,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,1,?,?,?)").bind(id,session.organization_id,logisticsId,validText(b.sku,1,50)?b.sku.trim():null,b.name.trim(),b.unit.trim(),quantity,minimum,session.user_id,now,now)];
    if(quantity>0)statements.push(db.prepare("INSERT INTO inventory_movements (id,organization_id,item_id,movement_type,quantity,note,actor_user_id,created_at) VALUES (?,?,?,'opening',?,?,?,?)").bind(randomHex(16),session.organization_id,id,quantity,"موجودی ابتدایی",session.user_id,now));
    statements.push(db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?, 'inventory_item',?,?,?,? WHERE EXISTS (SELECT 1 FROM inventory_items WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,"inventory_item_created",id,logisticsId,JSON.stringify({name:b.name.trim()}),now,id,session.organization_id));
    await db.batch(statements);
   }catch(e){if(String(e).includes("UNIQUE"))return fail("این کود قبلاً ثبت شده است.",409);throw e;}
   return json({ok:true,id},201);
  }
  if(path==="/api/org/inventory/movements"&&method==="POST"){
   const logisticsId=session.organization_id+":logistics";
   if(session.role==="department_manager"&&session.department_id!==logisticsId)return fail("دسترسی شما به گدام و تدارکات مجاز نیست.",403);
   if(!canManage&&session.role!=="department_manager")return fail("اجازه ثبت گردش اجناس را ندارید.",403);
   await db.prepare("CREATE TABLE IF NOT EXISTS inventory_items (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, department_id TEXT NOT NULL, sku TEXT, name TEXT NOT NULL, unit TEXT NOT NULL, quantity REAL NOT NULL DEFAULT 0, min_quantity REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)").run();
   await db.prepare("CREATE TABLE IF NOT EXISTS inventory_movements (id TEXT PRIMARY KEY, organization_id TEXT NOT NULL, item_id TEXT NOT NULL, movement_type TEXT NOT NULL, quantity REAL NOT NULL, note TEXT, actor_user_id TEXT, created_at INTEGER NOT NULL)").run();
   const b=await bodyJson(request),amount=Number(b.quantity);
   if(!validText(b.itemId,1,80)||!["in","out"].includes(b.type)||!Number.isFinite(amount)||amount<=0||amount>100000000)return fail("جنس، نوع گردش و مقدار معتبر را وارد کنید.");
   const item=await db.prepare("SELECT id,quantity,name FROM inventory_items WHERE id=? AND organization_id=? AND department_id=? AND active=1").bind(b.itemId,session.organization_id,logisticsId).first();
   if(!item)return fail("جنس پیدا نشد.",404);
   const now=Date.now();
   const movementId=randomHex(16);
   const batch=await db.batch([
    db.prepare("UPDATE inventory_items SET quantity=CASE WHEN ?='in' THEN quantity+? ELSE quantity-? END,updated_at=? WHERE id=? AND organization_id=? AND department_id=? AND active=1 AND (?='in' OR quantity>=?)").bind(b.type,amount,amount,now,item.id,session.organization_id,logisticsId,b.type,amount),
    db.prepare("INSERT INTO inventory_movements (id,organization_id,item_id,movement_type,quantity,note,actor_user_id,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()>0").bind(movementId,session.organization_id,item.id,b.type,amount,validText(b.note,1,250)?b.note.trim():null,session.user_id,now),
    db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM inventory_movements WHERE id=? AND organization_id=?)").bind(session.organization_id,session.user_id,b.type==="in"?"inventory_stock_in":"inventory_stock_out","inventory_item",item.id,logisticsId,JSON.stringify({quantity:amount}),now,movementId,session.organization_id)
   ]);
   if(!batch[0]?.meta?.changes)return fail("موجودی تغییر کرده یا برای خروج کافی نیست؛ فهرست را تازه کنید.",409);
   const current=await db.prepare("SELECT quantity FROM inventory_items WHERE id=? AND organization_id=?").bind(item.id,session.organization_id).first();
   return json({ok:true,quantity:Number(current?.quantity||0)});
  }

  return fail("مسیر درخواستی سازمانی پیدا نشد.",404);
 }catch(_error){return fail("در پردازش درخواست سازمانی خطای داخلی رخ داد. لطفاً دوباره کوشش کنید.",500);}
}
