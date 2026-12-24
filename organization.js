const COOKIE = "hy_org_session";
const SESSION_SECONDS = 8 * 60 * 60;
const PBKDF2_ITERATIONS = 310000;
const DEPARTMENTS = [
  ["finance","مالی"],["information","معلومات"],["pharmacy","دواخانه"],
  ["logistics","لوجستیک و گدام"],["hr","منابع بشری"],["laboratory","لابراتوار"],
  ["radiology","رادیولوژی"],["reception","پذیرش"],["nursing","پرستاری"],
  ["wards","بخش‌های بستر"],["doctors","داکتران و نوبت‌دهی"],["equipment","تجهیزات"],
  ["general_services","خدمات عمومی"],["public_relations","روابط عمومی"]
];
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const fail = (message,status=400) => json({error:message},status);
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
function cookieValue(req){const x=(req.headers.get("cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(COOKIE+"="));return x?decodeURIComponent(x.slice(COOKIE.length+1)):"";}
function cookieHeader(value,maxAge=SESSION_SECONDS){return COOKIE+"="+encodeURIComponent(value)+"; Path=/api/org; HttpOnly; Secure; SameSite=Strict; Max-Age="+maxAge;}
function sameOrigin(req){const origin=req.headers.get("origin");if(!origin)return false;try{return new URL(origin).origin===new URL(req.url).origin;}catch{return false;}}
async function bodyJson(req){if(!req.headers.get("content-type")?.includes("application/json"))throw new Error("نوع درخواست معتبر نیست.");return await req.json();}
function validText(v,min,max){return typeof v==="string"&&v.trim().length>=min&&v.trim().length<=max;}
async function audit(db,org,actor,action,targetType=null,targetId=null,dept=null,details=null){
 await db.prepare("INSERT INTO audit_logs (organization_id,actor_user_id,action,target_type,target_id,department_id,details_json,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(org,actor,action,targetType,targetId,dept,details?JSON.stringify(details):null,Date.now()).run();
}
async function getSession(req,env){
 const token=cookieValue(req);if(!token||!env.ORG_DB)return null;
 return await env.ORG_DB.prepare("SELECT s.id_hash,s.user_id,s.organization_id,u.username,u.display_name,u.role,u.department_id,u.active,u.must_change_password,o.name AS organization_name,o.status AS organization_status FROM management_sessions s JOIN users u ON u.id=s.user_id JOIN organizations o ON o.id=s.organization_id WHERE s.id_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.active=1 AND o.status='active' LIMIT 1").bind(await sha256(token),Date.now()).first();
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
   if(!safeEqual(b.bootstrapSecret,env.ORG_BOOTSTRAP_SECRET))return fail("کلید راه‌اندازی نادرست است.",403);
   if(!validText(b.username,3,50)||!validText(b.displayName,2,100)||!validText(b.password,12,128))return fail("نام کاربری، نام نمایشی یا رمز عبور معتبر نیست؛ رمز باید حداقل ۱۲ حرف باشد.");
   const exists=await db.prepare("SELECT id FROM users WHERE organization_id=? LIMIT 1").bind(env.ORG_ID).first();
   if(exists)return fail("حساب مالک قبلاً ساخته شده؛ راه‌اندازی دوباره مجاز نیست.",409);
   const now=Date.now(),salt=randomHex(16),hash=await passwordHash(b.password,salt),userId=randomHex(16);
   await db.prepare("INSERT INTO organizations (id,name,status,created_at) VALUES (?,?, 'active',?) ON CONFLICT(id) DO NOTHING").bind(env.ORG_ID,env.ORG_NAME,now).run();
   const org=await db.prepare("SELECT status FROM organizations WHERE id=?").bind(env.ORG_ID).first();
   if(!org||org.status!=="active")return fail("وضعیت سازمان اجازه راه‌اندازی نمی‌دهد.",403);
   const statements=DEPARTMENTS.map(([code,name])=>db.prepare("INSERT INTO departments (id,organization_id,code,name,active) VALUES (?,?,?,?,1) ON CONFLICT(organization_id,code) DO NOTHING").bind(env.ORG_ID+":"+code,env.ORG_ID,code,name));
   statements.push(db.prepare("INSERT INTO users (id,organization_id,username,display_name,role,department_id,password_hash,password_salt,password_iterations,active,must_change_password,created_at,updated_at) VALUES (?,?,?,?, 'owner',NULL,?,?,?,1,0,?,?)").bind(userId,env.ORG_ID,b.username.trim().toLowerCase(),b.displayName.trim(),hash,salt,PBKDF2_ITERATIONS,now,now));
   await db.batch(statements);
   await audit(db,env.ORG_ID,userId,"bootstrap_owner_created","user",userId);
   return json({ok:true,message:"حساب مالک ساخته شد. اکنون از مسیر ورود سازمانی وارد شوید."},201);
  }
  if(path==="/api/org/login"&&method==="POST"){
   const b=await bodyJson(request);
   if(!validText(b.username,1,50)||!validText(b.password,1,128))return fail("شناسه یا رمز عبور نادرست است.",401);
   const u=await db.prepare("SELECT id,organization_id,username,password_hash,password_salt,password_iterations,active FROM users WHERE organization_id=? AND username=? LIMIT 1").bind(env.ORG_ID||"habib-yar",b.username.trim().toLowerCase()).first();
   if(!u||!u.active)return fail("شناسه یا رمز عبور نادرست است.",401);
   const candidate=await passwordHash(b.password,u.password_salt,u.password_iterations);
   if(!safeEqual(candidate,u.password_hash))return fail("شناسه یا رمز عبور نادرست است.",401);
   const token=randomHex(32),now=Date.now(),expires=now+SESSION_SECONDS*1000;
   await db.prepare("INSERT INTO management_sessions (id_hash,user_id,organization_id,created_at,expires_at,user_agent) VALUES (?,?,?,?,?,?)").bind(await sha256(token),u.id,u.organization_id,now,expires,(request.headers.get("user-agent")||"").slice(0,300)).run();
   await db.prepare("UPDATE users SET last_login_at=? WHERE id=?").bind(now,u.id).run();
   await audit(db,u.organization_id,u.id,"login","session",null);
   return json({ok:true},200,{"set-cookie":cookieHeader(token)});
  }
  if(path==="/api/org/session"&&method==="GET"){
   const s=await getSession(request,env);if(!s)return json({authenticated:false},401);
   return json({authenticated:true,user:{id:s.user_id,username:s.username,displayName:s.display_name,role:s.role,departmentId:s.department_id,mustChangePassword:!!s.must_change_password},organization:{id:s.organization_id,name:s.organization_name}});
  }
  if(path==="/api/org/logout"&&method==="POST"){
   const token=cookieValue(request);if(token)await db.prepare("UPDATE management_sessions SET revoked_at=? WHERE id_hash=? AND revoked_at IS NULL").bind(Date.now(),await sha256(token)).run();
   return json({ok:true},200,{"set-cookie":cookieHeader("",0)});
  }
  const session=await getSession(request,env);if(!session)return fail("برای این کار باید وارد پنل سازمانی شوید.",401);
  if(path==="/api/org/change-password"&&method==="POST"){
   const b=await bodyJson(request);
   if(!validText(b.currentPassword,1,128)||!validText(b.newPassword,12,128))return fail("رمز فعلی را وارد کنید و رمز تازه حداقل ۱۲ حرف داشته باشد.");
   const current=await db.prepare("SELECT password_hash,password_salt,password_iterations FROM users WHERE id=? AND organization_id=? AND active=1").bind(session.user_id,session.organization_id).first();
   if(!current||!safeEqual(await passwordHash(b.currentPassword,current.password_salt,current.password_iterations),current.password_hash))return fail("رمز فعلی درست نیست.",401);
   const salt=randomHex(16),hash=await passwordHash(b.newPassword,salt),now=Date.now();
   await db.prepare("UPDATE users SET password_hash=?,password_salt=?,password_iterations=?,must_change_password=0,updated_at=? WHERE id=?").bind(hash,salt,PBKDF2_ITERATIONS,now,session.user_id).run();
   await db.prepare("UPDATE management_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(now,session.user_id).run();
   await audit(db,session.organization_id,session.user_id,"password_changed","user",session.user_id);
   return json({ok:true,message:"رمز تغییر کرد؛ لطفاً دوباره وارد شوید."},200,{"set-cookie":cookieHeader("",0)});
  }
  const canManage=session.role==="owner"||session.role==="general_manager";
  if(path==="/api/org/departments"&&method==="GET"){
   const rows=await db.prepare("SELECT id,code,name FROM departments WHERE organization_id=? AND active=1 ORDER BY name").bind(session.organization_id).all();
   return json({departments:rows.results||[]});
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
    await db.prepare("INSERT INTO users (id,organization_id,username,display_name,role,department_id,password_hash,password_salt,password_iterations,active,must_change_password,created_by,created_at,updated_at) VALUES (?,?,?,?, 'department_manager',?,?,?,?,1,1,?,?,?)").bind(id,session.organization_id,b.username.trim().toLowerCase(),b.displayName.trim(),b.departmentId,hash,salt,PBKDF2_ITERATIONS,session.user_id,now,now).run();
   }catch(e){if(String(e).includes("UNIQUE"))return fail("این شناسه قبلاً استفاده شده است.",409);throw e;}
   await audit(db,session.organization_id,session.user_id,"department_manager_created","user",id,b.departmentId);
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
   const sets=[],vals=[];
   if(b.active!==undefined){sets.push("active=?");vals.push(b.active?1:0);}
   if(b.displayName!==undefined){sets.push("display_name=?");vals.push(b.displayName.trim());}
   if(b.password!==undefined){const salt=randomHex(16),hash=await passwordHash(b.password,salt);sets.push("password_hash=?","password_salt=?","password_iterations=?","must_change_password=1");vals.push(hash,salt,PBKDF2_ITERATIONS);}
   if(!sets.length)return fail("هیچ تغییری فرستاده نشده است.");
   sets.push("updated_at=?");vals.push(Date.now(),id,session.organization_id);
   await db.prepare("UPDATE users SET "+sets.join(",")+" WHERE id=? AND organization_id=?").bind(...vals).run();
   if(b.active===false||b.password!==undefined)await db.prepare("UPDATE management_sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").bind(Date.now(),id).run();
   await audit(db,session.organization_id,session.user_id,"department_manager_updated","user",id,target.department_id,{active:b.active,passwordChanged:b.password!==undefined,displayNameChanged:b.displayName!==undefined});
   return json({ok:true});
  }
  return fail("مسیر درخواستی سازمانی پیدا نشد.",404);
 }catch(error){return fail("در پردازش درخواست سازمانی خطا رخ داد: "+String(error?.message||error).slice(0,180),500);}
}
