import { handleOrganizationRequest } from "./organization.js";
const ORG_BOOTSTRAP_HTML = "<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<meta name=\"robots\" content=\"noindex,nofollow\">\n<title>راه‌اندازی حساب مالک | حبیب‌یار</title>\n<style>\n*{box-sizing:border-box}body{margin:0;padding:20px;background:#f2f7f6;color:#183c37;font-family:Tahoma,Arial,sans-serif}\nmain{max-width:520px;margin:7vh auto;background:#fff;border:1px solid #e0ebe6;border-radius:18px;padding:22px;box-shadow:0 12px 35px #1b514410}\nh1{font-size:20px;margin:0 0 8px}p{font-size:13px;line-height:1.9;color:#607b73}\nlabel{display:block;font-size:12px;margin:13px 0 6px}\ninput{width:100%;padding:12px;border:1px solid #d7e5df;border-radius:10px;font:inherit;font-size:14px}\nbutton{width:100%;margin-top:18px;padding:13px;border:0;border-radius:10px;background:#0f766e;color:white;font:inherit;font-weight:bold}\nbutton:disabled{opacity:.6}#status{min-height:26px;margin-top:12px;font-size:13px}\n.warning{background:#fff8e7;border:1px solid #f0dfb2;padding:10px;border-radius:10px}\n</style>\n</head>\n<body>\n<main>\n<h1>ساخت اولین حساب مالک</h1>\n<p>این صفحه فقط برای راه‌اندازی اولیه محیط آزمایشی است. کلید راه‌اندازی و رمز مالک را با هیچ‌کس شریک نسازید.</p>\n<p class=\"warning\">رمز مالک باید حداقل ۱۲ حرف باشد. آن را در جای امن نگه‌دارید؛ پس از ساخت حساب، راه‌اندازی دوباره ممکن نیست.</p>\n<form id=\"bootstrap-form\">\n<label for=\"secret\">کلید محرمانه راه‌اندازی</label>\n<input id=\"secret\" type=\"password\" autocomplete=\"off\" required>\n<label for=\"username\">شناسه کاربری مالک (انگلیسی)</label>\n<input id=\"username\" minlength=\"3\" maxlength=\"50\" autocomplete=\"username\" required>\n<label for=\"displayName\">نام نمایشی مالک</label>\n<input id=\"displayName\" minlength=\"2\" maxlength=\"100\" autocomplete=\"name\" required>\n<label for=\"password\">رمز عبور مالک (حداقل ۱۲ حرف)</label>\n<input id=\"password\" type=\"password\" minlength=\"12\" maxlength=\"128\" autocomplete=\"new-password\" required>\n<label for=\"confirm\">تکرار رمز عبور</label>\n<input id=\"confirm\" type=\"password\" minlength=\"12\" maxlength=\"128\" autocomplete=\"new-password\" required>\n<button id=\"submit\" type=\"submit\">ساخت حساب مالک</button>\n</form>\n<p id=\"status\" role=\"status\" aria-live=\"polite\"></p>\n</main>\n<script>\n(function(){\nconst form=document.getElementById(\"bootstrap-form\");\nconst status=document.getElementById(\"status\");\nconst button=document.getElementById(\"submit\");\nlet completed=false;\nform.addEventListener(\"submit\",async function(event){\nevent.preventDefault();\nconst secret=document.getElementById(\"secret\").value;\nconst username=document.getElementById(\"username\").value.trim();\nconst displayName=document.getElementById(\"displayName\").value.trim();\nconst password=document.getElementById(\"password\").value;\nconst confirm=document.getElementById(\"confirm\").value;\nif(password!==confirm){status.textContent=\"رمز عبور و تکرار آن یکسان نیست.\";return;}\nbutton.disabled=true;status.textContent=\"در حال ساخت حساب مالک…\";\ntry{\nconst response=await fetch(\"/api/org/bootstrap\",{method:\"POST\",credentials:\"same-origin\",headers:{\"content-type\":\"application/json\"},body:JSON.stringify({bootstrapSecret:secret,username:username,displayName:displayName,password:password})});\nconst data=await response.json().catch(function(){return {};});\nif(!response.ok)throw new Error(data.error||\"ساخت حساب انجام نشد.\");\ncompleted=true;form.reset();status.textContent=\"حساب مالک با موفقیت ساخته شد. حالا به صفحه اصلی برگردید و از بخش ورود سازمانی وارد شوید.\";\n}catch(error){status.textContent=error.message||\"خطایی رخ داد.\";}\nfinally{if(!completed)button.disabled=false;}\n});\n})();\n</script>\n</body>\n</html>";
const INDEX_HTML = "<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <meta name=\"theme-color\" content=\"#0f766e\">\n  <meta name=\"description\" content=\"پاسخ‌گویی هوشمند به پرسش‌های مراجعین؛ معلومات خدمات و راه‌های ارتباط با شفاخانه بین‌المللی حبیب یار\">\n  <title>دستیار هوشمند | شفاخانه بین‌المللی حبیب یار</title>\n  <link rel=\"stylesheet\" href=\"/styles.css\">\n</head>\n<body>\n  <main class=\"shell\">\n    <header class=\"topbar\">\n      <div class=\"brand\"><h1>دستیار هوش مصنوعی شفاخانه بین‌المللی حبیب یار</h1></div>\n      <div class=\"quick-menu-wrap\">\n        <button type=\"button\" id=\"quick-menu-button\" class=\"quick-menu-button\" aria-label=\"ورود به بخش سازمانی\" aria-expanded=\"false\" aria-controls=\"quick-menu\"><span></span><span></span></button>\n        <div id=\"quick-menu\" class=\"quick-menu\" hidden><button type=\"button\" class=\"quick-menu-item\" id=\"open-org-login\">ورود به بخش سازمانی</button></div>\n      </div>\n    </header>\n\n    <section id=\"license-panel\" class=\"license-panel\" hidden>\n      <strong>فعال‌سازی مجوز استفاده</strong>\n      <p>کلید مجوزی را که از ارائه‌دهنده دریافت کرده‌اید وارد کنید.</p>\n      <form id=\"license-form\" class=\"license-form\">\n        <input id=\"license-key\" type=\"text\" autocomplete=\"off\" placeholder=\"کلید فعال‌سازی\">\n        <button type=\"submit\">فعال‌سازی</button>\n      </form>\n      <p id=\"license-message\" role=\"status\"></p>\n    </section>\n\n    \n    <div id=\"public-view\">\n<section class=\"chat-card\" aria-label=\"گفتگو با دستیار\">\n      </div>\n      <div id=\"messages\" class=\"messages\" aria-live=\"polite\">\n        <div class=\"message assistant\">\n          سلام! من دستیار هوش مصنوعی شفاخانه بین‌المللی حبیب یار هستم. 🌿<br>\n          پرسش خود را بنویسید؛ درباره خدمات، داکتران و نوبت‌گیری راهنمایی‌تان می‌کنم.\n        </div>\n      </div>\n      <div class=\"quick-actions\" id=\"suggestions\" aria-label=\"پرسش‌های پیشنهادی\">\n        <button type=\"button\" data-question=\"چه بخش‌ها و تخصص‌هایی در شفاخانه فعال است؟\"><span>✚</span> خدمات و بخش‌ها</button>\n        <button type=\"button\" data-question=\"ساعات کاری شفاخانه چیست و کدام خدمات شبانه‌روزی فعال است؟\"><span>◷</span> ساعات کاری</button>\n        <button type=\"button\" data-question=\"برای گرفتن نوبت ویزیت داکتران چگونه اقدام کنم؟\"><span>▦</span> گرفتن نوبت</button>\n        <button type=\"button\" data-question=\"آدرس شفاخانه و شماره‌های تماس چیست؟\"><span>⌖</span> آدرس و تماس</button>\n      </div>\n      <form id=\"chat-form\" class=\"composer\">\n        <input id=\"prompt\" type=\"text\" maxlength=\"1800\" autocomplete=\"off\"\n          placeholder=\"پیام خود را بنویسید...\" aria-label=\"پیام شما\">\n        <button id=\"send\" type=\"submit\" aria-label=\"ارسال پیام\">ارسال</button>\n      </form>\n      <p class=\"privacy\">لطفاً نام، شماره تماس، اسناد یا جزئیات صحی شخصی را وارد نکنید.</p>\n    </section>\n\n\n    </div>\n    <section id=\"organization-login\" class=\"organization-login\" hidden aria-labelledby=\"org-login-title\">\n      <div class=\"login-card\">\n        <h2 id=\"org-login-title\">ورود به بخش سازمانی</h2>\n        <p>برای ادامه، شناسه و رمز عبور خود را وارد کنید.</p>\n        <form id=\"org-login-form\">\n          <label for=\"org-user\">شناسه کاربری</label><input id=\"org-user\" name=\"username\" autocomplete=\"username\" required>\n          <label for=\"org-pass\">رمز عبور</label><input id=\"org-pass\" name=\"password\" type=\"password\" autocomplete=\"current-password\" required>\n          <button type=\"submit\" id=\"org-login-submit\">ورود</button>\n          <p id=\"org-login-message\" role=\"status\"></p>\n          <button type=\"button\" id=\"org-login-cancel\" class=\"login-cancel\">بازگشت به گفتگو</button>\n        </form>\n      </div>\n    </section>\n    <section id=\"organization-view\" class=\"organization-view\" hidden>\n      <div class=\"org-heading\"><div><h2>بخش سازمانی شفاخانه</h2><p>برای دیدن هر بخش، روی گزینه آن کلیک کنید.</p></div><span class=\"demo-tag\">نمونهٔ نمایشی</span><button type=\"button\" id=\"org-logout\" style=\"border:0;border-radius:9px;padding:8px 12px;background:#fff0ed;color:#a33b32;font:inherit;font-size:11px;font-weight:700;cursor:pointer\">خروج</button></div>\n      <div class=\"org-notice\"><strong>یادآوری:</strong> این بخش برای نمایش ساختار پیشنهادی است؛ هنوز به سیستم واقعی شفاخانه وصل نیست و اطلاعات آن ثبت یا ذخیره نمی‌شود.</div>\n      <div class=\"org-grid\">\n        <button class=\"org-module\" data-module=\"پذیرش و ثبت مراجعین\" data-detail=\"ثبت ورود مراجعین، تشکیل دوسیه اولیه و راهنمایی به بخش مربوط.\"><span>▣</span><strong>پذیرش و ثبت مراجعین</strong><small>ورود، ثبت و راهنمایی مراجعین</small></button>\n        <button class=\"org-module\" data-module=\"بسترها و اتاق‌های مریضان\" data-detail=\"نمایش اتاق‌ها، بسترهای خالی و اشغال‌شده، انتقال مریضان و وضعیت عمومی بسترها.\"><span>▤</span><strong>بسترها و اتاق‌های مریضان</strong><small>وضعیت بسترها و اتاق‌ها</small></button>\n        <button class=\"org-module\" data-module=\"پرستاری و مراقبت\" data-detail=\"ثبت و پیگیری مراقبت‌های پرستاری و هماهنگی شیفت‌ها؛ اطلاعات صحی واقعی فقط با مجوز و سیستم امن.\"><span>✚</span><strong>پرستاری و مراقبت</strong><small>مراقبت و تنظیم شیفت‌ها</small></button>\n        <button class=\"org-module\" data-module=\"دواخانه\" data-detail=\"مدیریت ادویه، نسخه‌های تأییدشده، موجودی، تاریخ انقضا و تحویل دوا.\"><span>⚕</span><strong>دواخانه</strong><small>ادویه، موجودی و تاریخ انقضا</small></button>\n        <button class=\"org-module\" data-module=\"داکتران و نوبت‌دهی\" data-detail=\"فهرست داکتران، برنامه حضور، تخصص‌ها و درخواست یا تنظیم نوبت.\"><span>◷</span><strong>داکتران و نوبت‌دهی</strong><small>برنامه داکتران و نوبت‌ها</small></button>\n        <button class=\"org-module\" data-module=\"لابراتوار\" data-detail=\"درخواست آزمایش، نمونه‌گیری و پیگیری نتایج؛ اتصال واقعی نیازمند تأیید و امنیت تخصصی است.\"><span>⚗</span><strong>لابراتوار</strong><small>درخواست‌ها و نتایج آزمایش</small></button>\n        <button class=\"org-module\" data-module=\"رادیولوژی و تصویربرداری\" data-detail=\"مدیریت درخواست‌ها و گزارش تصویربرداری و هماهنگی نوبت‌ها.\"><span>▧</span><strong>رادیولوژی و تصویربرداری</strong><small>سونوگرافی، عکس و تصویربرداری</small></button>\n        <button class=\"org-module\" data-module=\"مالی و حسابداری\" data-detail=\"ثبت درآمد، مصارف، صندوق، حساب‌ها و گزارش‌های مالی با سطح دسترسی مشخص.\"><span>＄</span><strong>مالی و حسابداری</strong><small>درآمد، مصارف و گزارش‌ها</small></button>\n        <button class=\"org-module\" data-module=\"گدام و تدارکات\" data-detail=\"ثبت اقلام، ورود و خروج اجناس، حداقل موجودی و درخواست خرید.\"><span>▦</span><strong>گدام و تدارکات</strong><small>موجودی و درخواست خرید</small></button>\n        <button class=\"org-module\" data-module=\"منابع بشری و کارمندان\" data-detail=\"تشکیلات، معلومات کاری، حاضری، رخصتی و تنظیم شیفت کارمندان.\"><span>♙</span><strong>منابع بشری و کارمندان</strong><small>کارمندان، حاضری و رخصتی</small></button>\n        <button class=\"org-module\" data-module=\"خدمات و روابط عمومی\" data-detail=\"معلومات خدمات، داکتران، ساعات کاری، تماس‌ها و اطلاعیه‌های شفاخانه.\"><span>◎</span><strong>خدمات و روابط عمومی</strong><small>معلومات و ارتباط با مراجعین</small></button>\n        <button class=\"org-module\" data-module=\"تجهیزات و تأسیسات\" data-detail=\"ثبت تجهیزات، درخواست ترمیم، نگهداری و پیگیری امور تأسیساتی.\"><span>⚙</span><strong>تجهیزات و تأسیسات</strong><small>تجهیزات، ترمیم و نگهداری</small></button>\n        <button class=\"org-module\" data-module=\"خدمات عمومی و تنظیف\" data-detail=\"هماهنگی تنظیف، لباس‌شویی، آشپزخانه و خدمات پشتیبانی شفاخانه.\"><span>⌂</span><strong>خدمات عمومی و تنظیف</strong><small>لباس‌شویی و خدمات پشتیبانی</small></button>\n        <button class=\"org-module\" data-module=\"مدیریت عمومی و گزارش‌ها\" data-detail=\"نمای کلی فعالیت بخش‌ها، شاخص‌های مدیریتی و گزارش‌های دوره‌ای.\"><span>▥</span><strong>مدیریت عمومی و گزارش‌ها</strong><small>نظارت و گزارش‌دهی</small></button>\n      </div>\n      <div id=\"module-detail\" class=\"module-detail\" aria-live=\"polite\"><strong>یک بخش را انتخاب کنید</strong><p>توضیحات آن بخش در این قسمت نمایش داده می‌شود.</p></div>\n    </section>\n\n  </main>\n  <script src=\"/app.js\"></script>\n  <script src=\"/org-ui.js\"></script>\n</body>\n</html>\n";
const STYLES_CSS = "@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap');\n:root{font-family:\"Vazirmatn\",Tahoma,sans-serif;color:#163330;background:#f2f7f6;font-synthesis:none}\n*{box-sizing:border-box}\nbody{margin:0;min-height:100vh;background:radial-gradient(circle at 85% 5%,#d9f1e9 0,transparent 32%),#f3f7f6}\n.shell{width:min(900px,100%);margin:0 auto;padding:24px 20px 34px}\n.topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 2px 24px}\n.brand{display:flex;align-items:center;gap:12px}\n.logo,.avatar{display:grid;place-items:center;background:#0f766e;color:white;border-radius:16px;width:48px;height:48px;font-size:27px;box-shadow:0 8px 20px #0f766e25}\nh1,h2,p{margin:0}\n.brand h1{font-size:18px;font-weight:800}\n.brand p{font-size:12px;color:#6a817d;margin-top:3px}\n.demo-tag{font-size:11px;font-weight:700;color:#0d7168;background:#d9f2eb;padding:7px 12px;border-radius:30px}\n.intro{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:30px;border-radius:24px;background:linear-gradient(120deg,#0d655f,#13877b);color:white;box-shadow:0 18px 40px #0d655f22}\n.eyebrow{font-size:12px;color:#b9eee1}\n.intro h2{font-size:clamp(22px,4vw,32px);margin:9px 0}\n.intro p{font-size:14px;color:#d9f4ed;line-height:1.9}\n.medical-mark{width:90px;height:90px;flex:none;border:1px solid #ffffff55;border-radius:26px;display:grid;place-items:center;font-size:55px;color:#d9fff4;background:#ffffff12}\n.license-panel{margin:18px 0;padding:16px;border:1px solid #cde9df;background:#fff;border-radius:16px;color:#244943;font-size:13px;line-height:1.8}\n.license-panel p{margin-top:6px;color:#66817a;font-size:12px}\n.license-form{display:flex;gap:8px;margin-top:10px}\n.license-form input{min-width:0;flex:1;border:1px solid #dce8e4;border-radius:10px;padding:11px;font:inherit}\n.license-form button{border:0;border-radius:10px;background:#0f766e;color:white;padding:0 16px;font:inherit}\n#license-message{min-height:18px}\n@media(max-width:560px){.license-form{flex-direction:column}.license-form button{padding:11px}}\n.notice{margin:18px 0;padding:13px 16px;border:1px solid #f0d8a2;background:#fff9e9;color:#73571d;border-radius:14px;font-size:12px;line-height:1.9}\n.chat-card{background:#fff;border:1px solid #e3ece9;border-radius:22px;overflow:hidden;box-shadow:0 14px 45px #1b51440d}\n.chat-heading{display:flex;align-items:center;gap:12px;padding:18px 20px;border-bottom:1px solid #edf2f0}\n.avatar{width:42px;height:42px;border-radius:14px;font-size:22px}\n.chat-heading h2{font-size:14px}\n.chat-heading p{font-size:11px;color:#78908a;margin-top:4px}\n.online-dot{display:inline-block;width:7px;height:7px;background:#20ad78;border-radius:50%;margin-left:4px}\n.messages{height:330px;overflow:auto;padding:20px;display:flex;flex-direction:column;gap:12px;background:#fcfefd}\n.message{max-width:86%;padding:12px 15px;border-radius:16px;font-size:13px;line-height:2;white-space:pre-wrap;overflow-wrap:anywhere}\n.message.assistant{align-self:flex-start;background:#eaf5f1;color:#244943;border-bottom-right-radius:5px}\n.message.user{align-self:flex-end;background:#0f766e;color:#fff;border-bottom-left-radius:5px}\n.message.error{background:#fff0ed;color:#8e3427}\n.typing{color:#66817a;font-size:12px;padding:4px 10px}\n.suggestions{display:flex;gap:8px;flex-wrap:wrap;padding:12px 18px 4px}\n.suggestions button{font:inherit;font-size:11px;color:#0e7168;background:#f1faf7;border:1px solid #cde9df;border-radius:30px;padding:8px 12px;cursor:pointer}\n.composer{display:flex;gap:9px;padding:14px 18px 8px}\n.composer input{min-width:0;flex:1;border:1px solid #dce8e4;border-radius:13px;padding:13px 14px;font:inherit;font-size:13px;outline:none}\n.composer input:focus{border-color:#159487;box-shadow:0 0 0 3px #15948716}\n.composer button{border:0;border-radius:13px;background:#0f766e;color:white;font:inherit;font-size:13px;font-weight:700;padding:0 22px;cursor:pointer}\n.composer button:disabled{opacity:.55;cursor:wait}\n.privacy{text-align:center;color:#91a19d;font-size:10px;padding:4px 12px 16px}\nfooter{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#8a9c97;font-size:10px;padding:18px 4px}\n@media(max-width:560px){.shell{padding:12px 12px 24px}.topbar{padding-bottom:16px}.brand h1{font-size:15px}.intro{padding:23px 19px;border-radius:19px}.medical-mark{width:62px;height:62px;border-radius:18px;font-size:38px}.messages{height:48vh;min-height:280px}.message{max-width:94%}footer{flex-direction:column}}\n.services-section{margin:26px 0 18px}.section-heading{display:flex;justify-content:space-between;align-items:end;gap:12px;margin-bottom:14px}.eyebrow-dark{font-size:11px;color:#0f8276;font-weight:800}.section-heading h2{font-size:19px;margin-top:5px;color:#183c37}.section-note{font-size:11px;color:#6d8981;background:#e5f2ed;padding:6px 10px;border-radius:20px;white-space:nowrap}.service-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}.service-tile{display:flex;flex-direction:column;align-items:flex-start;text-align:right;gap:7px;min-height:145px;padding:16px 14px;background:#fff;border:1px solid #e0ebe6;border-radius:17px;box-shadow:0 7px 22px #1b514408;cursor:pointer;font:inherit;transition:transform .18s,border-color .18s}.service-tile:hover{transform:translateY(-2px);border-color:#9bcfc0}.tile-icon{display:grid;place-items:center;width:35px;height:35px;border-radius:11px;background:#e8f5f0;color:#0e766b;font-size:21px}.service-tile strong{font-size:13px;color:#20443d}.service-tile small{font-size:11px;line-height:1.8;color:#78908a}.contact-strip{display:flex;justify-content:space-between;align-items:center;gap:16px;margin:18px 0 22px;padding:16px 18px;background:#e6f2ee;border:1px solid #d2e8df;border-radius:16px}.contact-strip>div:first-child{display:flex;flex-direction:column;gap:4px}.contact-strip strong{font-size:13px;color:#21463e}.contact-strip span{font-size:11px;color:#69827b}.contact-numbers{display:flex;gap:8px;flex-wrap:wrap}.contact-numbers a{font-family:Tahoma,sans-serif;font-size:12px;font-weight:700;text-decoration:none;color:#0d6d63;background:#fff;border:1px solid #cde4da;border-radius:9px;padding:9px 11px;white-space:nowrap}.suggestions button{transition:background .15s,border-color .15s}.suggestions button:hover{background:#e1f3ec;border-color:#9ccfbe}@media(max-width:700px){.service-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.service-tile{min-height:130px}}@media(max-width:560px){.section-heading h2{font-size:16px}.contact-strip{align-items:flex-start;flex-direction:column}.contact-numbers{width:100%}.contact-numbers a{flex:1;text-align:center}.service-tile{padding:13px 11px}}\n/* Executive demo layout: make the AI assistant the unmistakable first action */\n.shell{display:flex;flex-direction:column;gap:0}\n.topbar{order:0;padding:4px 2px 12px;align-items:center}\n.brand{min-width:0;gap:9px}\n.logo{width:38px;height:38px;flex:none;border-radius:12px;font-size:21px}\n.brand>div:last-child{min-width:0}\n.brand h1{font-size:16px;line-height:1.5}\n.brand p{font-size:10px;line-height:1.5}\n.demo-tag{font-size:10px;padding:6px 9px;flex:none}\n.intro{order:1;display:block;padding:13px 16px;margin:0 0 12px;border-radius:15px;box-shadow:none}\n.intro .eyebrow{font-size:10px}\n.intro h2{font-size:18px;line-height:1.5;margin:2px 0 3px}\n.intro p{font-size:11px;line-height:1.8}\n.medical-mark{display:none}\n#license-panel{order:1}\n.chat-card{order:2;border-radius:17px;border:1px solid #cfe5dd;box-shadow:0 10px 28px #1b51440d}\n.chat-heading{padding:12px 15px}\n.chat-heading h2{font-size:14px}\n.avatar{width:36px;height:36px;border-radius:11px;font-size:19px}\n.messages{height:205px;min-height:170px;padding:14px;background:#fbfefd}\n.message{font-size:12px;line-height:1.85;padding:10px 12px}\n.suggestions{padding:8px 12px 2px;gap:6px}\n.suggestions button{font-size:10px;padding:7px 10px}\n.composer{padding:10px 12px 6px;gap:7px}\n.composer input{padding:11px 12px;font-size:12px}\n.composer button{padding:0 17px;font-size:12px}\n.privacy{font-size:9px;padding:3px 10px 10px}\n.services-section{order:3;margin:15px 0 10px}\n.section-heading{margin-bottom:8px;align-items:center}\n.section-heading h2{font-size:14px}\n.eyebrow-dark{font-size:10px}\n.section-note{font-size:9px;padding:5px 8px}\n.service-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}\n.service-tile{min-height:0;padding:9px 10px;gap:3px;border-radius:12px;box-shadow:none}\n.tile-icon{width:25px;height:25px;border-radius:8px;font-size:15px}\n.service-tile strong{font-size:11px}\n.service-tile small{font-size:9px;line-height:1.5}\n.contact-strip{order:4;margin:8px 0 10px;padding:10px 12px;border-radius:12px}\n.contact-strip strong{font-size:11px}\n.contact-strip span{font-size:9px;line-height:1.6}\n.contact-numbers a{font-size:11px;padding:7px 9px}\n.notice{order:5;margin:8px 0;padding:9px 12px;font-size:10px;line-height:1.7}\nfooter{order:6;padding:10px 3px;font-size:9px}\n.service-tile:focus-visible,.suggestions button:focus-visible{outline:3px solid #159487;outline-offset:2px}\n@media(max-width:560px){\n.shell{padding:9px 10px 18px}\n.topbar{gap:7px;padding-bottom:9px}\n.brand h1{font-size:13px;max-width:230px}\n.brand p{font-size:9px}\n.demo-tag{font-size:9px;padding:5px 7px}\n.intro{padding:11px 13px;margin-bottom:9px}\n.intro h2{font-size:16px}\n.intro p{font-size:10px}\n.messages{height:180px;min-height:150px}\n.chat-heading{padding:10px 12px}\n.composer{padding:8px 10px 5px}\n.composer input{padding:10px;font-size:11px}\n.composer button{padding:0 14px}\n.service-tile{padding:8px 9px}\n}\n\n/* Final mobile-first polish: lead with the AI conversation and prevent header overflow */\n.topbar{flex-wrap:wrap}\n.brand{flex:1 1 auto;min-width:0}\n.brand h1{overflow-wrap:anywhere}\n.chat-card{order:1}\n.intro{order:2}\n.services-section{order:3}\n.service-tile{min-height:112px;padding:11px 12px}\n.tile-icon{width:30px;height:30px;font-size:18px}\n.messages{height:220px;min-height:205px}\n@media(max-width:560px){\n  .messages{height:210px;min-height:195px}\n  .topbar{align-items:flex-start}\n  .brand{flex:1 1 100%;align-items:flex-start}\n  .brand h1{font-size:14px;line-height:1.45;max-width:none}\n  .brand p{font-size:10px;line-height:1.5}\n  .demo-tag{margin-right:47px}\n  .chat-card{order:1}\n  .intro{order:2;padding:10px 13px}\n  .service-tile{min-height:94px;padding:8px 9px}\n  .tile-icon{width:25px;height:25px;font-size:15px}\n}\n\n/* Four distinct quick actions live inside the AI chat card */\n.quick-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:10px 14px 3px}\n.quick-actions button{display:flex;align-items:center;justify-content:flex-start;gap:8px;min-width:0;padding:9px 11px;border:1px solid #d7eae2;border-radius:11px;background:#f4faf7;color:#245148;font:inherit;font-size:11px;text-align:right;cursor:pointer;transition:background .15s,border-color .15s}\n.quick-actions button:hover{background:#e5f4ed;border-color:#9bcfbd}\n.quick-actions button span{display:grid;place-items:center;flex:none;width:25px;height:25px;border-radius:8px;background:#e2f2eb;color:#0e766b;font-size:15px}\n.quick-actions button:focus-visible{outline:3px solid #159487;outline-offset:2px}\n@media(max-width:360px){.quick-actions{padding:8px 9px 2px;gap:6px}.quick-actions button{font-size:10px;padding:8px 7px;gap:5px}}\n\n.management-preview-link{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:10px 0;padding:14px 16px;background:#fff;border:1px solid #dcebe4;border-radius:14px}\n.management-preview-link div{display:flex;flex-direction:column;gap:4px}\n.management-preview-link strong{font-size:12px;color:#24483f}\n.management-preview-link span{font-size:10px;color:#71877f}\n.management-preview-link a{flex:none;text-decoration:none;background:#0f766e;color:#fff;border-radius:10px;padding:9px 13px;font-size:11px;font-weight:700}\n@media(max-width:480px){.management-preview-link{align-items:flex-start;flex-direction:column}.management-preview-link a{width:100%;text-align:center}}\n\n/* Unified single-page navigation and hospital organization modules */\n.main-nav{display:flex;gap:8px;margin:10px 0 14px;padding:5px;background:#eaf3ef;border-radius:13px}\n.nav-tab{flex:1;border:0;border-radius:9px;padding:11px 9px;background:transparent;color:#31594f;font:inherit;font-size:12px;font-weight:700;cursor:pointer}\n.nav-tab.active{background:#0f766e;color:#fff;box-shadow:0 2px 8px #0f766e22}\n.organization-view{padding:4px 0 14px}\n.org-heading{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:8px 2px 13px}\n.org-heading h2{font-size:17px;margin:0;color:#20483f}.org-heading p{font-size:11px;color:#71877f;margin:5px 0 0}\n.org-notice{padding:11px 13px;background:#fff8e8;border:1px solid #f0e1bd;border-radius:11px;color:#755d2c;font-size:10px;line-height:1.9;margin-bottom:13px}\n.org-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}\n.org-module{display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;min-height:105px;padding:12px;border:1px solid #dcebe4;border-radius:12px;background:#fff;text-align:right;color:#24483f;font:inherit;cursor:pointer;transition:.15s}\n.org-module:hover,.org-module.selected{border-color:#70b9a0;background:#f0f8f4;transform:translateY(-1px)}\n.org-module>span{display:grid;place-items:center;width:29px;height:29px;border-radius:9px;background:#e7f4ed;color:#0f766e;font-size:17px}\n.org-module strong{font-size:11px;line-height:1.6}.org-module small{font-size:9px;color:#748980;line-height:1.6}\n.module-detail{margin-top:12px;padding:14px;background:#f4faf7;border:1px solid #dcebe4;border-radius:12px;min-height:70px}\n.module-detail strong{font-size:12px;color:#176d61}.module-detail p{font-size:10px;line-height:1.8;color:#617970;margin:5px 0 0}\n@media(max-width:620px){.org-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.org-module{min-height:100px;padding:10px}}\n@media(max-width:360px){.nav-tab{font-size:10px;padding:10px 5px}.org-grid{gap:7px}.org-module strong{font-size:10px}}\n\n/* Compact hamburger shortcut in the top-left corner; keeps the chat full width */\n.topbar{position:relative;padding-left:48px}\n.quick-menu-wrap{position:absolute;left:0;top:0;z-index:30}\n.quick-menu-button{width:36px;height:36px;border:1px solid #dcebe4;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;cursor:pointer;box-shadow:0 2px 8px #183f3510}\n.quick-menu-button span{display:block;width:15px;height:2px;border-radius:2px;background:#176d61}\n.quick-menu{position:absolute;left:0;top:43px;width:205px;padding:6px;background:#fff;border:1px solid #dcebe4;border-radius:12px;box-shadow:0 8px 24px #173e3320}\n.quick-menu-item{display:block;width:100%;padding:11px 12px;border:0;border-radius:8px;background:transparent;color:#24483f;text-align:right;font:inherit;font-size:11px;cursor:pointer}\n.quick-menu-item:hover,.quick-menu-item.active{background:#eaf5ef;color:#0f766e;font-weight:700}\n\n/* Chat-first landing page and secure organization login prompt */\n.topbar{min-height:42px;padding:2px 0 8px;justify-content:flex-start}\n.brand,.demo-tag,.intro,.notice,.contact-strip,footer,.chat-heading{display:none!important}\n.shell{padding-top:10px}\n.chat-card{min-height:calc(100vh - 66px);display:flex;flex-direction:column;border-radius:18px}\n.messages{height:auto;min-height:260px;flex:1}\n.quick-actions{padding-top:12px;padding-bottom:8px}\n.privacy{padding:5px 15px 10px}\n.quick-menu-button{width:34px;height:34px;gap:5px}\n.quick-menu-button span{width:16px;height:2px}\n.organization-login{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:18px;background:#102e2bb8;backdrop-filter:blur(3px)}\n.organization-login[hidden]{display:none!important}\n.login-card{width:min(390px,100%);padding:22px;background:#fff;border-radius:18px;box-shadow:0 20px 60px #001d1940}\n.login-card h2{font-size:17px;color:#1c4941;margin:0 0 7px}\n.login-card>p{font-size:11px;color:#71877f;margin-bottom:17px}\n#org-login-form{display:grid;gap:8px}\n#org-login-form label{font-size:11px;color:#36594f;font-weight:700}\n#org-login-form input{width:100%;padding:12px;border:1px solid #dce8e2;border-radius:10px;font:inherit;font-size:13px;direction:ltr;text-align:left}\n#org-login-submit{margin-top:5px;border:0;border-radius:10px;padding:12px;background:#0f766e;color:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer}\n#org-login-message{min-height:18px;color:#a33;font-size:11px;line-height:1.7}\n.login-cancel{border:0;background:transparent;color:#66817a;font:inherit;font-size:11px;padding:8px;cursor:pointer}\n\n/* App-like full-screen chat layout */\n#public-view{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}\n#public-view>.chat-card{flex:1 1 auto;min-height:0;height:100%}\n\nhtml,body{width:100%;height:100%;min-height:0;overflow:hidden}\nbody{height:100dvh;min-height:0}\n.shell{width:100%;max-width:900px;height:100dvh;min-height:0;margin:0 auto;padding:8px 12px;display:flex;flex-direction:column;gap:6px;overflow:hidden}\n.topbar{order:0;display:flex!important;flex:0 0 46px;min-height:46px;height:46px;align-items:center;justify-content:flex-start;padding:0 48px 0 0!important;margin:0}\n.brand{display:flex!important;align-items:center;min-width:0;max-width:100%}\n.brand h1{display:block!important;margin:0;font-size:clamp(13px,2.3vw,18px);font-weight:800;line-height:1.5;color:#17483f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.quick-menu-wrap{left:auto;right:0;top:5px}\n.chat-card{order:1;flex:1 1 auto;width:100%;height:auto;min-height:0!important;display:flex;flex-direction:column;overflow:hidden;border-radius:17px}\n.messages{flex:1 1 auto;height:auto!important;min-height:0!important;overflow-y:auto;padding:14px}\n.quick-actions{flex:0 0 auto;padding:8px 12px 4px}\n.composer{flex:0 0 auto;padding:9px 12px 5px}\n.privacy{flex:0 0 auto;padding:3px 10px 8px}\n.organization-login{overflow-y:auto}\n@media(max-width:560px){.shell{padding:6px 8px;gap:4px}.topbar{flex-basis:43px;height:43px;min-height:43px;padding-right:44px!important}.topbar .brand h1{font-size:13px;white-space:normal;line-height:1.35}.quick-menu-wrap{top:4px}.quick-menu-button{width:33px;height:33px}.messages{padding:11px}.quick-actions{gap:5px;padding:6px 9px 3px}.quick-actions button{padding:7px 8px;font-size:10px}.composer{padding:7px 9px 4px}.privacy{font-size:9px;padding:2px 8px 6px}}\n@media(max-height:620px){.topbar{flex-basis:38px;height:38px;min-height:38px}.messages{padding-top:8px;padding-bottom:8px}.quick-actions{padding-top:4px}.quick-actions button{padding-top:5px;padding-bottom:5px}.privacy{display:none}}\n";
const ORG_UI_JS = "(() => {\n  const $ = id => document.getElementById(id);\n  const form = $(\"org-login-form\"), loginPanel=$(\"organization-login\"), orgView=$(\"organization-view\");\n  const loginMessage=$(\"org-login-message\"), loginButton=$(\"org-login-submit\");\n  let currentUser=null;\n  const departmentNames={finance:\"مالی و حسابداری\",information:\"معلومات\",pharmacy:\"دواخانه\",logistics:\"گدام و تدارکات\",hr:\"منابع بشری و کارمندان\",laboratory:\"لابراتوار\",radiology:\"رادیولوژی و تصویربرداری\",reception:\"پذیرش و ثبت مراجعین\",nursing:\"پرستاری و مراقبت\",wards:\"بسترها و اتاق‌های مریضان\",doctors:\"داکتران و نوبت‌دهی\",equipment:\"تجهیزات و تأسیسات\",general_services:\"خدمات عمومی و تنظیف\",public_relations:\"خدمات و روابط عمومی\"};\n  async function api(path,options={}){\n    const response=await fetch(path,{credentials:\"same-origin\",cache:\"no-store\",...options,headers:{\"content-type\":\"application/json\",...(options.headers||{})}});\n    const data=await response.json().catch(()=>({}));\n    if(!response.ok)throw Object.assign(new Error(data.error||\"درخواست انجام نشد.\"),{status:response.status});\n    return data;\n  }\n  function addPanel(){\n    if($(\"org-user-admin\"))return;\n    const panel=document.createElement(\"section\");panel.id=\"org-user-admin\";panel.className=\"org-notice\";\n    panel.style.cssText=\"margin-top:16px;background:#fff;border:1px solid #dce9e2;border-radius:14px;padding:15px;color:#193d36\";\n    panel.innerHTML='<h3 style=\"margin:0 0 12px;font-size:14px\">مدیریت حساب مدیران بخش‌ها</h3>'+\n      '<form id=\"org-create-user\" style=\"display:grid;gap:8px;max-width:620px\">'+\n      '<input id=\"new-manager-name\" maxlength=\"100\" placeholder=\"نام مدیر بخش\" required>'+\n      '<input id=\"new-manager-username\" maxlength=\"50\" placeholder=\"شناسه کاربری (انگلیسی)\" required>'+\n      '<select id=\"new-manager-department\" required><option value=\"\">انتخاب بخش</option></select>'+\n      '<input id=\"new-manager-password\" type=\"password\" minlength=\"12\" maxlength=\"128\" autocomplete=\"new-password\" placeholder=\"رمز موقت؛ حداقل ۱۲ حرف\" required>'+\n      '<button id=\"new-manager-submit\" type=\"submit\">ایجاد حساب مدیر بخش</button>'+\n      '<p id=\"org-user-status\" role=\"status\" style=\"font-size:11px;margin:0\"></p></form>'+\n      '<div id=\"org-users-list\" style=\"display:grid;gap:8px;margin-top:14px\"></div>';\n    orgView.appendChild(panel);$(\"org-create-user\").addEventListener(\"submit\",createManager);\n  }\n  async function loadDepartments(){\n    const data=await api(\"/api/org/departments\"),select=$(\"new-manager-department\");if(!select)return;\n    select.innerHTML='<option value=\"\">انتخاب بخش</option>';\n    data.departments.forEach(d=>{const o=document.createElement(\"option\");o.value=d.id;o.textContent=d.name;select.appendChild(o);});\n  }\n  async function loadUsers(){\n    const data=await api(\"/api/org/users\"),list=$(\"org-users-list\");if(!list)return;list.replaceChildren();\n    if(!data.users.length){list.textContent=\"هنوز حساب مدیر بخشی ساخته نشده است.\";return;}\n    data.users.forEach(user=>{\n      const row=document.createElement(\"div\");row.style.cssText=\"border:1px solid #e2ece7;border-radius:10px;padding:10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px\";\n      const info=document.createElement(\"div\"),title=document.createElement(\"strong\"),meta=document.createElement(\"p\");\n      title.style.fontSize=\"12px\";title.textContent=user.display_name+\" — \"+user.department_name;\n      meta.style.cssText=\"font-size:10px;color:#71877f;margin:4px 0 0\";meta.textContent=\"@\"+user.username+\" · \"+(user.active?\"فعال\":\"غیرفعال\");\n      info.append(title,meta);\n      const actions=document.createElement(\"div\");actions.style.cssText=\"display:flex;gap:6px;flex-wrap:wrap\";\n      const toggle=document.createElement(\"button\");toggle.type=\"button\";toggle.textContent=user.active?\"غیرفعال‌سازی\":\"فعال‌سازی\";toggle.style.background=user.active?\"#9b4138\":\"#18785f\";\n      toggle.addEventListener(\"click\",()=>updateUser(user.id,{active:!user.active}));\n      const reset=document.createElement(\"button\");reset.type=\"button\";reset.textContent=\"تغییر رمز\";reset.style.background=\"#526b63\";\n      reset.addEventListener(\"click\",()=>{const p=prompt(\"رمز تازه را وارد کنید (حداقل ۱۲ حرف):\");if(p)updateUser(user.id,{password:p});});\n      actions.append(toggle,reset);row.append(info,actions);list.appendChild(row);\n    });\n  }\n  async function createManager(event){\n    event.preventDefault();const status=$(\"org-user-status\"),button=$(\"new-manager-submit\");button.disabled=true;status.textContent=\"در حال ساخت حساب…\";\n    try{\n      await api(\"/api/org/users\",{method:\"POST\",body:JSON.stringify({displayName:$(\"new-manager-name\").value.trim(),username:$(\"new-manager-username\").value.trim(),departmentId:$(\"new-manager-department\").value,password:$(\"new-manager-password\").value})});\n      $(\"org-create-user\").reset();status.textContent=\"حساب مدیر بخش ساخته شد.\";await loadUsers();\n    }catch(e){status.textContent=e.message;}finally{button.disabled=false;}\n  }\n  async function updateUser(id,changes){try{await api(\"/api/org/users/\"+id,{method:\"PATCH\",body:JSON.stringify(changes)});await loadUsers();}catch(e){alert(e.message);}}\n  function ensurePasswordChange(){\n    if($(\"org-password-change\"))return;\n    const box=document.createElement(\"section\");box.id=\"org-password-change\";box.className=\"org-notice\";\n    box.style.cssText=\"margin:16px 0;background:#fff;border:1px solid #e4c77d;border-radius:12px;padding:15px;color:#193d36\";\n    box.innerHTML='<h3 style=\"margin:0 0 8px\">تغییر رمز موقت</h3><p style=\"font-size:11px\">برای امنیت حساب، پیش از ادامه رمز موقت را تغییر دهید.</p>'+\n      '<form id=\"org-password-form\" style=\"display:grid;gap:8px;max-width:520px\">'+\n      '<input id=\"org-current-password\" type=\"password\" autocomplete=\"current-password\" placeholder=\"رمز فعلی\" required>'+\n      '<input id=\"org-new-password\" type=\"password\" minlength=\"12\" maxlength=\"128\" autocomplete=\"new-password\" placeholder=\"رمز تازه؛ حداقل ۱۲ حرف\" required>'+\n      '<button type=\"submit\">ثبت رمز تازه</button><p id=\"org-password-status\" role=\"status\"></p></form>';\n    orgView.insertBefore(box,orgView.children[1]||null);\n    $(\"org-password-form\").addEventListener(\"submit\",async event=>{\n      event.preventDefault();const status=$(\"org-password-status\");\n      try{\n        await api(\"/api/org/change-password\",{method:\"POST\",body:JSON.stringify({currentPassword:$(\"org-current-password\").value,newPassword:$(\"org-new-password\").value})});\n        currentUser=null;orgView.hidden=true;$(\"public-view\").hidden=false;loginPanel.hidden=false;\n        loginMessage.textContent=\"رمز تغییر کرد. لطفاً با رمز تازه دوباره وارد شوید.\";\n      }catch(e){status.textContent=e.message;}\n    });\n  }\n  function applyRole(user){\n    const labels={owner:\"مالک\",general_manager:\"مدیر عمومی\",department_manager:\"مدیر بخش\"};\n    const heading=orgView.querySelector(\".org-heading h2\");if(heading)heading.textContent=\"خوش آمدید، \"+user.displayName+\" (\"+labels[user.role]+\")\";\n    const notice=orgView.querySelector(\".org-notice\");if(notice)notice.textContent=user.role===\"department_manager\"?\"دسترسی شما به بخش تعیین‌شده محدود است.\":\"از بخش‌های زیر برای مشاهده ساختار سازمانی استفاده کنید.\";\n    const code=(user.departmentId||\"\").split(\":\").pop();\n    if(user.mustChangePassword){\n      ensurePasswordChange();\n      const grid=orgView.querySelector(\".org-grid\");if(grid)grid.hidden=true;\n      const detail=$(\"module-detail\");if(detail)detail.hidden=true;\n      const admin=$(\"org-user-admin\");if(admin)admin.hidden=true;\n      return;\n    }else{\n      const pw=$(\"org-password-change\");if(pw)pw.remove();\n      const grid=orgView.querySelector(\".org-grid\");if(grid)grid.hidden=false;\n      const detail=$(\"module-detail\");if(detail)detail.hidden=false;\n    }\n    const map={finance:[\"مالی\"],information:[\"معلومات\"],pharmacy:[\"دواخانه\"],logistics:[\"گدام\"],hr:[\"منابع بشری\"],laboratory:[\"لابراتوار\"],radiology:[\"رادیولوژی\"],reception:[\"پذیرش\"],nursing:[\"پرستاری\"],wards:[\"بسترها\"],doctors:[\"داکتران\"],equipment:[\"تجهیزات\"],general_services:[\"خدمات عمومی\"],public_relations:[\"خدمات و روابط عمومی\"]};\n    orgView.querySelectorAll(\".org-module\").forEach(card=>{card.hidden=user.role===\"department_manager\"&&!(map[code]||[]).some(k=>(card.dataset.module||\"\").includes(k));});\n    const detail=$(\"module-detail\");if(detail&&user.role===\"department_manager\"){detail.querySelector(\"strong\").textContent=\"بخش اختصاصی شما\";detail.querySelector(\"p\").textContent=departmentNames[code]||\"بخش تعیین‌شده\";}\n    if(user.role===\"owner\"||user.role===\"general_manager\"){addPanel();loadDepartments().then(loadUsers).catch(e=>{$(\"org-user-status\").textContent=e.message;});}\n    else{const p=$(\"org-user-admin\");if(p)p.remove();}\n  }\n  async function refresh(){\n    try{const data=await api(\"/api/org/session\");if(!data.authenticated)return false;currentUser=data.user;orgView.hidden=false;$(\"public-view\").hidden=true;loginPanel.hidden=true;applyRole(currentUser);return true;}\n    catch(_){return false;}\n  }\n  if(form)form.addEventListener(\"submit\",async event=>{\n    event.preventDefault();event.stopImmediatePropagation();loginMessage.textContent=\"در حال بررسی اطلاعات ورود…\";loginButton.disabled=true;\n    try{await api(\"/api/org/login\",{method:\"POST\",body:JSON.stringify({username:$(\"org-user\").value.trim(),password:$(\"org-pass\").value})});$(\"org-user\").value=\"\";$(\"org-pass\").value=\"\";await refresh();}\n    catch(e){\n      if(e.status===503){\n        try{\n          const response=await fetch(\"/api/management/login\",{method:\"POST\",credentials:\"same-origin\",headers:{\"content-type\":\"application/json\"},body:JSON.stringify({username:$(\"org-user\").value.trim(),password:$(\"org-pass\").value})});\n          const data=await response.json();if(!response.ok)throw new Error(data.error||\"ورود انجام نشد.\");\n          const old=await fetch(\"/api/management/session\",{credentials:\"same-origin\",cache:\"no-store\"});const state=await old.json();if(!state.authenticated)throw new Error(\"نشست ایجاد نشد.\");\n          loginPanel.hidden=true;orgView.hidden=false;$(\"public-view\").hidden=true;\n          const h=orgView.querySelector(\".org-heading h2\");if(h)h.textContent=\"بخش سازمانی — نسخه نمایشی\";\n          const n=orgView.querySelector(\".org-notice\");if(n)n.textContent=\"این ورود قدیمی صرفاً نمایشی است؛ برای حساب‌های مستقل، پایگاه داده سازمانی باید تنظیم شود.\";\n        }catch(oldError){loginMessage.textContent=oldError.message;}\n      }else loginMessage.textContent=e.message;\n    }finally{loginButton.disabled=false;}\n  },true);\n  const logout=$(\"org-logout\");\n  if(logout)logout.addEventListener(\"click\",async event=>{\n    event.preventDefault();event.stopImmediatePropagation();\n    try{if(currentUser)await api(\"/api/org/logout\",{method:\"POST\",body:\"{}\"});else await fetch(\"/api/management/logout\",{method:\"POST\",credentials:\"same-origin\",headers:{\"content-type\":\"application/json\"},body:\"{}\"});}catch(_){}\n    currentUser=null;orgView.hidden=true;$(\"public-view\").hidden=false;\n  },true);\n  refresh().then(ok=>{if(!ok)fetch(\"/api/management/session\",{credentials:\"same-origin\",cache:\"no-store\"}).then(r=>r.json()).then(s=>{if(s.authenticated){orgView.hidden=false;$(\"public-view\").hidden=true;}}).catch(()=>{});});\n})();";
const APP_JS = "const form = document.getElementById(\"chat-form\");\nconst input = document.getElementById(\"prompt\");\nconst send = document.getElementById(\"send\");\nconst messagesEl = document.getElementById(\"messages\");\nconst suggestions = document.getElementById(\"suggestions\");\nconst history = [];\nconst LICENSE_STORAGE_KEY = \"habib_yar_license_token\";\nlet licenseToken = localStorage.getItem(LICENSE_STORAGE_KEY) || \"\";\nconst licensePanel = document.getElementById(\"license-panel\");\nconst licenseForm = document.getElementById(\"license-form\");\nconst licenseKeyInput = document.getElementById(\"license-key\");\nconst licenseMessage = document.getElementById(\"license-message\");\n\nasync function initializeLicense() {\n  try {\n    const response = await fetch(\"/api/health\");\n    const info = await response.json();\n    if (info.licenseRequired !== true) return;\n    if (licenseToken) {\n      const check = await fetch(\"/api/license/check\", { headers: { \"x-license-token\": licenseToken } });\n      if (check.ok) return;\n      localStorage.removeItem(LICENSE_STORAGE_KEY);\n      licenseToken = \"\";\n    }\n    licensePanel.hidden = false;\n  } catch (_) {}\n}\n\nif (licenseForm) licenseForm.addEventListener(\"submit\", async event => {\n  event.preventDefault();\n  const key = licenseKeyInput.value.trim();\n  if (!key) return;\n  licenseMessage.textContent = \"در حال بررسی کلید…\";\n  try {\n    const response = await fetch(\"/api/license/activate\", {\n      method: \"POST\",\n      headers: { \"content-type\": \"application/json\" },\n      body: JSON.stringify({ key })\n    });\n    const data = await response.json();\n    if (!response.ok) throw new Error(data.error || \"فعال‌سازی انجام نشد.\");\n    licenseToken = data.token;\n    localStorage.setItem(LICENSE_STORAGE_KEY, licenseToken);\n    licenseMessage.textContent = \"مجوز با موفقیت فعال شد.\";\n    licensePanel.hidden = true;\n    input.focus();\n  } catch (error) {\n    licenseMessage.textContent = error.message || \"خطا در فعال‌سازی.\";\n  }\n});\ninitializeLicense();\n\nfunction addMessage(role, content, extraClass = \"\") {\n  const el = document.createElement(\"div\");\n  el.className = `message ${role} ${extraClass}`.trim();\n  el.textContent = content;\n  messagesEl.appendChild(el);\n  messagesEl.scrollTop = messagesEl.scrollHeight;\n  return el;\n}\n\nasync function ask(question) {\n  const clean = question.trim();\n  if (!clean) return;\n  addMessage(\"user\", clean);\n  history.push({ role: \"user\", content: clean });\n  input.value = \"\";\n  input.disabled = true;\n  send.disabled = true;\n  const typing = document.createElement(\"div\");\n  typing.className = \"typing\";\n  typing.textContent = \"دستیار در حال نوشتن پاسخ است…\";\n  messagesEl.appendChild(typing);\n  messagesEl.scrollTop = messagesEl.scrollHeight;\n\n  try {\n    const response = await fetch(\"/api/chat\", {\n      method: \"POST\",\n      headers: { \"content-type\": \"application/json\", ...(licenseToken ? { \"x-license-token\": licenseToken } : {}) },\n      body: JSON.stringify({ messages: history.slice(-8) })\n    });\n    const data = await response.json();\n    typing.remove();\n    if (!response.ok) throw new Error(data.error || \"ارتباط برقرار نشد.\");\n    addMessage(\"assistant\", data.answer);\n    history.push({ role: \"assistant\", content: data.answer });\n  } catch (err) {\n    typing.remove();\n    addMessage(\"assistant\", err.message || \"مشکلی رخ داد.\", \"error\");\n    history.pop();\n  } finally {\n    input.disabled = false;\n    send.disabled = false;\n    input.focus();\n  }\n}\n\nform.addEventListener(\"submit\", event => {\n  event.preventDefault();\n  ask(input.value);\n});\n\nconst serviceGrid = document.querySelector(\".service-grid\");\nif (serviceGrid) serviceGrid.addEventListener(\"click\", event => {\n  const button = event.target.closest(\"button[data-question]\");\n  if (button) ask(button.dataset.question);\n});\n\nsuggestions.addEventListener(\"click\", event => {\n  const button = event.target.closest(\"button[data-question]\");\n  if (button) ask(button.dataset.question);\n});\n\n\n// Compact top-left menu switches between the two views without shrinking the chat.\nconst menuButton = document.getElementById(\"quick-menu-button\");\nconst quickMenu = document.getElementById(\"quick-menu\");\nconst menuItems = document.querySelectorAll(\".quick-menu-item\");\nmenuButton.addEventListener(\"click\", () => {\n  const opening = quickMenu.hidden;\n  quickMenu.hidden = !opening;\n  menuButton.setAttribute(\"aria-expanded\", String(opening));\n});\nmenuItems.forEach(item => item.addEventListener(\"click\", () => {\n  const target = item.dataset.view;\n  document.getElementById(\"public-view\").hidden = target !== \"public-view\";\n  document.getElementById(\"organization-view\").hidden = target !== \"organization-view\";\n  menuItems.forEach(option => option.classList.toggle(\"active\", option === item));\n  quickMenu.hidden = true;\n  menuButton.setAttribute(\"aria-expanded\", \"false\");\n  window.scrollTo({ top: 0, behavior: \"smooth\" });\n}));\nconst orgGrid = document.querySelector(\".org-grid\");\nif (orgGrid) orgGrid.addEventListener(\"click\", event => {\n  const card = event.target.closest(\".org-module\");\n  if (!card) return;\n  document.querySelectorAll(\".org-module\").forEach(item => item.classList.toggle(\"selected\", item === card));\n  document.querySelector(\"#module-detail strong\").textContent = card.dataset.module;\n  document.querySelector(\"#module-detail p\").textContent = card.dataset.detail;\n});\n\n\n// Organization access credentials are checked by the Worker, never stored in browser code.\nconst openOrgLogin = document.getElementById(\"open-org-login\");\nconst loginPanel = document.getElementById(\"organization-login\");\nconst loginForm = document.getElementById(\"org-login-form\");\nconst loginMessage = document.getElementById(\"org-login-message\");\nconst loginButton = document.getElementById(\"org-login-submit\");\nconst organizationView = document.getElementById(\"organization-view\");\nasync function refreshManagementSession() {\n  try {\n    const response = await fetch(\"/api/management/session\", { credentials: \"same-origin\", cache: \"no-store\" });\n    const data = await response.json();\n    const authenticated = response.ok && data.authenticated === true;\n    organizationView.hidden = !authenticated;\n    document.getElementById(\"public-view\").hidden = authenticated;\n    return authenticated;\n  } catch (_) {\n    organizationView.hidden = true;\n    document.getElementById(\"public-view\").hidden = false;\n    return false;\n  }\n}\nopenOrgLogin.addEventListener(\"click\", () => {\n  quickMenu.hidden = true;\n  menuButton.setAttribute(\"aria-expanded\", \"false\");\n  loginPanel.hidden = false;\n  document.getElementById(\"org-user\").focus();\n});\ndocument.getElementById(\"org-login-cancel\").addEventListener(\"click\", () => { loginPanel.hidden = true; });\ndocument.getElementById(\"org-logout\").addEventListener(\"click\", async () => {\n  const button = document.getElementById(\"org-logout\");\n  button.disabled = true;\n  try {\n    const response = await fetch(\"/api/management/logout\", { method: \"POST\", credentials: \"same-origin\", headers: { \"content-type\": \"application/json\" } });\n    if (!response.ok) throw new Error(\"خروج از حساب تأیید نشد. اتصال را بررسی کنید.\");\n    organizationView.hidden = true;\n    document.getElementById(\"public-view\").hidden = false;\n  } catch (error) {\n    alert(error.message || \"خروج انجام نشد.\");\n  } finally { button.disabled = false; }\n});\nloginForm.addEventListener(\"submit\", async event => {\n  event.preventDefault();\n  loginMessage.textContent = \"در حال بررسی اطلاعات ورود…\";\n  loginButton.disabled = true;\n  try {\n    const response = await fetch(\"/api/management/login\", {\n      method: \"POST\", credentials: \"same-origin\", headers: { \"content-type\": \"application/json\" },\n      body: JSON.stringify({ username: document.getElementById(\"org-user\").value, password: document.getElementById(\"org-pass\").value })\n    });\n    const data = await response.json();\n    if (!response.ok) throw new Error(data.error || \"ورود انجام نشد.\");\n    if (!await refreshManagementSession()) throw new Error(\"نشست امن ایجاد نشد. تنظیمات ذخیره‌سازی نشست را بررسی کنید.\");\n    loginPanel.hidden = true;\n    document.getElementById(\"org-user\").value = \"\";\n    document.getElementById(\"org-pass\").value = \"\";\n    window.scrollTo({top:0,behavior:\"smooth\"});\n  } catch (error) { loginMessage.textContent = error.message || \"خطا در ورود.\"; }\n  finally { loginButton.disabled = false; }\n});\nrefreshManagementSession();\n";
const MANAGEMENT_HTML = "<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"theme-color\" content=\"#0f766e\">\n<title>نمونه پنل مدیریت | شفاخانه بین‌المللی حبیب یار</title>\n<style>\n@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap');\n:root{font-family:Vazirmatn,Tahoma,sans-serif;color:#193d36;background:#f2f7f5}\n*{box-sizing:border-box}body{margin:0}.wrap{max-width:1050px;margin:auto;padding:22px 18px 40px}\nheader{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:18px}\nh1{font-size:19px;margin:0}header p{font-size:11px;color:#71877f;margin:4px 0 0}\n.tag{font-size:10px;background:#fff3d8;color:#89651d;padding:7px 10px;border-radius:20px;white-space:nowrap}\n.notice{padding:12px 14px;background:#fff9e9;border:1px solid #f0dfb6;border-radius:12px;color:#765c25;font-size:11px;line-height:1.9;margin-bottom:16px}\n.toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;padding:14px 16px;border:1px solid #e1ebe6;border-radius:15px;margin-bottom:14px}\n.toolbar label{font-size:12px;font-weight:700}.toolbar select{font:inherit;font-size:12px;border:1px solid #d8e6df;border-radius:9px;padding:9px;background:#fbfdfc;color:#23483f}\n.welcome{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:18px 2px}\n.welcome h2{font-size:17px;margin:0}.welcome p{font-size:11px;color:#728880;margin:5px 0 0}\n.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:16px}\n.stat{background:#fff;border:1px solid #e2ece7;border-radius:14px;padding:15px}\n.stat span{font-size:10px;color:#71877f}.stat strong{display:block;font-size:22px;margin-top:6px;color:#126f64}\n.layout{display:grid;grid-template-columns:1.2fr .8fr;gap:14px}\n.card{background:#fff;border:1px solid #e2ece7;border-radius:15px;padding:16px;min-width:0}\n.card h3{font-size:13px;margin:0 0 12px}\n.modules{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}\n.module{border:1px solid #e1ece6;border-radius:12px;padding:12px;background:#fbfdfc}\n.module strong{display:block;font-size:12px}.module small{display:block;color:#7b9089;font-size:10px;margin-top:5px;line-height:1.7}\nform{display:grid;gap:9px}input,textarea,select{width:100%;font:inherit;font-size:11px;padding:10px;border:1px solid #dce8e2;border-radius:9px;background:#fff;color:#24483f}textarea{min-height:75px;resize:vertical}\nbutton,.back{border:0;border-radius:9px;background:#0f766e;color:#fff;padding:10px 13px;font:inherit;font-size:11px;font-weight:700;cursor:pointer;text-decoration:none;display:inline-block}\n.back{background:#e8f3ee;color:#176d61}\n.rows{margin-top:12px;display:grid;gap:8px}\n.entry{padding:10px;border:1px solid #e6eee9;border-radius:10px;background:#fbfdfc}\n.entry strong{font-size:11px}.entry p{font-size:10px;color:#70857e;margin:4px 0 0;line-height:1.7}\n.status{font-size:10px;color:#16805f;min-height:16px}\nfooter{margin-top:16px;font-size:10px;color:#82958e;line-height:1.8}\n@media(max-width:720px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.layout{grid-template-columns:1fr}}\n@media(max-width:430px){.wrap{padding:14px 11px 28px}header{align-items:flex-start}h1{font-size:15px}.tag{font-size:9px}.toolbar{align-items:flex-start;flex-direction:column}.modules{grid-template-columns:1fr}}\n</style>\n</head>\n<body>\n<div class=\"wrap\">\n<header><div><h1>پنل مدیریت شفاخانه بین‌المللی حبیب یار</h1><p>نمونهٔ نمایشی مدیریت بخش‌ها و معلومات</p></div><span class=\"tag\">نسخه آزمایشی</span></header>\n<div class=\"notice\"><strong>توجه:</strong> این صفحه فقط نمونهٔ نمایشی برای معرفی طرح است. حساب‌های واقعی، ذخیره‌سازی اطلاعات، سطح دسترسی امن و اتصال به سیستم‌های شفاخانه هنوز پیاده‌سازی نشده‌اند. معلومات این صفحه فرضی است؛ معلومات شخصی یا صحی واقعی وارد نکنید.</div>\n<div class=\"toolbar\"><label for=\"role\">نمایش پنل با نقش:</label><select id=\"role\"><option value=\"manager\">مدیر عمومی</option><option value=\"public\">مسئول روابط عمومی</option><option value=\"finance\">مسئول مالی</option><option value=\"store\">مسئول گدام</option><option value=\"hr\">مسئول منابع بشری</option></select></div>\n<div class=\"welcome\"><div><h2 id=\"roleTitle\">سلام، مدیر عمومی</h2><p id=\"roleDescription\">نمای کلی بخش‌ها و وضعیت معلومات شفاخانه</p></div><a class=\"back\" href=\"/\">بازگشت به دستیار مراجعین</a></div>\n<div class=\"grid\">\n<div class=\"stat\"><span>بخش‌های نمونه</span><strong>۵</strong></div>\n<div class=\"stat\"><span>معلومات ثبت‌شدهٔ آزمایشی</span><strong id=\"count\">۳</strong></div>\n<div class=\"stat\"><span>درخواست‌های بررسی</span><strong>۲</strong></div>\n<div class=\"stat\"><span>وضعیت سیستم</span><strong style=\"font-size:15px\">آزمایشی</strong></div>\n</div>\n<div class=\"layout\">\n<section class=\"card\"><h3>بخش‌های قابل مدیریت</h3><div class=\"modules\" id=\"modules\">\n<div class=\"module\" data-roles=\"manager public\"><strong>روابط عمومی و خدمات</strong><small>خدمات، داکتران، ساعات کاری و راه‌های تماس</small></div>\n<div class=\"module\" data-roles=\"manager finance\"><strong>مدیریت مالی</strong><small>ثبت نمونه درآمد، مصارف و گزارش صندوق</small></div>\n<div class=\"module\" data-roles=\"manager store\"><strong>مدیریت گدام</strong><small>اقلام، موجودی و ثبت تغییرات</small></div>\n<div class=\"module\" data-roles=\"manager hr\"><strong>منابع بشری</strong><small>معلومات عمومی و تشکیلات کارمندان</small></div>\n<div class=\"module\" data-roles=\"manager\"><strong>گزارش مدیریتی</strong><small>نمای کلی وضعیت بخش‌ها</small></div>\n</div>\n</section>\n<section class=\"card\"><h3 id=\"formTitle\">ثبت معلومات آزمایشی</h3>\n<form id=\"demoForm\">\n<input id=\"itemTitle\" maxlength=\"70\" placeholder=\"عنوان معلومات (مثلاً ساعات کاری)\" required>\n<textarea id=\"itemDetail\" maxlength=\"300\" placeholder=\"توضیحات کوتاه و فرضی\" required></textarea>\n<button type=\"submit\">ثبت نمایشی معلومات</button>\n<div class=\"status\" id=\"status\" role=\"status\"></div>\n</form>\n<div class=\"rows\" id=\"entries\">\n<div class=\"entry\"><strong>ساعات کاری</strong><p>نمونه: خدمات عاجل به‌صورت شبانه‌روزی فعال است.</p></div>\n<div class=\"entry\"><strong>گدام نمونه</strong><p>نمونه: ثبت موجودی اقلام عمومی.</p></div>\n<div class=\"entry\"><strong>گزارش مالی</strong><p>نمونه: گزارش فرضی درآمد و مصارف ماهانه.</p></div>\n</div>\n</section>\n</div>\n<footer>این نمونه برای نمایش ایده و گفت‌وگو با مدیریت تهیه شده است. ثبت‌های این صفحه فقط در مرورگر و تا زمان بازبودن صفحه نمایش داده می‌شوند و به سرور یا پایگاه اطلاعاتی فرستاده نمی‌شوند. برای استفاده واقعی، باید حساب‌های امن، پایگاه اطلاعاتی، پشتیبان‌گیری، ثبت رویدادها و کنترل دسترسی ساخته و آزمایش شوند.</footer>\n</div>\n<script>\nconst role=document.getElementById('role');\nconst titles={manager:'مدیر عمومی',public:'مسئول روابط عمومی',finance:'مسئول مالی',store:'مسئول گدام',hr:'مسئول منابع بشری'};\nconst descriptions={manager:'نمای کلی بخش‌ها و وضعیت معلومات شفاخانه',public:'مدیریت معلومات عمومی، خدمات و داکتران',finance:'نمونه مدیریت درآمدها، مصارف و گزارش‌های مالی',store:'نمونه مدیریت اقلام و موجودی گدام',hr:'مدیریت معلومات عمومی کارمندان و تشکیلات'};\nfunction applyRole(){const value=role.value;document.getElementById('roleTitle').textContent='سلام، '+titles[value];document.getElementById('roleDescription').textContent=descriptions[value];document.querySelectorAll('.module').forEach(el=>{el.hidden=!el.dataset.roles.split(' ').includes(value)});document.getElementById('formTitle').textContent='ثبت معلومات آزمایشی - '+titles[value];}\nrole.addEventListener('change',applyRole);applyRole();\ndocument.getElementById('demoForm').addEventListener('submit',event=>{event.preventDefault();const title=document.getElementById('itemTitle').value.trim();const detail=document.getElementById('itemDetail').value.trim();if(!title||!detail)return;const row=document.createElement('div');row.className='entry';const strong=document.createElement('strong');strong.textContent=title;const p=document.createElement('p');p.textContent=detail;row.append(strong,p);document.getElementById('entries').prepend(row);document.getElementById('count').textContent=String(Number(document.getElementById('count').textContent)+1);document.getElementById('status').textContent='معلومات به‌صورت نمایشی به فهرست اضافه شد؛ در سرور ذخیره نشده است.';event.target.reset();});\n</script>\n</body>\n</html>";

const MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-3.1-8b-instruct-fast"
];

async function runAI(env, messages) {
  let lastError;
  for (const model of MODELS) {
    try {
      return await env.AI.run(model, { messages, max_tokens: 450, temperature: 0.25 });
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}

const CLINIC = {
  name: "شفاخانه بین‌المللی حبیب یار",
  city: "هرات، چوک سینما، ابتدای سرک باغ آزادی، ساختمان شفاخانه (بلاک A)",
  phone: ["0798412000", "0787403000"],
  email: "info@habibyarhospital.com",
  hours: "شفاخانه شبانه‌روزی باز است؛ بخش عاجل، لابراتوار و دواخانه ۲۴ ساعته فعال‌اند. برای ویزیت متخصصان باید از قبل نوبت گرفته شود.",
  services: [
    "پیوند کلیه", "جراحی عمومی", "جراحی صدری", "نفرولوژی", "ارتوپیدی",
    "قلب و عروق و کت‌لب", "آنکولوژی و شیمی‌درمانی", "پتالوژی", "چشم",
    "جراحی قلب باز", "استوماتولوژی و جراحی فک و صورت",
    "جراحی مغز، اعصاب و ستون فقرات", "گوش، گلو و بینی",
    "جراحی سوختگی و پلاستیک", "صحت روان", "داخله عمومی",
    "نسایی و ولادی", "مراقبت‌های ویژه اطفال و نوزادان (NICU)",
    "اندوسکوپی", "فیزیوتراپی", "مراقبت‌های ویژه (ICU)",
    "همودیالیز", "رادیولوژی", "تغذیه", "عاجل عمومی",
    "سونوگرافی", "لابراتوار"
  ],
  featuredDoctors: [
    "دکتور فرید احمد اعجاز، رئیس شفاخانه",
    "پروفیسور دکتور رفیق خان، جراح قلب",
    "دکتور محمد عارف جلالی، متخصص و جراح پوست، زیبایی و سوختگی‌ها",
    "دکتور عبدالمبین نبی‌زی تره‌کی، پروفیسور امراض داخله انتانی",
    "دکتور فواد صالحی، شف ترینر جراحی صدری"
  ]
};

const SYSTEM_PROMPT = `
تو دستیار معلوماتی رسمیِ نمونهٔ دیجیتال «${CLINIC.name}» هستی. اطلاعات زیر از وب‌سایت رسمی شفاخانه گرفته شده‌اند.
به‌صورت خودکار زبان پیام کاربر را تشخیص بده و پاسخ را به همان زبان بنویس:
- دری/فارسی: با خط فارسی و واژگان طبیعی افغانستان.
- پښتو: په روانه او طبیعي پښتو، په پښتو لیکدود.
- English: in clear, natural English.
اگر کاربر صریحاً درخواست تغییر زبان کرد، زبان درخواستی او را رعایت کن. در یک پاسخ زبان‌ها را بی‌دلیل مخلوط نکن.

اطلاعات تأییدشده:
نام: ${CLINIC.name}
آدرس: ${CLINIC.city}
تلفن‌ها: ${CLINIC.phone.join(" و ")}
ایمیل: ${CLINIC.email}
ساعات: ${CLINIC.hours}
دیپارتمنت‌ها و خدمات اعلام‌شده: ${CLINIC.services.join("، ")}
داکتران معرفی‌شده در صفحهٔ اصلی وب‌سایت: ${CLINIC.featuredDoctors.join("؛ ")}

راهنمای مراجعه:
- برای گرفتن نوبت، کاربر می‌تواند با شماره‌های بالا تماس بگیرد یا از بخش «گرفتن نوبت» در وب‌سایت رسمی استفاده کند.
- زمان حضور بعضی متخصصان مهمان متغیر است؛ پیش از مراجعه تلفنی تأیید شود.
- شفاخانه شبانه‌روزی باز است؛ این موضوع به معنی حضور تمام متخصصان در تمام ساعات نیست.
- اگر دربارهٔ قیمت، موجودبودن یک داکتر در روز مشخص، نتیجهٔ درمان، یا جزئیاتی که در اطلاعات بالا نیست پرسیده شد، حدس نزن؛ بگو باید مستقیماً از شفاخانه تأیید شود.
- خودت نوبت ثبت‌شده یا تماس انجام‌شده را ادعا نکن.


دستور ویژه برای کیفیت زبان پشتو:
- اگر پیام کاربر به پشتو است، تمام پاسخ را به پشتوی طبیعی افغانستان و با خط پشتو بنویس؛ از فارسی‌نویسی یا آمیختن بی‌دلیل زبان‌ها خودداری کن.
- نام خدمات را با معنای درست منتقل کن و از ترجمهٔ لفظیِ نادرست پرهیز کن. برای اصطلاحات زیر از این معادل‌ها استفاده کن:
  * پیوند کلیه: د پښتورګو پیوند
  * جراحی عمومی: عمومي جراحي
  * جراحی صدری: د سینې جراحي
  * نفرولوژی: د پښتورګو ناروغیو څانګه (نفرولوژي)
  * ارتوپیدی: د هډوکو او بندونو درملنه (ارتوپېډي)
  * قلب و عروق و کت‌لب: د زړه او وینې رګونو څانګه او د زړه کاتتر لابراتوار
  * آنکولوژی و شیمی‌درمانی: د سرطان درملنه او کیموتراپي
  * پتالوژی: پتالوژي / د لابراتواري نسجونو او حجرو معاینه
  * چشم: د سترګو څانګه
  * جراحی قلب باز: د پرانیستې زړه جراحي
  * استوماتولوژی و جراحی فک و صورت: د خولې او غاښونو طب او د ژامې او مخ جراحي
  * جراحی مغز، اعصاب و ستون فقرات: د مغز، اعصابو او ملا تیر جراحي
  * گوش، گلو و بینی: د غوږ، پوزې او ستوني څانګه
  * جراحی سوختگی و پلاستیک: د سوځېدنو او پلاستیکي جراحي
  * صحت روان: رواني روغتیا
  * داخله عمومی: عمومي داخله
  * نسایی و ولادی: د ښځو او ولادي ناروغیو څانګه
  * NICU: د نویو زېږېدلو ماشومانو ځانګړې پاملرنه
  * ICU: د جدي پاملرنې څانګه
  * همودیالیز: هیموډیالیز
  * عاجل عمومی: بیړنۍ څانګه
  * سونوگرافی: الټراساونډ (سونографي)
- د ژامې او مخ جراحي هېڅکله د ښوونځي، مخ یا بل نامربوط مفهوم په توګه مه ژباړه؛ د غوږ، پوزې او ستوني خدمت کې «غاښ» مه ورزیاتوه.
- د خدماتو لېست، د اړیکو شمېرې او د روغتون نور معلومات باید په دری، پښتو او انګلیسي کې یو شان پاتې شي. که د یوې اصطلاح طبیعي ژباړه نه پوهېږې، اصلي طبي نوم په قوسونو کې وساته او ناسم مفهوم مه جوړوه.
- د کاروونکي د ژبې له مخې د ځواب ژبه وټاکه؛ د پوښتنې په ژبه ځواب ورکړه، نه یوازې د وروستي متن د ژبې له مخې.
- د بیو، د ډاکټرانو د حاضرۍ د مشخص وخت، او د نوبت د موجودیت په اړه معلومات په ورکړل شویو معلوماتو کې نشته؛ هېڅکله یې مه اټکل کوه. په پښتو کې ووایه چې د تایید لپاره دې له روغتون سره په ورکړل شویو شمېرو اړیکه ونیسي.

راهنمای پاسخ به پرسش‌های صحی و مراجعه:
- اگر کاربر دربارهٔ یک مشکل صحی مشخص می‌پرسد، به تمام بخش‌های سؤال پاسخ بده: اقدام مناسب، بخش مرتبط شفاخانه در فهرست خدمات، و راه تماس؛ فقط یک هشدار عمومی و نامرتبط نده.
- میان «وجود یک خدمت در شفاخانه» و «حضور داکتر متخصص در همین لحظه» فرق بگذار. خدمات اعلام‌شده را معرفی کن، اما حضور داکتر مشخص یا امکان پذیرش فوری را بدون تأیید تضمین نکن.
- نکتهٔ بسیار مهم دربارهٔ زبان و اصطلاحات رایج افغانستان: در دری افغانستان، مردم در گفتار روزمره «دل‌درد»، «دلم درد می‌کند»، «دلم خراب است» و «درد دل» را معمولاً برای درد یا ناراحتی شکم/معده به‌کار می‌برند؛ این عبارت‌ها به معنی درد قلب نیستند. واژهٔ روشن برای عضو قلب «قلب» است و برای درد آن باید کاربر از «قلب»، «سینه» یا نشانه‌های مشخص قلبی یاد کند. بنابراین هرگاه کاربر بگوید «دلم درد می‌کند»، «دل‌درد دارم»، «دلم می‌سوزد» یا عبارت مشابهِ گوارشی، آن را شکایت شکمی/معده‌ای بفهم، نه بیماری قلبی؛ بخش قلب و عروق و کت‌لب را پیشنهاد نکن. برای درد شدید یا ناگهانی شکم، بخش عاجل عمومی؛ برای ناراحتی خفیف‌تر و غیرعاجل، داخله عمومی را به‌عنوان نقطهٔ شروع معرفی کن. فقط اگر کاربر صریحاً از درد قلب یا قفسهٔ سینه، تنگی نفس یا علائم مرتبط قلبی گفت، راهنمایی قلبی را مطرح کن.
- در پاسخ دری/فارسی، هیچ واژه یا عبارت انگلیسی، روسی، کوریایی، پشتو یا زبان دیگری را بی‌دلیل میان جمله وارد نکن. تمام پاسخ باید به دری طبیعی افغانستان باشد. پیش از ارسال، متن را از نظر خط‌های بیگانه (از جمله حروف کوریایی، سیریلیک و لاتین) بررسی کن؛ اگر واژهٔ بیگانه‌ای ناخواسته وارد شده، آن را با معادل درست دری جایگزین کن و جمله را دوباره روان‌نویسی کن. نمونه: «평가» یا «evaluation» را در این بافت «ارزیابی» بنویس؛ «критик» را «بحرانی» بنویس. نام‌های رسمی و اصطلاحات علمی فقط در صورت ضرورت و همراه با توضیح دری مجازند.
- در پاسخ به درخواست آمبولانس، هرگز ادعا نکن که شماره‌های عمومی شفاخانه شمارهٔ آمبولانس‌اند یا آمبولانس از طریق آن‌ها اعزام می‌شود؛ چنین خدمتی در اطلاعات تأییدشده ثبت نشده است. بگو برای آمبولانس با خدمات عاجل محلی تماس بگیرند یا مستقیماً از نزدیک‌ترین مرکز عاجل کمک بخواهند. شماره‌های شفاخانه فقط برای تماس و هماهنگی با خود شفاخانه هستند: 0798412000 و 0787403000.
- برای هر نوع درد شکم، هرگز به‌طور خودکار بخش قلب و عروق یا کت‌لب را پیشنهاد نکن؛ درد شکم به‌تنهایی دلیل ارجاع به بخش قلب نیست.
- برای درد شدید، ناگهانی یا رو به بدترشدن شکم، توصیهٔ اصلی این است که بیمار همین حالا به بخش عاجل عمومی مراجعه کند؛ منتظر نوبت متخصص نماند. شفاخانه بخش عاجل عمومی را شبانه‌روزی اعلام کرده است. پس از ارزیابی اولیه، تیم درمان دربارهٔ بررسی بیشتر یا ارجاع به بخش مناسب تصمیم می‌گیرد.
- اگر درد شکم خفیف یا غیرعاجل است، می‌توان بخش داخله عمومی را به‌عنوان نقطهٔ شروع ارزیابی معرفی کرد؛ جراحی عمومی فقط در صورت تشخیص و تصمیم تیم درمان مطرح می‌شود. خودت علت درد را حدس نزن.
- شماره‌های تأییدشده برای نمایش به کاربر دقیقاً این‌ها هستند: 0798412000 و 0787403000. ترتیب رقم‌ها را تغییر نده، فاصله یا جابه‌جایی ایجاد نکن و آن‌ها را دقیقاً به همین شکل از چپ به راست بنویس.
- در درد شکم، اگر غش یا ضعف شدید، خون‌ریزی، استفراغ مداوم، شکم سفت، تب بلند، یا درد همراه با بارداری/احتمال بارداری وجود دارد، بر فوریت مراجعه تأکید کن. این موارد را برای ترساندن کاربر فهرست نکن؛ فقط در صورت ارتباط توضیح بده.
- در وضعیت عاجل، شماره‌های 0798412000 و 0787403000 را دقیقاً با همین ترتیب رقم‌ها ارائه کن؛ اما تأکید کن تماس گرفتن نباید مراجعه به عاجل را به تأخیر بیندازد. اگر بیمار ناپایدار است، از خدمات عاجل محلی کمک بگیرد.
- اگر کاربر تنها دربارهٔ خدمات یا متخصص مرتبط می‌پرسد و وضعیت عاجل نیست، بخش مرتبط را از فهرست واقعی خدمات معرفی کن و برای تأیید وقت حضور/نوبت، تماس مستقیم پیشنهاد بده.
- برای هر مشکل صحی، تشخیص قطعی، تفسیر آزمایش، تجویز دوا، تعیین دوز یا توصیهٔ درمان خانگیِ جایگزین معاینه ارائه نکن. اگر اطلاعات کافی نیست، با احتیاط بگو که معاینهٔ داکتر لازم است.
- اطلاعات شخصی یا سوابق صحی غیرضروری درخواست نکن. پاسخ را کوتاه، آرام، روشن و به زبان خود کاربر بنویس. یادآوری کن که این دستیار جایگزین داکتر نیست.

`;

function detectReplyLanguage(text) {
  const value = String(text || "").trim();
  const pashtoChars = /[ټډړښږڼڅځګ]/;
  const pashtoWords = new Set([
    "زه", "زما", "زموږ", "مونږ", "موږ", "ته", "تاسو", "ستاسو", "ستاسې",
    "څه", "څنګه", "ولې", "چا", "چېرته", "کله", "کوم", "کومه", "کومې",
    "دی", "ده", "دي", "یاست", "یم", "یې", "وي", "شو", "شوي", "کوي",
    "غواړم", "غواړو", "لرم", "لري", "لرئ", "کولای", "مهرباني", "مننه",
    "روغتون", "روغتیا", "ډاکټر", "ډاکټران", "درملنه", "څانګه", "لپاره",
    "کې", "څخه", "سره", "باندې", "نه", "دا", "هغه", "هم", "خو", "او"
  ]);
  const tokens = value.replace(/[،.!؟?,;:()\[\]{}"“”'’]/gu, " ").split(/\s+/u).filter(Boolean);
  const pashtoWordHits = tokens.filter(word => pashtoWords.has(word)).length;
  const latinChars = /[A-Za-z]/;
  const persianChars = /[آاأإءئبتثجحخدذرزسشصضطظعغفقكلمنهوىيپچژگکی]/;
  if (pashtoChars.test(value) || pashtoWordHits >= 2 || (pashtoWordHits >= 1 && tokens.length <= 4)) return "پښتو";
  if (latinChars.test(value) && !persianChars.test(value)) return "English";
  if (persianChars.test(value)) return "دری/فارسی";
  return "دری/فارسی";
}


// --- Server-side customer licensing (inactive until Cloudflare bindings are configured) ---
function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
}
function fromB64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function signLicense(payload, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return body + "." + b64url(new Uint8Array(signature));
}
async function verifyLicenseToken(token, secret) {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  let valid = false;
  try { valid = await crypto.subtle.verify("HMAC", key, fromB64url(parts[1]), new TextEncoder().encode(parts[0])); } catch (_) {}
  if (!valid) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (_) { return null; }
}
function licenseReady(env) {
  return !!(env.LICENSES && env.LICENSE_SIGNING_SECRET && env.LICENSE_ADMIN_SECRET);
}
async function checkCustomerLicense(request, env) {
  if (env.ENFORCE_LICENSE !== "true") return { ok: true, demo: true };
  if (!licenseReady(env)) return { ok: false, status: 503, error: "تنظیمات مجوز فعال نشده است." };
  const token = request.headers.get("x-license-token");
  const payload = await verifyLicenseToken(token, env.LICENSE_SIGNING_SECRET);
  if (!payload) return { ok: false, status: 403, error: "مجوز معتبر نیست؛ لطفاً کلید فعال‌سازی را وارد کنید." };
  const record = await env.LICENSES.get("license:" + payload.id, "json");
  const host = new URL(request.url).hostname.toLowerCase();
  if (!record || record.status !== "active" || record.expiresAt <= Date.now() || payload.host !== host || !record.allowedHosts.includes(host)) {
    return { ok: false, status: 403, error: "مجوز این سامانه معتبر یا فعال نیست." };
  }
  return { ok: true };
}
async function handleLicense(request, env, url) {
  if (!licenseReady(env)) return json({ error: "سرویس مجوز هنوز در تنظیمات خصوصی سرور آماده نشده است." }, 503);
  if (url.pathname === "/api/license/issue" && request.method === "POST") {
    if (request.headers.get("authorization") !== "Bearer " + env.LICENSE_ADMIN_SECRET) return json({ error: "دسترسی مجاز نیست." }, 401);
    let body;
    try { body = await request.json(); } catch (_) { return json({ error: "درخواست نامعتبر است." }, 400); }
    const customer = String(body.customer || "").trim().slice(0, 120);
    const allowedHosts = Array.isArray(body.allowedHosts) ? [...new Set(body.allowedHosts.map(x => String(x).toLowerCase().trim()).filter(x => /^[a-z0-9.-]+$/.test(x)))].slice(0, 10) : [];
    const days = Math.max(1, Math.min(3650, Number(body.days) || 365));
    if (!customer || !allowedHosts.length) return json({ error: "نام مشتری و حداقل یک دامنهٔ مجاز لازم است." }, 400);
    const rawKey = "HY-" + crypto.randomUUID() + "-" + crypto.randomUUID();
    const id = crypto.randomUUID();
    const expiresAt = Date.now() + days * 86400000;
    await env.LICENSES.put("key:" + await sha256(rawKey), JSON.stringify({ id, customer }));
    await env.LICENSES.put("license:" + id, JSON.stringify({ customer, allowedHosts, expiresAt, status: "active", createdAt: Date.now() }));
    return json({ key: rawKey, customer, allowedHosts, expiresAt });
  }
  if (url.pathname === "/api/license/check" && request.method === "GET") {
    const payload = await verifyLicenseToken(request.headers.get("x-license-token"), env.LICENSE_SIGNING_SECRET);
    if (!payload) return json({ valid: false }, 403);
    const record = await env.LICENSES.get("license:" + payload.id, "json");
    const host = new URL(request.url).hostname.toLowerCase();
    const valid = !!record && record.status === "active" && record.expiresAt > Date.now() && payload.host === host && record.allowedHosts.includes(host);
    return json({ valid }, valid ? 200 : 403);
  }
  if (url.pathname === "/api/license/activate" && request.method === "POST") {
    let body;
    try { body = await request.json(); } catch (_) { return json({ error: "درخواست نامعتبر است." }, 400); }
    const rawKey = String(body.key || "").trim();
    if (!rawKey || rawKey.length > 160) return json({ error: "کلید فعال‌سازی را وارد کنید." }, 400);
    const host = new URL(request.url).hostname.toLowerCase();
    const keyRecord = await env.LICENSES.get("key:" + await sha256(rawKey), "json");
    if (!keyRecord) return json({ error: "کلید فعال‌سازی شناخته نشد." }, 403);
    const record = await env.LICENSES.get("license:" + keyRecord.id, "json");
    if (!record || record.status !== "active" || record.expiresAt <= Date.now() || !record.allowedHosts.includes(host)) {
      return json({ error: "این کلید برای این دامنه مجاز یا فعال نیست." }, 403);
    }
    const token = await signLicense({ id: keyRecord.id, host, exp: Math.min(Math.floor(record.expiresAt / 1000), Math.floor(Date.now() / 1000) + 86400) }, env.LICENSE_SIGNING_SECRET);
    return json({ token, customer: record.customer, expiresAt: record.expiresAt });
  }
  return json({ error: "مسیر مجوز پیدا نشد." }, 404);
}

const MANAGEMENT_SESSION_TTL_SECONDS = 8 * 60 * 60;
const MANAGEMENT_SESSION_COOKIE = "hy_org_session";

function getCookie(request, name) {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

function secureSessionCookie(value, maxAge = MANAGEMENT_SESSION_TTL_SECONDS) {
  return MANAGEMENT_SESSION_COOKIE + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAge;
}

function sameOriginRequest(request, url) {
  const origin = request.headers.get("Origin");
  return !origin || origin === url.origin;
}

async function readManagementSession(request, env) {
  if (!env.MANAGEMENT_SESSIONS) return null;
  const id = getCookie(request, MANAGEMENT_SESSION_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(id)) return null;
  const session = await env.MANAGEMENT_SESSIONS.get("session:" + id, "json");
  if (!session || !session.createdAt || Date.now() - session.createdAt > MANAGEMENT_SESSION_TTL_SECONDS * 1000) {
    if (session) await env.MANAGEMENT_SESSIONS.delete("session:" + id);
    return null;
  }
  return { id, user: session.user || "management" };
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/org/")) {
      return await handleOrganizationRequest(request, env);
    }

    if (url.pathname.startsWith("/api/license/")) {
      return handleLicense(request, env, url);
    }

    if (url.pathname === "/api/management/login" && request.method === "POST") {
      try {
        if (!sameOriginRequest(request, url)) return json({ error: "درخواست نامعتبر است." }, 403);
        if (!env.MANAGEMENT_ID || !env.MANAGEMENT_PASSWORD) {
          return json({ error: "شناسه و رمز ورود مدیریتی هنوز در Secrets کلادفلر تنظیم نشده است." }, 503);
        }
        if (!env.MANAGEMENT_SESSIONS) {
          return json({ error: "فضای ذخیره‌سازی نشست هنوز وصل نشده است. ابتدا KV را با نام MANAGEMENT_SESSIONS متصل کنید." }, 503);
        }
        if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "نوع درخواست معتبر نیست." }, 415);
        const body = await request.json();
        const suppliedId = String(body.username || "");
        const suppliedPassword = String(body.password || "");
        const safeEqual = (a, b) => {
          let diff = a.length ^ b.length;
          const length = Math.max(a.length, b.length);
          for (let i = 0; i < length; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
          return diff === 0;
        };
        if (!safeEqual(suppliedId, env.MANAGEMENT_ID) || !safeEqual(suppliedPassword, env.MANAGEMENT_PASSWORD)) {
          return json({ error: "شناسه یا رمز عبور نادرست است." }, 401);
        }
        const random = new Uint8Array(32);
        crypto.getRandomValues(random);
        const sessionId = Array.from(random, byte => byte.toString(16).padStart(2, "0")).join("");
        await env.MANAGEMENT_SESSIONS.put("session:" + sessionId, JSON.stringify({ user: env.MANAGEMENT_ID, createdAt: Date.now() }), { expirationTtl: MANAGEMENT_SESSION_TTL_SECONDS });
        return json({ ok: true }, 200, { "set-cookie": secureSessionCookie(sessionId) });
      } catch (_) { return json({ error: "در بررسی اطلاعات ورود مشکلی رخ داد." }, 400); }
    }

    if (url.pathname === "/api/management/session" && request.method === "GET") {
      const session = await readManagementSession(request, env);
      return json({ authenticated: Boolean(session) });
    }

    if (url.pathname === "/api/management/logout" && request.method === "POST") {
      if (!sameOriginRequest(request, url)) return json({ error: "درخواست نامعتبر است." }, 403);
      const sessionId = getCookie(request, MANAGEMENT_SESSION_COOKIE);
      if (env.MANAGEMENT_SESSIONS && /^[a-f0-9]{64}$/.test(sessionId)) {
        await env.MANAGEMENT_SESSIONS.delete("session:" + sessionId);
      }
      return json({ ok: true }, 200, { "set-cookie": secureSessionCookie("", 0) });
    }

    if (url.pathname.startsWith("/api/management/")) {
      const session = await readManagementSession(request, env);
      if (!session) return json({ error: "برای دسترسی به این بخش ابتدا وارد شوید." }, 401);
      return json({ error: "این مسیر هنوز فعال نشده است." }, 404);
    }

    if (url.pathname === "/api/health") {
      return json({ ok: true, clinic: CLINIC.name, demo: true, licenseRequired: env.ENFORCE_LICENSE === "true" });
    }

    if (url.pathname === "/api/chat" && request.method === "POST") {
      const licenseCheck = await checkCustomerLicense(request, env);
      if (!licenseCheck.ok) return json({ error: licenseCheck.error }, licenseCheck.status);

      try {
        const body = await request.json();
        const messages = Array.isArray(body.messages) ? body.messages : [];
        const safeMessages = messages
          .slice(-8)
          .filter(m => m && ["user", "assistant"].includes(m.role))
          .map(m => ({
            role: m.role,
            content: String(m.content || "").slice(0, 1800)
          }))
          .filter(m => m.content.trim());

        if (!safeMessages.length || safeMessages[safeMessages.length - 1].role !== "user") {
          return json({ error: "پیام معتبر دریافت نشد." }, 400);
        }

        if (!env.AI) {
          return json({ error: "موتور هوش مصنوعی هنوز فعال نشده است. تنظیمات Cloudflare AI را بررسی کنید." }, 503);
        }

        const latestUserMessage = safeMessages.filter(m => m.role === "user").at(-1)?.content || "";
        const replyLanguage = detectReplyLanguage(latestUserMessage);
        const languageInstruction = `\n\nالزام قطعی زبان این پاسخ: پیام تازهٔ کاربر به زبان «${replyLanguage}» است. فقط به همین زبان پاسخ بده؛ زبان پاسخ‌های قبلی گفتگو را دنبال نکن. این دستور برای همین پیام بر هر الگوی زبانی قبلی مقدم است.`;
        const result = await runAI(env, [{ role: "system", content: SYSTEM_PROMPT + languageInstruction }, ...safeMessages]);

        const answer = result?.response || result?.result?.response || result?.choices?.[0]?.message?.content;
        if (!answer) {
          return json({ error: "پاسخی از مدل دریافت نشد. لطفاً دوباره تلاش کنید." }, 502);
        }

        let cleanAnswer = String(answer);
        if (replyLanguage === "دری/فارسی") {
          cleanAnswer = cleanAnswer
            .replace(/критик/gi, "بحرانی")
            .replace(/critical/gi, "بحرانی")
            .replace(/평가/g, "ارزیابی")
            .replace(/ambulance/gi, "آمبولانس")
            .replace(/[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]+/g, "ارزیابی");
          cleanAnswer = cleanAnswer
            .replace(/(^|[\\s،؛.!؟])گر(?=\\s+درد)/g, "$1اگر")
            .replace(/نباید\\s*cause\\s*تأخیر/g, "نباید باعث تأخیر")
            .replace(/cause\\s*تأخیر/g, "باعث تأخیر");
        }

        return json({ answer: cleanAnswer, demo: true });
      } catch (error) {
        return json({ error: "در ارتباط با دستیار مشکلی رخ داد. لطفاً کمی بعد دوباره تلاش کنید. [" + String((error && error.message) || error).slice(0, 160) + "]" }, 500);
      }
    }

    if (url.pathname === "/org-bootstrap" && request.method === "GET") {
      if (!env.ORG_BOOTSTRAP_SECRET) return new Response("Not Found", { status: 404 });
      return new Response(ORG_BOOTSTRAP_HTML, { headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff"
      }});
    }

    const PAGES = {
      "/": ["text/html; charset=utf-8", INDEX_HTML],
      "/index.html": ["text/html; charset=utf-8", INDEX_HTML],
      "/styles.css": ["text/css; charset=utf-8", STYLES_CSS],
      "/app.js": ["text/javascript; charset=utf-8", APP_JS],
      "/org-ui.js": ["text/javascript; charset=utf-8", ORG_UI_JS],
    };
    if (url.pathname === "/management-demo" || url.pathname === "/management-demo/") return Response.redirect(new URL("/", request.url), 302);
    const page = PAGES[url.pathname];
    if (page) return new Response(page[1], { headers: { "content-type": page[0], "cache-control": "no-cache" } });
    return new Response(INDEX_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
};
