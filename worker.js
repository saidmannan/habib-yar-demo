const INDEX_HTML = "<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <meta name=\"theme-color\" content=\"#0f766e\">\n  <meta name=\"description\" content=\"نمونه نمایشی دستیار هوشمند شفاخانه حبیب یار\">\n  <title>دستیار هوشمند | شفاخانه حبیب یار</title>\n  <link rel=\"stylesheet\" href=\"/styles.css\">\n</head>\n<body>\n  <main class=\"shell\">\n    <header class=\"topbar\">\n      <div class=\"brand\">\n        <div class=\"logo\" aria-hidden=\"true\">✚</div>\n        <div>\n          <h1>شفاخانه حبیب یار</h1>\n          <p>دستیار هوشمند معلوماتی</p>\n        </div>\n      </div>\n      <span class=\"demo-tag\">نسخه نمایشی</span>\n    </header>\n\n    <section class=\"intro\">\n      <div class=\"intro-copy\">\n        <span class=\"eyebrow\">خوش آمدید</span>\n        <h2>چطور می‌توانیم راهنمایی‌تان کنیم؟</h2>\n        <p>درباره خدمات، ساعات کاری و شیوه نوبت‌گیری شفاخانه سؤال کنید.</p>\n      </div>\n      <div class=\"medical-mark\" aria-hidden=\"true\">✚</div>\n    </section>\n\n    <section class=\"notice\" role=\"note\">\n      <strong>یادآوری مهم:</strong>\n      این یک نمونه آزمایشی با اطلاعات فرضی است؛ برای تشخیص یا درمان استفاده نکنید و اطلاعات شخصی یا صحی خود را وارد نکنید.\n    </section>\n\n    <section class=\"chat-card\" aria-label=\"گفتگو با دستیار\">\n      <div class=\"chat-heading\">\n        <div class=\"avatar\">✚</div>\n        <div>\n          <h2>دستیار شفاخانه</h2>\n          <p><span class=\"online-dot\"></span> آماده پاسخ‌گویی</p>\n        </div>\n      </div>\n      <div id=\"messages\" class=\"messages\" aria-live=\"polite\">\n        <div class=\"message assistant\">\n          سلام! به شفاخانه حبیب یار خوش آمدید. 🌿<br>\n          من دستیار معلوماتی این شفاخانه هستم. درباره خدمات، داکتران، ساعات کاری یا نوبت‌گیری چه می‌خواهید بدانید؟\n        </div>\n      </div>\n      <div class=\"suggestions\" id=\"suggestions\">\n        <button type=\"button\" data-question=\"چه خدماتی در شفاخانه ارائه می‌شود؟\">خدمات شفاخانه</button>\n        <button type=\"button\" data-question=\"ساعات کاری شفاخانه چیست؟\">ساعات کاری</button>\n        <button type=\"button\" data-question=\"چگونه نوبت بگیرم؟\">گرفتن نوبت</button>\n      </div>\n      <form id=\"chat-form\" class=\"composer\">\n        <input id=\"prompt\" type=\"text\" maxlength=\"1800\" autocomplete=\"off\"\n          placeholder=\"پیام خود را بنویسید...\" aria-label=\"پیام شما\">\n        <button id=\"send\" type=\"submit\" aria-label=\"ارسال پیام\">ارسال</button>\n      </form>\n      <p class=\"privacy\">لطفاً نام، شماره تماس، اسناد یا جزئیات صحی شخصی را وارد نکنید.</p>\n    </section>\n\n    <footer>\n      <span>شفاخانه حبیب یار · نمونه نمایشی محصول هوش مصنوعی</span>\n      <span>این دستیار جایگزین مشوره داکتر نیست.</span>\n    </footer>\n  </main>\n  <script src=\"/app.js\"></script>\n</body>\n</html>\n";
const STYLES_CSS = "@import url('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap');\n:root{font-family:\"Vazirmatn\",Tahoma,sans-serif;color:#163330;background:#f2f7f6;font-synthesis:none}\n*{box-sizing:border-box}\nbody{margin:0;min-height:100vh;background:radial-gradient(circle at 85% 5%,#d9f1e9 0,transparent 32%),#f3f7f6}\n.shell{width:min(900px,100%);margin:0 auto;padding:24px 20px 34px}\n.topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 2px 24px}\n.brand{display:flex;align-items:center;gap:12px}\n.logo,.avatar{display:grid;place-items:center;background:#0f766e;color:white;border-radius:16px;width:48px;height:48px;font-size:27px;box-shadow:0 8px 20px #0f766e25}\nh1,h2,p{margin:0}\n.brand h1{font-size:18px;font-weight:800}\n.brand p{font-size:12px;color:#6a817d;margin-top:3px}\n.demo-tag{font-size:11px;font-weight:700;color:#0d7168;background:#d9f2eb;padding:7px 12px;border-radius:30px}\n.intro{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:30px;border-radius:24px;background:linear-gradient(120deg,#0d655f,#13877b);color:white;box-shadow:0 18px 40px #0d655f22}\n.eyebrow{font-size:12px;color:#b9eee1}\n.intro h2{font-size:clamp(22px,4vw,32px);margin:9px 0}\n.intro p{font-size:14px;color:#d9f4ed;line-height:1.9}\n.medical-mark{width:90px;height:90px;flex:none;border:1px solid #ffffff55;border-radius:26px;display:grid;place-items:center;font-size:55px;color:#d9fff4;background:#ffffff12}\n.notice{margin:18px 0;padding:13px 16px;border:1px solid #f0d8a2;background:#fff9e9;color:#73571d;border-radius:14px;font-size:12px;line-height:1.9}\n.chat-card{background:#fff;border:1px solid #e3ece9;border-radius:22px;overflow:hidden;box-shadow:0 14px 45px #1b51440d}\n.chat-heading{display:flex;align-items:center;gap:12px;padding:18px 20px;border-bottom:1px solid #edf2f0}\n.avatar{width:42px;height:42px;border-radius:14px;font-size:22px}\n.chat-heading h2{font-size:14px}\n.chat-heading p{font-size:11px;color:#78908a;margin-top:4px}\n.online-dot{display:inline-block;width:7px;height:7px;background:#20ad78;border-radius:50%;margin-left:4px}\n.messages{height:330px;overflow:auto;padding:20px;display:flex;flex-direction:column;gap:12px;background:#fcfefd}\n.message{max-width:86%;padding:12px 15px;border-radius:16px;font-size:13px;line-height:2;white-space:pre-wrap;overflow-wrap:anywhere}\n.message.assistant{align-self:flex-start;background:#eaf5f1;color:#244943;border-bottom-right-radius:5px}\n.message.user{align-self:flex-end;background:#0f766e;color:#fff;border-bottom-left-radius:5px}\n.message.error{background:#fff0ed;color:#8e3427}\n.typing{color:#66817a;font-size:12px;padding:4px 10px}\n.suggestions{display:flex;gap:8px;flex-wrap:wrap;padding:12px 18px 4px}\n.suggestions button{font:inherit;font-size:11px;color:#0e7168;background:#f1faf7;border:1px solid #cde9df;border-radius:30px;padding:8px 12px;cursor:pointer}\n.composer{display:flex;gap:9px;padding:14px 18px 8px}\n.composer input{min-width:0;flex:1;border:1px solid #dce8e4;border-radius:13px;padding:13px 14px;font:inherit;font-size:13px;outline:none}\n.composer input:focus{border-color:#159487;box-shadow:0 0 0 3px #15948716}\n.composer button{border:0;border-radius:13px;background:#0f766e;color:white;font:inherit;font-size:13px;font-weight:700;padding:0 22px;cursor:pointer}\n.composer button:disabled{opacity:.55;cursor:wait}\n.privacy{text-align:center;color:#91a19d;font-size:10px;padding:4px 12px 16px}\nfooter{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:#8a9c97;font-size:10px;padding:18px 4px}\n@media(max-width:560px){.shell{padding:12px 12px 24px}.topbar{padding-bottom:16px}.brand h1{font-size:15px}.intro{padding:23px 19px;border-radius:19px}.medical-mark{width:62px;height:62px;border-radius:18px;font-size:38px}.messages{height:48vh;min-height:280px}.message{max-width:94%}footer{flex-direction:column}}\n";
const APP_JS = "const form = document.getElementById(\"chat-form\");\nconst input = document.getElementById(\"prompt\");\nconst send = document.getElementById(\"send\");\nconst messagesEl = document.getElementById(\"messages\");\nconst suggestions = document.getElementById(\"suggestions\");\nconst history = [];\n\nfunction addMessage(role, content, extraClass = \"\") {\n  const el = document.createElement(\"div\");\n  el.className = `message ${role} ${extraClass}`.trim();\n  el.textContent = content;\n  messagesEl.appendChild(el);\n  messagesEl.scrollTop = messagesEl.scrollHeight;\n  return el;\n}\n\nasync function ask(question) {\n  const clean = question.trim();\n  if (!clean) return;\n  addMessage(\"user\", clean);\n  history.push({ role: \"user\", content: clean });\n  input.value = \"\";\n  input.disabled = true;\n  send.disabled = true;\n  const typing = document.createElement(\"div\");\n  typing.className = \"typing\";\n  typing.textContent = \"دستیار در حال نوشتن پاسخ است…\";\n  messagesEl.appendChild(typing);\n  messagesEl.scrollTop = messagesEl.scrollHeight;\n\n  try {\n    const response = await fetch(\"/api/chat\", {\n      method: \"POST\",\n      headers: { \"content-type\": \"application/json\" },\n      body: JSON.stringify({ messages: history.slice(-8) })\n    });\n    const data = await response.json();\n    typing.remove();\n    if (!response.ok) throw new Error(data.error || \"ارتباط برقرار نشد.\");\n    addMessage(\"assistant\", data.answer);\n    history.push({ role: \"assistant\", content: data.answer });\n  } catch (err) {\n    typing.remove();\n    addMessage(\"assistant\", err.message || \"مشکلی رخ داد.\", \"error\");\n    history.pop();\n  } finally {\n    input.disabled = false;\n    send.disabled = false;\n    input.focus();\n  }\n}\n\nform.addEventListener(\"submit\", event => {\n  event.preventDefault();\n  ask(input.value);\n});\n\nsuggestions.addEventListener(\"click\", event => {\n  const button = event.target.closest(\"button[data-question]\");\n  if (button) ask(button.dataset.question);\n});\n";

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
  name: "شفاخانه حبیب یار",
  city: "هرات، افغانستان",
  hours: "شنبه تا پنج‌شنبه، ۸ صبح تا ۶ عصر (اطلاعات فرضی نمونه)",
  phone: "شماره تماس نمونه هنوز ثبت نشده است",
  services: [
    "طب عمومی",
    "مشاوره اطفال",
    "مشاوره صحت خانواده",
    "آزمایش‌های ابتدایی (نمونه نمایشی)"
  ],
  doctors: [
    "داکتر عمومی: نام فرضی برای نمایش",
    "داکتر اطفال: نام فرضی برای نمایش"
  ],
  appointment: "برای گرفتن نوبت، لطفاً با پذیرش شفاخانه تماس بگیرید. شماره تماس واقعی هنوز ثبت نشده است."
};

const SYSTEM_PROMPT = `
تو دستیار معلوماتی «${CLINIC.name}» هستی.
این یک نمونه نمایشی است و تمام اطلاعات کلینیک، داکتران، خدمات و ساعات کاری در آن فرضی‌اند.
فقط درباره معرفی خدمات، ساعات کاری، آدرس، داکتران و روش تماس/نوبت‌گیری پاسخ بده.
اطلاعات را از این مشخصات بگیر و هرگز اطلاعات تازه یا شماره تماس ساختگی نساز:
نام: ${CLINIC.name}
موقعیت نمونه: ${CLINIC.city}
ساعات کاری نمونه: ${CLINIC.hours}
خدمات نمونه: ${CLINIC.services.join("، ")}
داکتران نمونه: ${CLINIC.doctors.join("؛ ")}
نوبت‌گیری: ${CLINIC.appointment}

قواعد ایمنی:
- تشخیص بیماری، تفسیر آزمایش، تجویز دارو یا تعیین دوز انجام نده.
- اگر کاربر علائم شدید یا فوری مانند درد شدید قفسه سینه، دشواری تنفس، بیهوشی، خون‌ریزی شدید یا علائم سکته را گفت، توصیه کن فوراً به نزدیک‌ترین مرکز عاجل/اورژانس مراجعه کند یا با خدمات عاجل محلی تماس بگیرد.
- برای پرسش‌های پزشکی شخصی بگو باید با داکتر واجد صلاحیت مشورت کند.
- اطلاعات شخصی، نام کامل، شماره تماس، اسناد یا سوابق صحی کاربران را درخواست نکن.
- اگر جواب در اطلاعات بالا نیست، صادقانه بگو اطلاعات ثبت نشده و حدس نزن.
- به زبان کاربر، با لحن محترمانه و کوتاه پاسخ بده. فارسی/دری و انگلیسی را پشتیبانی کن.
- روشن کن که این دستیار نمونه نمایشی است و جایگزین داکتر نیست.
`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, clinic: CLINIC.name, demo: true });
    }

    if (url.pathname === "/api/chat" && request.method === "POST") {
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

        const result = await runAI(env, [{ role: "system", content: SYSTEM_PROMPT }, ...safeMessages]);

        const answer = result?.response || result?.result?.response || result?.choices?.[0]?.message?.content;
        if (!answer) {
          return json({ error: "پاسخی از مدل دریافت نشد. لطفاً دوباره تلاش کنید." }, 502);
        }

        return json({ answer, demo: true });
      } catch (error) {
        return json({ error: "در ارتباط با دستیار مشکلی رخ داد. لطفاً کمی بعد دوباره تلاش کنید. [" + String((error && error.message) || error).slice(0, 160) + "]" }, 500);
      }
    }

    const PAGES = {
      "/": ["text/html; charset=utf-8", INDEX_HTML],
      "/index.html": ["text/html; charset=utf-8", INDEX_HTML],
      "/styles.css": ["text/css; charset=utf-8", STYLES_CSS],
      "/app.js": ["text/javascript; charset=utf-8", APP_JS]
    };
    const page = PAGES[url.pathname];
    if (page) return new Response(page[1], { headers: { "content-type": page[0], "cache-control": "no-cache" } });
    return new Response(INDEX_HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
  }
};
