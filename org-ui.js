(() => {
  const $ = id => document.getElementById(id);
  const form = $("org-login-form"), loginPanel=$("organization-login"), orgView=$("organization-view");
  const loginMessage=$("org-login-message"), loginButton=$("org-login-submit");
  let currentUser=null;
  let chatCard=null, chatCardHomeParent=null, chatCardHomeNext=null;
  function hideChatCard(){if(!chatCard)return;chatCard.hidden=true;chatCard.style.setProperty("display","none","important");}
  function showChatCard(){if(!chatCard)return;chatCard.hidden=false;chatCard.style.removeProperty("display");}
  function setupChatModule(){
    const grid=orgView.querySelector(".org-grid");
    if(!grid)return;
    const cards=[...document.querySelectorAll("#public-view .chat-card, #organization-view .chat-card, .chat-card")];
    chatCard=chatCard||cards[0]||null;
    if(!chatCard)return;
    if(!chatCardHomeParent){chatCardHomeParent=chatCard.parentNode;chatCardHomeNext=chatCard.nextSibling;}
    cards.forEach(card=>{if(card!==chatCard)card.remove();});
    hideChatCard();
    const chatModules=[...grid.querySelectorAll('[data-module="چت با هوش مصنوعی"]')];
    let chatModule=chatModules.shift();
    chatModules.forEach(card=>card.remove());
    if(!chatModule){
      chatModule=document.createElement("button");chatModule.type="button";chatModule.className="org-module";chatModule.dataset.module="چت با هوش مصنوعی";chatModule.dataset.detail="گفتگو با دستیار هوش مصنوعی شفاخانه.";
      chatModule.innerHTML="<span>✧</span><strong>چت با هوش مصنوعی</strong><small>گفتگو و دریافت راهنمایی هوشمند</small>";
      grid.prepend(chatModule);
    }
    hideChatCard();
  }
  const departmentNames={finance:"مالی و حسابداری",information:"معلومات",pharmacy:"دواخانه",logistics:"گدام و تدارکات",hr:"منابع بشری و کارمندان",laboratory:"لابراتوار",radiology:"رادیولوژی و تصویربرداری",reception:"پذیرش و ثبت مراجعین",nursing:"پرستاری و مراقبت",wards:"بسترها و اتاق‌های مریضان",doctors:"داکتران و نوبت‌دهی",equipment:"تجهیزات و تأسیسات",general_services:"خدمات عمومی و تنظیف",public_relations:"خدمات و روابط عمومی"};
  async function api(path,options={}){
    const response=await fetch(path,{credentials:"same-origin",cache:"no-store",...options,headers:{"content-type":"application/json",...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(new Error(data.error||"درخواست انجام نشد."),{status:response.status});
    return data;
  }
  function addPanel(){
    if($("org-user-admin"))return;
    const panel=document.createElement("section");panel.id="org-user-admin";
    panel.style.cssText="margin-top:16px;background:#fff;border:1px solid #dce9e2;border-radius:14px;padding:12px;color:#193d36";
    panel.innerHTML='<details id="org-user-settings">'+
      '<summary style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:700;font-size:14px;list-style-position:inside;padding:5px">'+
      '<span>تنظیمات و مدیریت حساب‌های کاربری</span><small style="font-weight:400;color:#71877f">ایجاد، جست‌وجو و تنظیم دسترسی مدیران</small></summary>'+
      '<div style="display:grid;gap:12px;padding:12px 2px 2px">'+
      '<h3 style="margin:0;font-size:13px">ایجاد حساب مدیر بخش</h3>'+
      '<form id="org-create-user" style="display:grid;gap:8px;max-width:620px">'+
      '<input id="new-manager-name" maxlength="100" placeholder="نام مدیر بخش" required>'+
      '<input id="new-manager-username" maxlength="50" placeholder="شناسه کاربری (انگلیسی)" required>'+
      '<select id="new-manager-department" required><option value="">انتخاب بخش</option></select>'+
      '<input id="new-manager-password" type="password" minlength="12" maxlength="128" autocomplete="new-password" placeholder="رمز موقت؛ حداقل ۱۲ حرف" required>'+
      '<button id="new-manager-submit" type="submit">ایجاد حساب مدیر بخش</button>'+
      '<p id="org-user-status" role="status" style="font-size:11px;margin:0"></p></form>'+
      '<div style="border-top:1px solid #e2ece7;padding-top:12px;display:grid;gap:8px">'+
      '<h3 style="margin:0;font-size:13px">فهرست مدیران بخش‌ها</h3>'+
      '<input id="org-user-search" type="search" placeholder="جست‌وجوی نام، شناسه یا بخش مدیر…">'+
      '<div id="org-users-list" style="display:grid;gap:8px"></div></div></div></details>';
    if(currentUser?.role==="owner"){
      const general=document.createElement("section");general.style.cssText="margin-top:12px;padding-top:12px;border-top:1px solid #e2ece7;display:grid;gap:8px";
      general.innerHTML='<h3 style="margin:0;font-size:13px">مدیریت حساب مدیران عمومی</h3>'+
        '<form id="org-create-general-manager" style="display:grid;gap:8px;max-width:620px">'+
        '<input id="new-general-name" maxlength="100" placeholder="نام مدیر عمومی" required>'+
        '<input id="new-general-username" maxlength="50" placeholder="شناسه کاربری (انگلیسی)" required>'+
        '<input id="new-general-password" type="password" minlength="12" maxlength="128" placeholder="رمز موقت؛ حداقل ۱۲ حرف" required>'+
        '<button type="submit">ایجاد حساب مدیر عمومی</button></form>'+
        '<div id="org-general-managers-list" style="display:grid;gap:7px"></div>';
      $("org-user-settings").appendChild(general);
    }
    orgView.appendChild(panel);
    $("org-create-user").addEventListener("submit",createManager);
    $("org-user-search").addEventListener("input",filterManagerRows);
    if(currentUser?.role==="owner"){
      $("org-create-general-manager").addEventListener("submit",createGeneralManager);
      loadGeneralManagers();
    }
  }
  async function loadDepartments(){
    const data=await api("/api/org/departments"),select=$("new-manager-department");if(!select)return;
    select.innerHTML='<option value="">انتخاب بخش</option>';
    data.departments.forEach(d=>{const o=document.createElement("option");o.value=d.id;o.textContent=d.name;select.appendChild(o);});
  }
  function filterManagerRows(){
    const query=String($("org-user-search")?.value||"").trim().toLowerCase();
    $("org-users-list")?.querySelectorAll("[data-manager-row]").forEach(row=>{row.hidden=!!query&&!row.dataset.search.includes(query);});
  }
  async function loadUsers(){
    const data=await api("/api/org/users"),list=$("org-users-list");if(!list)return;list.replaceChildren();
    const departments=(await api("/api/org/departments")).departments;
    if(!data.users.length){list.textContent="هنوز حساب مدیر بخشی ساخته نشده است.";return;}
    data.users.forEach(user=>{
      const row=document.createElement("div");row.dataset.managerRow="true";
      row.dataset.search=(user.display_name+" "+user.username+" "+(user.department_name||"")).toLowerCase();
      row.style.cssText="border:1px solid #e2ece7;border-radius:10px;padding:10px;display:flex;align-items:center;justify-content:space-between;gap:8px";
      const info=document.createElement("div"),title=document.createElement("strong"),meta=document.createElement("p");
      title.style.cssText="font-size:12px;display:block";title.textContent=user.display_name+" — "+user.department_name;
      meta.style.cssText="font-size:10px;color:#71877f;margin:4px 0 0";meta.textContent="@"+user.username+" · "+(user.active?"فعال":"غیرفعال");
      info.append(title,meta);
      const actions=document.createElement("details");actions.style.cssText="position:relative;flex:0 0 auto";
      const summary=document.createElement("summary");summary.textContent="عملیات";summary.style.cssText="cursor:pointer;padding:7px 10px;border:1px solid #dce8e4;border-radius:8px;font-size:11px;list-style-position:inside";
      const tools=document.createElement("div");tools.style.cssText="display:grid;gap:7px;min-width:180px;padding:9px;margin-top:6px;background:#f8fbf9;border:1px solid #dce8e4;border-radius:9px";
      const toggle=document.createElement("button");toggle.type="button";toggle.textContent=user.active?"غیرفعال‌سازی حساب":"فعال‌سازی حساب";toggle.style.background=user.active?"#9b4138":"#18785f";
      toggle.addEventListener("click",()=>updateUser(user.id,{active:!user.active}));
      const reset=document.createElement("button");reset.type="button";reset.textContent="تغییر رمز عبور";reset.style.background="#526b63";
      reset.addEventListener("click",()=>{const p=prompt("رمز تازه را وارد کنید (حداقل ۱۲ حرف):");if(p)updateUser(user.id,{password:p});});
      const department=document.createElement("select");department.style.cssText="width:100%;padding:7px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";
      departments.forEach(d=>{const option=document.createElement("option");option.value=d.id;option.textContent=d.name;option.selected=d.id===user.department_id;department.append(option);});
      const move=document.createElement("button");move.type="button";move.textContent="تغییر بخش مدیر";move.style.background="#526b63";
      move.addEventListener("click",()=>updateUser(user.id,{departmentId:department.value}));
      tools.append(toggle,reset,department,move);actions.append(summary,tools);row.append(info,actions);list.appendChild(row);
    });
    filterManagerRows();
    const count=document.createElement("small");count.style.cssText="color:#71877f;font-size:10px";count.textContent="تعداد مدیران بخش: "+data.users.length;
    list.prepend(count);
  }
  async function loadGeneralManagers(){
    const list=$("org-general-managers-list");if(!list)return;
    try{
      const data=await api("/api/org/general-managers");list.replaceChildren();
      if(!data.users.length){list.textContent="هنوز مدیر عمومی ساخته نشده است.";return;}
      data.users.forEach(user=>{
        const row=document.createElement("div");row.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid #e2ece7;border-radius:9px;padding:9px";
        const info=document.createElement("strong");info.textContent=user.display_name+" · @"+user.username+" · "+(user.active?"فعال":"غیرفعال");info.style.fontSize="11px";
        const actions=document.createElement("details");actions.style.cssText="flex:0 0 auto";
        const summary=document.createElement("summary");summary.textContent="عملیات";summary.style.cssText="cursor:pointer;padding:7px 10px;border:1px solid #dce8e4;border-radius:8px;font-size:11px;list-style-position:inside";
        const tools=document.createElement("div");tools.style.cssText="display:grid;gap:7px;padding:8px;margin-top:5px;border:1px solid #dce8e4;border-radius:8px";
        const toggle=document.createElement("button");toggle.type="button";toggle.textContent=user.active?"غیرفعال‌سازی":"فعال‌سازی";toggle.style.background=user.active?"#9b4138":"#18785f";
        toggle.addEventListener("click",async()=>{await updateGeneralManager(user.id,{active:!user.active});});
        const reset=document.createElement("button");reset.type="button";reset.textContent="تغییر رمز";reset.style.background="#526b63";
        reset.addEventListener("click",async()=>{const password=prompt("رمز تازه؛ حداقل ۱۲ حرف:");if(password)await updateGeneralManager(user.id,{password});});
        tools.append(toggle,reset);actions.append(summary,tools);row.append(info,actions);list.append(row);
      });
    }catch(e){list.textContent=e.message;}
  }
  async function updateGeneralManager(id,changes){
    try{await api("/api/org/general-managers/"+id,{method:"PATCH",body:JSON.stringify(changes)});await loadGeneralManagers();}
    catch(e){alert(e.message);}
  }
  async function createGeneralManager(event){
    event.preventDefault();const form=$("org-create-general-manager"),button=form.querySelector("button");button.disabled=true;
    try{
      await api("/api/org/general-managers",{method:"POST",body:JSON.stringify({
        displayName:$("new-general-name").value.trim(),username:$("new-general-username").value.trim(),password:$("new-general-password").value
      })});
      form.reset();await loadGeneralManagers();
    }catch(e){alert(e.message);}finally{button.disabled=false;}
  }
  async function createManager(event){
    event.preventDefault();const status=$("org-user-status"),button=$("new-manager-submit");button.disabled=true;status.textContent="در حال ساخت حساب…";
    try{
      await api("/api/org/users",{method:"POST",body:JSON.stringify({displayName:$("new-manager-name").value.trim(),username:$("new-manager-username").value.trim(),departmentId:$("new-manager-department").value,password:$("new-manager-password").value})});
      $("org-create-user").reset();status.textContent="حساب مدیر بخش ساخته شد.";await loadUsers();
    }catch(e){status.textContent=e.message;}finally{button.disabled=false;}
  }
  async function updateUser(id,changes){try{await api("/api/org/users/"+id,{method:"PATCH",body:JSON.stringify(changes)});await loadUsers();}catch(e){alert(e.message);}}
  function ensurePasswordChange(){
    if($("org-password-change"))return;
    const box=document.createElement("section");box.id="org-password-change";box.className="org-notice";
    box.style.cssText="margin:16px 0;background:#fff;border:1px solid #e4c77d;border-radius:12px;padding:15px;color:#193d36";
    box.innerHTML='<h3 style="margin:0 0 8px">تغییر رمز موقت</h3><p style="font-size:11px">برای امنیت حساب، پیش از ادامه رمز موقت را تغییر دهید.</p>'+
      '<form id="org-password-form" style="display:grid;gap:8px;max-width:520px">'+
      '<input id="org-current-password" type="password" autocomplete="current-password" placeholder="رمز فعلی" required>'+
      '<input id="org-new-password" type="password" minlength="12" maxlength="128" autocomplete="new-password" placeholder="رمز تازه؛ حداقل ۱۲ حرف" required>'+
      '<button type="submit">ثبت رمز تازه</button><p id="org-password-status" role="status"></p></form>';
    orgView.insertBefore(box,orgView.children[1]||null);
    $("org-password-form").addEventListener("submit",async event=>{
      event.preventDefault();const status=$("org-password-status");
      try{
        await api("/api/org/change-password",{method:"POST",body:JSON.stringify({currentPassword:$("org-current-password").value,newPassword:$("org-new-password").value})});
        currentUser=null;orgView.hidden=true;$("public-view").hidden=false;loginPanel.hidden=false;
        loginMessage.textContent="رمز تغییر کرد. لطفاً با رمز تازه دوباره وارد شوید.";
      }catch(e){status.textContent=e.message;}
    });
  }
  function applyRole(user){
    const labels={owner:"مالک",general_manager:"مدیر عمومی",department_manager:"مدیر بخش"};
    const heading=orgView.querySelector(".org-heading h2");if(heading)heading.textContent="خوش آمدید، "+user.displayName+" ("+labels[user.role]+")";
    const notice=orgView.querySelector(".org-notice");if(notice)notice.textContent=user.role==="department_manager"?"دسترسی شما به بخش تعیین‌شده محدود است.":"از بخش‌های زیر برای مشاهده ساختار سازمانی استفاده کنید.";
    const code=(user.departmentId||"").split(":").pop();
    if(user.mustChangePassword){
      ensurePasswordChange();
      const grid=orgView.querySelector(".org-grid");if(grid)grid.hidden=true;
      const detail=$("module-detail");if(detail)detail.hidden=true;
      const admin=$("org-user-admin");if(admin)admin.hidden=true;
      return;
    }else{
      const pw=$("org-password-change");if(pw)pw.remove();
      const grid=orgView.querySelector(".org-grid");if(grid)grid.hidden=false;
      const detail=$("module-detail");if(detail)detail.hidden=false;
    }
    const map={finance:["مالی","پلان"],information:["معلومات","پلان"],pharmacy:["دواخانه","پلان"],logistics:["گدام","پلان"],hr:["منابع بشری","پلان"],laboratory:["لابراتوار","پلان"],radiology:["رادیولوژی","پلان"],reception:["پذیرش","پلان"],nursing:["پرستاری","پلان"],wards:["بسترها","پلان"],doctors:["داکتران","پلان"],equipment:["تجهیزات","پلان"],general_services:["خدمات عمومی","پلان"],public_relations:["خدمات و روابط عمومی","پلان"]};
    setupChatModule();setupPlanningModule();
    orgView.querySelectorAll(".org-module").forEach(card=>{card.hidden=user.role==="department_manager"&&card.dataset.module!=="چت با هوش مصنوعی"&&!(map[code]||[]).some(k=>(card.dataset.module||"").includes(k));});
    const detail=$("module-detail");if(detail){detail.replaceChildren();detail.hidden=true;}
    if(user.role==="owner"||user.role==="general_manager"){addPanel();loadDepartments().then(loadUsers).catch(e=>{$("org-user-status").textContent=e.message;});}
    else{const p=$("org-user-admin");if(p)p.remove();}
  }

  async function openInventory(){
    const detail=$("module-detail");if(!detail)return;
    detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="گدام و تدارکات — مدیریت موجودی";
    const intro=document.createElement("p");intro.textContent="ثبت اجناس، مشاهده موجودی، ثبت ورود و خروج و هشدار کمبود موجودی.";
    const panel=document.createElement("div");panel.style.cssText="display:grid;gap:12px;margin-top:12px";
    const form=document.createElement("form");form.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px";
    const field=(placeholder,type="text",required=true)=>{const input=document.createElement("input");input.placeholder=placeholder;input.type=type;input.required=required;input.style.cssText="min-width:0;padding:10px;border:1px solid #dce8e4;border-radius:9px;font:inherit;font-size:12px";return input;};
    const name=field("نام جنس (مثلاً کاغذ A4)"),sku=field("کود جنس (اختیاری)", "text",false),unit=field("واحد (عدد، بسته، کارتن)"),qty=field("موجودی ابتدایی","number"),min=field("حداقل موجودی","number");
    qty.min="0";qty.step="0.01";qty.value="0";min.min="0";min.step="0.01";min.value="0";
    const submit=document.createElement("button");submit.type="submit";submit.textContent="ثبت جنس";submit.style.cssText="grid-column:1/-1;background:#0f766e;color:white;border:0;border-radius:9px;padding:11px;font:inherit";
    const status=document.createElement("p");status.style.cssText="grid-column:1/-1;font-size:11px;margin:0";
    form.append(name,sku,unit,qty,min,submit,status);
    const list=document.createElement("div");list.style.cssText="display:grid;gap:8px";
    const historyTitle=document.createElement("strong");historyTitle.textContent="آخرین ورود و خروج اجناس";
    const history=document.createElement("div");history.style.cssText="display:grid;gap:6px";
    panel.append(form,list,historyTitle,history);detail.append(title,intro,panel);
    const refreshInventory=async()=>{
      try{
        const data=await api("/api/org/inventory");list.replaceChildren();history.replaceChildren();
        if(!data.items.length){const empty=document.createElement("p");empty.textContent="هنوز جنسی ثبت نشده است.";list.append(empty);}
        data.items.forEach(item=>{
          const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:10px;padding:10px;display:grid;gap:7px";
          const head=document.createElement("div");head.style.cssText="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap";
          const label=document.createElement("strong");label.textContent=item.name+(item.sku?" · "+item.sku:"");
          const amount=document.createElement("span");amount.textContent="موجودی: "+item.quantity+" "+item.unit;head.append(label,amount);
          const low=document.createElement("small");low.textContent=Number(item.quantity)<=Number(item.min_quantity)?"هشدار: موجودی به حداقل رسیده است.":"حداقل موجودی: "+item.min_quantity+" "+item.unit;low.style.color=Number(item.quantity)<=Number(item.min_quantity)?"#b45309":"#71877f";
          const actions=document.createElement("div");actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
          for(const [type,labelText] of [["in","ثبت ورود"],["out","ثبت خروج"]]){
            const btn=document.createElement("button");btn.type="button";btn.textContent=labelText;btn.style.cssText="border:0;border-radius:8px;padding:7px 10px;background:"+(type==="in"?"#18785f":"#9b4138")+";color:white;font:inherit;font-size:11px";
            btn.addEventListener("click",async()=>{const raw=prompt("مقدار "+(type==="in"?"ورود":"خروج")+" به "+item.unit+" را وارد کنید:");if(raw===null)return;const value=Number(raw);if(!Number.isFinite(value)||value<=0){alert("مقدار باید بیشتر از صفر باشد.");return;}const note=prompt("یادداشت (اختیاری):")||"";try{await api("/api/org/inventory/movements",{method:"POST",body:JSON.stringify({itemId:item.id,type,quantity:value,note})});await refreshInventory();}catch(e){alert(e.message);}});
            actions.append(btn);
          }
          row.append(head,low,actions);list.append(row);
        });
        data.movements.forEach(m=>{const line=document.createElement("p");line.style.cssText="font-size:11px;padding:7px;border-bottom:1px solid #edf2f0;margin:0";line.textContent=(m.movement_type==="in"?"ورود":m.movement_type==="out"?"خروج":"موجودی ابتدایی")+" — "+m.item_name+" — "+m.quantity+" — "+(m.note||"بدون یادداشت");history.append(line);});
        if(!data.movements.length){const empty=document.createElement("p");empty.textContent="هنوز گردش اجناس ثبت نشده است.";history.append(empty);}
      }catch(e){status.textContent=e.message;}
    };
    form.addEventListener("submit",async event=>{event.preventDefault();submit.disabled=true;status.textContent="در حال ثبت…";try{await api("/api/org/inventory",{method:"POST",body:JSON.stringify({name:name.value,sku:sku.value,unit:unit.value,quantity:qty.value,minQuantity:min.value})});form.reset();qty.value="0";min.value="0";status.textContent="جنس با موفقیت ثبت شد.";await refreshInventory();}catch(e){status.textContent=e.message;}finally{submit.disabled=false;}});
    await refreshInventory();
  }




  async function openReportsWorkspace(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="گزارش مدیریتی شفاخانه";
    const intro=document.createElement("p");intro.textContent="نمای کلی فعالیت سازمان بر اساس ثبت‌های موجود در پایگاه داده.";
    const status=document.createElement("p");status.style.cssText="font-size:11px;color:#71877f";
    const grid=document.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px";
    const finance=document.createElement("div");finance.style.cssText="display:grid;gap:6px;margin-top:12px;padding:10px;border:1px solid #dce8e4;border-radius:10px";
    const security=document.createElement("div");security.style.cssText="display:grid;gap:5px;margin-top:12px;padding:10px;border:1px solid #dce8e4;border-radius:10px";
    const auditTitle=document.createElement("strong");auditTitle.textContent="آخرین رویدادهای ثبت‌شده";
    const auditList=document.createElement("div");auditList.style.cssText="display:grid;gap:6px";
    const auditRefresh=document.createElement("button");auditRefresh.type="button";auditRefresh.textContent="تازه‌سازی گزارش رویدادها";auditRefresh.style.cssText="border:0;border-radius:8px;padding:8px;background:#eaf3ef;color:#24594e;font:inherit;font-size:10px";
    detail.append(title,intro,status,grid,finance,security,auditTitle,auditRefresh,auditList);
    try{
      const data=await api("/api/org/reports/overview");grid.replaceChildren();
      const labels=[["departments","بخش‌های فعال"],["activeUsers","حساب‌های فعال"],["departmentManagers","مدیران بخش"],["patients","پرونده‌های مریضان"],["openEncounters","مراجعه‌های باز"],["pendingTasks","درخواست‌های در جریان"],["financeEntries","ثبت‌های مالی"],["activeStaff","کارمندان فعال"],["openOperations","کارهای عملیاتی باز"],["lowStockItems","اقلام گدام با موجودی کم"],["pendingAppointments","نوبت‌های در انتظار"],["totalBeds","مجموع بسترها"],["occupiedBeds","بسترهای اشغال"],["pharmacyLowStock","ادویه با موجودی کم"],["expiredMedicines","ادویه منقضی"],["activeDoctorSchedules","برنامه‌های فعال داکتران"]];
      labels.forEach(([key,label])=>{const card=document.createElement("div");card.style.cssText="padding:10px;border:1px solid #e2ece7;border-radius:9px;background:#fbfdfc";
        const caption=document.createElement("small");caption.textContent=label;caption.style.cssText="display:block;font-size:10px;color:#71877f";
        const value=document.createElement("strong");value.textContent=data.summary[key]===null?"ثبت نشده":String(data.summary[key]);value.style.cssText="display:block;font-size:19px;margin-top:5px;color:#126f64";card.append(caption,value);grid.append(card);
      });
      finance.replaceChildren();const heading=document.createElement("strong");heading.textContent="خلاصه مالی به تفکیک ارز";finance.append(heading);
      if(!data.finance.length){const empty=document.createElement("small");empty.textContent="هنوز ثبت مالی وجود ندارد یا دفتر مالی راه‌اندازی نشده است.";finance.append(empty);}
      data.finance.forEach(row=>{const line=document.createElement("p");line.style.cssText="margin:0;font-size:11px";line.textContent=(row.currency==="AFN"?"افغانی":"دالر")+" — عواید: "+(Number(row.income_minor||0)/100).toFixed(2)+" · مصارف: "+(Number(row.expense_minor||0)/100).toFixed(2);finance.append(line);});
    }catch(e){status.textContent=e.message;}
    try{const state=await api("/api/org/security/health");const heading=document.createElement("strong");heading.textContent="وضعیت امنیت رمزگذاری پرونده‌ها";const line=document.createElement("small");line.textContent=(state.encryptionConfigured?"کلید رمزگذاری تنظیم است":"کلید رمزگذاری تنظیم نیست")+" · نسخه کلید: "+(state.keyVersion??"—")+" · API پرونده: "+(state.patientApiEnabled?"فعال":"غیرفعال");security.append(heading,line);}catch(e){security.textContent="وضعیت امنیت قابل دریافت نیست: "+e.message;}
    const loadAudit=async()=>{auditList.replaceChildren();try{const data=await api("/api/org/audit-logs?limit=100");
      if(!data.events.length){const empty=document.createElement("small");empty.textContent="رویدادی ثبت نشده است.";auditList.append(empty);}
      data.events.forEach(event=>{const row=document.createElement("div");row.style.cssText="border-bottom:1px solid #edf2f0;padding:7px 0;display:grid;gap:3px";
        const name=document.createElement("strong");name.textContent=(event.actor_name||"سیستم")+" · "+event.action;name.style.fontSize="10px";
        const meta=document.createElement("small");meta.textContent=(event.department_name||"مدیریت سازمان")+" · "+new Date(event.created_at).toLocaleString()+" · "+(event.target_type||"رویداد")+(event.target_id?" #"+event.target_id.slice(0,8):"");meta.style.cssText="font-size:9px;color:#71877f";row.append(name,meta);auditList.append(row);
      });
    }catch(e){const error=document.createElement("small");error.textContent=e.message;auditList.append(error);}};
    auditRefresh.addEventListener("click",loadAudit);await loadAudit();
  }

  async function openHrWorkspace(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="منابع بشری — کارمندان، حاضری و رخصتی";
    const intro=document.createElement("p");intro.textContent="معلومات کارمندان در سرور رمزگذاری می‌شود. فقط معلومات ضروری وظیفوی را ثبت کنید؛ اسناد هویتی، معلومات صحی و بانکی را وارد نکنید.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const sectionTitle=label=>{const x=document.createElement("strong");x.textContent=label;x.style.cssText="display:block;margin-top:12px;font-size:12px";return x;};
    const field=(placeholder,type="text",required=true)=>{const x=document.createElement("input");x.placeholder=placeholder;x.type=type;x.required=required;x.style.cssText="min-width:0;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";return x;};
    const select=()=>{const x=document.createElement("select");x.style.cssText="min-width:0;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";return x;};
    const button=label=>{const x=document.createElement("button");x.type="submit";x.textContent=label;x.style.cssText="grid-column:1/-1;border:0;border-radius:8px;padding:9px;background:#18785f;color:white;font:inherit";return x;};
    const staffForm=document.createElement("form");staffForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const name=field("نام کارمند"),job=field("عنوان وظیفه"),code=field("کود کارمند (اختیاری)","text",false),department=field("بخش مربوط (اختیاری)","text",false),saveStaff=button("ثبت کارمند");staffForm.append(name,job,code,department,saveStaff);
    const staffList=document.createElement("div");staffList.style.cssText="display:grid;gap:7px";
    const attendanceForm=document.createElement("form");attendanceForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const attendanceStaff=select(),workDate=field("تاریخ","date"),attendanceState=select();
    [["present","حاضر"],["absent","غایب"],["late","ناوقت"],["leave","رخصت"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;attendanceState.append(o);});
    const attendanceSave=button("ثبت حاضری");attendanceForm.append(attendanceStaff,workDate,attendanceState,attendanceSave);
    workDate.value=new Date().toISOString().slice(0,10);
    const attendanceList=document.createElement("div");attendanceList.style.cssText="display:grid;gap:6px";
    const leaveForm=document.createElement("form");leaveForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const leaveStaff=select(),leaveStart=field("شروع رخصتی","date"),leaveEnd=field("ختم رخصتی","date"),leaveReason=field("دلیل (اختیاری)","text",false),leaveSave=button("ثبت درخواست رخصتی");leaveForm.append(leaveStaff,leaveStart,leaveEnd,leaveReason,leaveSave);
    const leaveList=document.createElement("div");leaveList.style.cssText="display:grid;gap:7px";
    detail.append(title,intro,status,sectionTitle("فهرست کارمندان"),staffForm,staffList,sectionTitle("حاضری روزانه"),attendanceForm,attendanceList,sectionTitle("درخواست‌های رخصتی"),leaveForm,leaveList);
    let staffCache=[];
    const fillStaff=selectEl=>{const selected=selectEl.value;selectEl.replaceChildren();staffCache.filter(p=>p.status==="active").forEach(p=>{const o=document.createElement("option");o.value=p.id;o.textContent=p.fullName+" — "+p.jobTitle;selectEl.append(o);});if(selected)selectEl.value=selected;if(!selectEl.options.length){const o=document.createElement("option");o.value="";o.textContent="ابتدا کارمند فعال ثبت کنید";selectEl.append(o);}};
    const refreshAttendance=async()=>{const data=await api("/api/org/hr/attendance");attendanceList.replaceChildren();const names=new Map(staffCache.map(p=>[p.id,p.fullName]));
      if(!data.attendance.length){const empty=document.createElement("small");empty.textContent="حاضری ثبت نشده است.";attendanceList.append(empty);}
      data.attendance.forEach(a=>{const row=document.createElement("p");row.style.cssText="margin:0;padding:7px;border:1px solid #edf2f0;border-radius:7px;font-size:10px";row.textContent=(names.get(a.staff_id)||"کارمند غیرفعال")+" · "+a.work_date+" · "+({present:"حاضر",absent:"غایب",late:"ناوقت",leave:"رخصت"}[a.status]||a.status)+(a.note?" · "+a.note:"");attendanceList.append(row);});
    };
    const refreshLeaves=async()=>{const data=await api("/api/org/hr/leaves");leaveList.replaceChildren();const names=new Map(staffCache.map(p=>[p.id,p.fullName]));
      if(!data.leaves.length){const empty=document.createElement("small");empty.textContent="درخواست رخصتی وجود ندارد.";leaveList.append(empty);}
      data.leaves.forEach(item=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:8px;padding:9px;display:grid;gap:5px";
        const info=document.createElement("small");info.textContent=(names.get(item.staff_id)||"کارمند")+" · "+item.start_date+" تا "+item.end_date+" · "+({pending:"در انتظار",approved:"تأیید",rejected:"رد"}[item.status]||item.status)+(item.reason?" · "+item.reason:"");info.style.fontSize="10px";row.append(info);
        if(item.status==="pending"){const actions=document.createElement("div");actions.style.cssText="display:flex;gap:6px";
          for(const [value,label] of [["approved","تأیید"],["rejected","رد"]]){const b=document.createElement("button");b.type="button";b.textContent=label;b.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";b.addEventListener("click",async()=>{b.disabled=true;try{await api("/api/org/hr/leaves/"+item.id,{method:"PATCH",body:JSON.stringify({status:value})});await refreshLeaves();}catch(e){status.textContent=e.message;}finally{b.disabled=false;}});actions.append(b);}
          row.append(actions);
        }
        leaveList.append(row);
      });
    };
    const filterPlanChoices=()=>{
      const selected=planChoice.value;
      [...planChoice.options].slice(1).forEach(option=>{
        option.hidden=!!((eventDept.value&&option.dataset.department!==eventDept.value)||(eventResourceType.value&&option.dataset.resourceType!==eventResourceType.value)||(eventName.value.trim()&&option.dataset.resourceName!==eventName.value.trim()));
      });
      if(selected&&[...planChoice.options].some(o=>o.value===selected&&!o.hidden))planChoice.value=selected;else planChoice.value="";
    };
    eventDept.addEventListener("change",filterPlanChoices);eventResourceType.addEventListener("change",filterPlanChoices);eventName.addEventListener("input",filterPlanChoices);
    const refresh=async()=>{try{const data=await api("/api/org/hr/staff");staffCache=data.staff||[];staffList.replaceChildren();fillStaff(attendanceStaff);fillStaff(leaveStaff);
      if(!staffCache.length){const empty=document.createElement("small");empty.textContent="هنوز کارمندی ثبت نشده است.";staffList.append(empty);}
      staffCache.forEach(person=>{const row=document.createElement("div");row.style.cssText="display:flex;justify-content:space-between;gap:8px;align-items:center;border:1px solid #e2ece7;border-radius:9px;padding:9px";
        const info=document.createElement("div"),heading=document.createElement("strong"),meta=document.createElement("small");heading.textContent=person.fullName;heading.style.fontSize="11px";meta.textContent=person.jobTitle+(person.department?" · "+person.department:"")+(person.employeeCode?" · "+person.employeeCode:"")+" · "+(person.status==="active"?"فعال":"غیرفعال");meta.style.cssText="display:block;font-size:10px;color:#71877f;margin-top:4px";info.append(heading,meta);
        const toggle=document.createElement("button");toggle.type="button";toggle.textContent=person.status==="active"?"غیرفعال‌سازی":"فعال‌سازی";toggle.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";toggle.addEventListener("click",async()=>{toggle.disabled=true;try{await api("/api/org/hr/staff/"+person.id,{method:"PATCH",body:JSON.stringify({active:person.status!=="active"})});await refresh();}catch(e){status.textContent=e.message;}finally{toggle.disabled=false;}});row.append(info,toggle);staffList.append(row);
      });
      await Promise.all([refreshAttendance(),refreshLeaves()]);
    }catch(e){status.textContent=e.message;}};
    staffForm.addEventListener("submit",async event=>{event.preventDefault();saveStaff.disabled=true;try{await api("/api/org/hr/staff",{method:"POST",body:JSON.stringify({fullName:name.value.trim(),jobTitle:job.value.trim(),employeeCode:code.value.trim(),department:department.value.trim()})});staffForm.reset();await refresh();status.textContent="معلومات کارمند با رمزگذاری ذخیره شد.";}catch(e){status.textContent=e.message;}finally{saveStaff.disabled=false;}});
    attendanceForm.addEventListener("submit",async event=>{event.preventDefault();attendanceSave.disabled=true;try{await api("/api/org/hr/attendance",{method:"POST",body:JSON.stringify({staffId:attendanceStaff.value,workDate:workDate.value,status:attendanceState.value})});await refreshAttendance();status.textContent="حاضری ثبت شد.";}catch(e){status.textContent=e.message;}finally{attendanceSave.disabled=false;}});
    leaveForm.addEventListener("submit",async event=>{event.preventDefault();leaveSave.disabled=true;try{await api("/api/org/hr/leaves",{method:"POST",body:JSON.stringify({staffId:leaveStaff.value,startDate:leaveStart.value,endDate:leaveEnd.value,reason:leaveReason.value.trim()})});leaveForm.reset();await refreshLeaves();status.textContent="درخواست رخصتی ثبت شد.";}catch(e){status.textContent=e.message;}finally{leaveSave.disabled=false;}});
    await refresh();
  }


  async function openBedsWorkspace(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="بسترها و اتاق‌ها — مدیریت ظرفیت";
    const intro=document.createElement("p");intro.textContent="ثبت بستر، بستری‌سازی مریض دارای پرونده و مراجعهٔ فعال، و ترخیص با آزادسازی بستر.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const form=document.createElement("form");form.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const field=placeholder=>{const x=document.createElement("input");x.placeholder=placeholder;x.required=true;x.style.cssText="min-width:0;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";return x;};
    const ward=field("نام بخش"),room=field("شماره اتاق"),bed=field("شماره بستر"),type=field("نوع بستر (اختیاری)");type.required=false;
    const save=document.createElement("button");save.type="submit";save.textContent="ثبت بستر";save.style.cssText="grid-column:1/-1;border:0;border-radius:8px;padding:9px;background:#18785f;color:white;font:inherit";form.append(ward,room,bed,type,save);
    const admissionForm=document.createElement("form");admissionForm.style.cssText="display:grid;grid-template-columns:1fr 1fr auto;gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";const patientNumber=document.createElement("input");patientNumber.placeholder="شماره پرونده مریض";patientNumber.required=true;patientNumber.style.cssText="min-width:0;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";const bedChoice=document.createElement("select");bedChoice.required=true;bedChoice.style.cssText=patientNumber.style.cssText;const admit=document.createElement("button");admit.type="submit";admit.textContent="ثبت بستری";admit.style.cssText="border:0;border-radius:8px;padding:9px;background:#18785f;color:white;font:inherit;font-size:11px";admissionForm.append(patientNumber,bedChoice,admit);const admissionTitle=document.createElement("strong");admissionTitle.textContent="بستری‌های فعال";const admissionsList=document.createElement("div");admissionsList.style.cssText="display:grid;gap:8px";const list=document.createElement("div");list.style.cssText="display:grid;gap:8px";detail.append(title,intro,status,form,list,admissionTitle,admissionForm,admissionsList);
    const labels={vacant:"خالی",maintenance:"در حال ترمیم"};
    const refresh=async()=>{try{const [data,admissionData]=await Promise.all([api("/api/org/wards/beds"),api("/api/org/wards/admissions")]);list.replaceChildren();bedChoice.replaceChildren();const vacant=data.beds.filter(item=>item.status==="vacant");vacant.forEach(item=>{const option=document.createElement("option");option.value=item.id;option.textContent=item.ward_name+" · "+item.room_number+" / "+item.bed_number;bedChoice.append(option);});if(!vacant.length){const option=document.createElement("option");option.value="";option.textContent="بستر خالی موجود نیست";bedChoice.append(option);bedChoice.disabled=true;}else bedChoice.disabled=false;admissionsList.replaceChildren();(admissionData.admissions||[]).forEach(admission=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:9px;display:flex;align-items:center;justify-content:space-between;gap:8px";const info=document.createElement("small");info.textContent="پرونده "+admission.patient_number+" · "+admission.ward_name+" · اتاق "+admission.room_number+" · بستر "+admission.bed_number;const discharge=document.createElement("button");discharge.type="button";discharge.textContent="ترخیص و آزادسازی بستر";discharge.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";discharge.addEventListener("click",async()=>{if(!confirm("ترخیص این مریض و آزادسازی بستر ثبت شود؟"))return;discharge.disabled=true;try{await api("/api/org/wards/admissions/"+admission.id,{method:"PATCH",body:JSON.stringify({status:"discharged"})});status.textContent="ترخیص ثبت شد و بستر آزاد گردید.";await refresh();}catch(e){status.textContent=e.message;}finally{discharge.disabled=false;}});row.append(info,discharge);admissionsList.append(row);});
      if(!data.beds.length){const empty=document.createElement("small");empty.textContent="هنوز بستری ثبت نشده است.";list.append(empty);}
      data.beds.forEach(item=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:9px;display:grid;gap:6px";
        const heading=document.createElement("strong");heading.textContent=item.ward_name+" · اتاق "+item.room_number+" · بستر "+item.bed_number;heading.style.fontSize="11px";
        const meta=document.createElement("small");meta.textContent=(item.bed_type||"بستر عمومی")+" · وضعیت: "+labels[item.status];meta.style.cssText="font-size:10px;color:#71877f";
        const select=document.createElement("select");Object.entries(labels).forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;o.selected=v===item.status;select.append(o);});select.style.cssText="padding:8px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";
        const update=document.createElement("button");update.type="button";update.textContent="ذخیره وضعیت";update.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";update.addEventListener("click",async()=>{update.disabled=true;try{await api("/api/org/wards/beds/"+item.id,{method:"PATCH",body:JSON.stringify({status:select.value})});await refresh();}catch(e){status.textContent=e.message;}finally{update.disabled=false;}});
        row.append(heading,meta,select,update);list.append(row);
      });
    }catch(e){status.textContent=e.message;}};
    admissionForm.addEventListener("submit",async event=>{event.preventDefault();if(!bedChoice.value){status.textContent="ابتدا یک بستر خالی ثبت یا انتخاب کنید.";return;}admit.disabled=true;try{await api("/api/org/wards/admissions",{method:"POST",body:JSON.stringify({patientNumber:patientNumber.value.trim(),bedId:bedChoice.value})});admissionForm.reset();status.textContent="بستری ثبت شد؛ مراجعهٔ مریض به بستری تبدیل و بستر اشغال گردید.";await refresh();}catch(e){status.textContent=e.message;}finally{admit.disabled=false;}});
    form.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await api("/api/org/wards/beds",{method:"POST",body:JSON.stringify({wardName:ward.value.trim(),roomNumber:room.value.trim(),bedNumber:bed.value.trim(),bedType:type.value.trim()})});form.reset();await refresh();status.textContent="بستر ثبت شد.";}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
    await refresh();
  }

  async function openPharmacyWorkspace(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="دواخانه — مدیریت موجودی و تاریخ انقضا";
    const intro=document.createElement("p");intro.textContent="ثبت اقلام، سری ساخت، تاریخ انقضا و گردش موجودی. ثبت خروج در این نسخه فقط از موجودی کم می‌کند و به معنی نسخه‌پیچی یا تحویل تأییدشده به مریض نیست.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const form=document.createElement("form");form.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const field=(placeholder,type="text",required=true)=>{const x=document.createElement("input");x.placeholder=placeholder;x.type=type;x.required=required;x.style.cssText="min-width:0;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";return x;};
    const name=field("نام دوا"),formType=field("شکل دوا (قرص، شربت...)","text",false),unit=field("واحد (عدد، بوتل...)"),batch=field("شماره سری ساخت","text",false),expiry=field("تاریخ انقضا","date",false),quantity=field("موجودی ابتدایی","number"),minimum=field("حداقل موجودی","number");
    quantity.min="0";quantity.step="0.01";quantity.value="0";minimum.min="0";minimum.step="0.01";minimum.value="0";
    const save=document.createElement("button");save.type="submit";save.textContent="ثبت قلم دوا";save.style.cssText="grid-column:1/-1;border:0;border-radius:8px;padding:9px;background:#18785f;color:white;font:inherit";
    form.append(name,formType,unit,batch,expiry,quantity,minimum,save);
    const list=document.createElement("div");list.style.cssText="display:grid;gap:8px";
    detail.append(title,intro,status,form,list);
    const taskButton=document.createElement("button");taskButton.type="button";taskButton.textContent="بازکردن درخواست‌های مریضان و نسخه‌های ارسالی";taskButton.style.cssText="border:0;border-radius:8px;padding:9px;background:#eaf3ef;color:#24594e;font:inherit;font-size:11px";taskButton.addEventListener("click",()=>openPatientWorkspace("pharmacy"));detail.append(taskButton);
    const refresh=async()=>{try{const data=await api("/api/org/pharmacy/items");list.replaceChildren();
      if(!data.items.length){const empty=document.createElement("small");empty.textContent="هنوز قلم دوایی ثبت نشده است.";list.append(empty);}
      data.items.forEach(item=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:10px;display:grid;gap:6px";
        const heading=document.createElement("strong");heading.textContent=item.name+(item.form?" · "+item.form:"");heading.style.fontSize="12px";
        const meta=document.createElement("small");meta.textContent="موجودی: "+item.quantity+" "+item.unit+" · حداقل: "+item.min_quantity+" · سری ساخت: "+(item.batch_number||"—")+" · انقضا: "+(item.expiry_date||"—");meta.style.cssText="font-size:10px;color:#71877f";
        if(item.expiry_date&&item.expiry_date<new Date().toISOString().slice(0,10))meta.textContent+=" · منقضی شده";
        const actions=document.createElement("div");actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
        for(const [type,label] of [["in","ورود دوا"],["out","خروج دوا"]]){const button=document.createElement("button");button.type="button";button.textContent=label;button.style.cssText="border:0;border-radius:7px;padding:7px 9px;background:#526b63;color:white;font:inherit;font-size:10px";
          button.addEventListener("click",async()=>{const raw=prompt("مقدار "+label+" را وارد کنید:");if(raw===null)return;const value=Number(raw);if(!Number.isFinite(value)||value<=0){status.textContent="مقدار باید بیشتر از صفر باشد.";return;}button.disabled=true;try{await api("/api/org/pharmacy/items/"+item.id+"/movements",{method:"POST",body:JSON.stringify({type,quantity:value})});await refresh();}catch(e){status.textContent=e.message;}finally{button.disabled=false;}});
          actions.append(button);
        }
        row.append(heading,meta,actions);list.append(row);
      });
    }catch(e){status.textContent=e.message;}};
    form.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await api("/api/org/pharmacy/items",{method:"POST",body:JSON.stringify({name:name.value.trim(),form:formType.value.trim(),unit:unit.value.trim(),batchNumber:batch.value.trim(),expiryDate:expiry.value,quantity:Number(quantity.value),minQuantity:Number(minimum.value)})});form.reset();quantity.value="0";minimum.value="0";await refresh();status.textContent="قلم دوا ثبت شد.";}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
    await refresh();
  }


  async function openAppointmentsWorkspace(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="نوبت‌دهی — ثبت و پیگیری ملاقات‌ها";
    const intro=document.createElement("p");intro.textContent="با نام، شماره تماس یا شماره پرونده جست‌وجو کنید. اگر مریض پرونده ندارد، پذیرش می‌تواند همین‌جا او را ثبت کند و سپس نوبت بسازد.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const back=document.createElement("button");back.type="button";back.textContent="← بازگشت به بخش قبلی";back.style.cssText="justify-self:start;border:1px solid #dce8e4;border-radius:8px;padding:8px 11px;background:#f4f8f6;color:#24594e;font:inherit;font-size:11px";
    back.addEventListener("click",()=>{const dept=(currentUser?.departmentId||"").split(":").pop();if(dept==="doctors")openDoctorSchedule();else openPatientWorkspace("reception");});
    detail.append(back,title,intro,status);
    if(currentUser?.role==="department_manager"){
      const form=document.createElement("form");form.style.cssText="display:grid;gap:8px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
      const patientLabel=document.createElement("label");patientLabel.textContent="جست‌وجوی مریض (نام، شماره تماس یا شماره پرونده) *";patientLabel.style.cssText="font-size:11px;font-weight:600";
      const patient=document.createElement("input");patient.type="search";patient.placeholder="حداقل دو حرف یا رقم بنویسید…";patient.style.cssText="width:100%;padding:10px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:12px";patientLabel.append(patient);
      const results=document.createElement("div");results.style.cssText="display:grid;gap:5px;max-height:180px;overflow:auto";
      const patientNumberHint=document.createElement("small");patientNumberHint.textContent="هنوز مریضی انتخاب نشده است.";let selectedPatientNumber="",searchTimer=null;
      const choosePatient=p=>{selectedPatientNumber=p.patientNumber;patient.value=p.fullName||p.patientNumber;patientNumberHint.textContent="پرونده انتخاب‌شده: "+p.patientNumber;results.replaceChildren();};
      patient.addEventListener("input",()=>{selectedPatientNumber="";clearTimeout(searchTimer);const q=patient.value.trim();results.replaceChildren();if(q.length<2){patientNumberHint.textContent="برای جست‌وجو حداقل دو حرف یا رقم بنویسید.";return;}patientNumberHint.textContent="در حال جست‌وجو…";searchTimer=setTimeout(async()=>{try{const data=await api("/api/org/patients/search?q="+encodeURIComponent(q));results.replaceChildren();if(!(data.patients||[]).length){patientNumberHint.textContent="مریض پیدا نشد؛ اگر پرونده ندارد، ثبت مریض جدید را بزنید.";return;}data.patients.forEach(p=>{const option=document.createElement("button");option.type="button";option.textContent=(p.fullName||"بدون نام")+" — "+p.patientNumber;option.style.cssText="text-align:right;border:1px solid #dce8e4;border-radius:7px;padding:9px;background:white;color:#24483e;font:inherit;font-size:11px";option.addEventListener("click",()=>choosePatient(p));results.append(option);});patientNumberHint.textContent=data.patients.length+" نتیجه؛ مریض درست را انتخاب کنید.";}catch(e){patientNumberHint.textContent=e.message;}},300);});
      form.append(patientLabel,results,patientNumberHint);
      if((currentUser?.departmentId||"").split(":").pop()==="reception"){
        const toggle=document.createElement("button");toggle.type="button";toggle.textContent="+ ثبت مریض جدید";toggle.style.cssText="justify-self:start;border:1px solid #18785f;border-radius:8px;padding:8px 10px;background:#eef8f3;color:#17644f;font:inherit;font-size:11px";
        const panel=document.createElement("div");panel.hidden=true;panel.style.cssText="display:grid;gap:7px;border:1px solid #dce8e4;border-radius:9px;padding:10px";
        const name=document.createElement("input");name.placeholder="نام کامل مریض *";name.style.cssText=patient.style.cssText;
        const phone=document.createElement("input");phone.placeholder="شماره تماس (اختیاری)";phone.inputMode="tel";phone.style.cssText=patient.style.cssText;
        const complaint=document.createElement("textarea");complaint.placeholder="علت مراجعه مریض *";complaint.rows=2;complaint.style.cssText=patient.style.cssText;
        const create=document.createElement("button");create.type="button";create.textContent="ثبت مریض و ساخت شماره پرونده";create.style.cssText="border:0;border-radius:8px;padding:9px;background:#526b63;color:white;font:inherit;font-size:11px";
        const createStatus=document.createElement("small");createStatus.setAttribute("role","status");panel.append(name,phone,complaint,create,createStatus);toggle.addEventListener("click",()=>{panel.hidden=!panel.hidden;});
        create.addEventListener("click",async()=>{if(!name.value.trim()||complaint.value.trim().length<3){createStatus.textContent="نام مریض و علت مراجعه را تکمیل کنید.";return;}create.disabled=true;try{const made=await api("/api/org/reception/intakes",{method:"POST",body:JSON.stringify({fullName:name.value.trim(),phone:phone.value.trim(),chiefComplaint:complaint.value.trim(),urgency:"routine"})});choosePatient({patientNumber:made.patientNumber,fullName:name.value.trim()});createStatus.textContent="پرونده ساخته شد: "+made.patientNumber+"؛ اکنون تاریخ و داکتر را تعیین کنید.";panel.hidden=true;}catch(e){createStatus.textContent=e.message;}finally{create.disabled=false;}});form.append(toggle,panel);
      }
      const doctor=document.createElement("select");doctor.required=true;doctor.style.cssText="width:100%;min-width:0;padding:10px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:12px;background:white";
      const doctorPlaceholder=document.createElement("option");doctorPlaceholder.value="";doctorPlaceholder.textContent="برنامهٔ داکتر را انتخاب کنید";doctor.append(doctorPlaceholder);
      const scheduleHint=document.createElement("small");scheduleHint.style.cssText="font-size:10px;color:#71877f";scheduleHint.textContent="فقط داکترانی نمایش داده می‌شوند که برنامهٔ فعال دارند؛ تاریخ و ساعت باید با همان برنامه مطابقت کند.";
      try{
        const scheduleData=await api("/api/org/doctors/schedule");
        const schedules=(scheduleData.schedules||[]).filter(item=>Number(item.active)===1);
        const groupedSchedules=new Map();
        schedules.forEach(item=>{if(!groupedSchedules.has(item.doctor_name))groupedSchedules.set(item.doctor_name,[]);groupedSchedules.get(item.doctor_name).push(item);});
        const days=["یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه","شنبه"];
        for(const [doctorName,entries] of groupedSchedules){
          const option=document.createElement("option");option.value=doctorName;
          const specialties=[...new Set(entries.map(item=>item.specialty).filter(Boolean))];
          const slots=entries.map(item=>(days[Number(item.weekday)]||"روز نامشخص")+" "+item.start_time+" تا "+item.end_time+(item.location?"، "+item.location:""));
          option.textContent=doctorName+(specialties.length?" · "+specialties.join(" / "):"")+" · "+slots.join("؛ ");
          doctor.append(option);
        }
        if(!groupedSchedules.size){doctor.disabled=true;status.textContent="برنامهٔ فعال داکتران ثبت نشده است؛ ابتدا مدیر داکتران باید برنامهٔ کاری را ثبت کند.";}
      }catch(error){doctor.disabled=true;status.textContent="بارگذاری برنامهٔ داکتران ناکام شد: "+error.message;}
      const date=document.createElement("input");date.type="datetime-local";date.required=true;date.style.cssText=doctor.style.cssText;
      date.min=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
      const dateHint=document.createElement("small");dateHint.style.cssText="font-size:10px;color:#71877f";dateHint.textContent="زمان نوبت به وقت افغانستان بررسی می‌شود و بیرون از ساعات برنامهٔ داکتر پذیرفته نمی‌شود.";
      const save=document.createElement("button");save.type="submit";save.textContent="ثبت نوبت";save.style.cssText="border:0;border-radius:8px;padding:10px;background:#18785f;color:white;font:inherit";form.append(doctor,scheduleHint,date,dateHint,save);detail.append(form);
      form.addEventListener("submit",async event=>{event.preventDefault();if(!selectedPatientNumber){status.textContent="ابتدا مریض را از نتایج جست‌وجو انتخاب کنید یا مریض جدید ثبت کنید.";return;}save.disabled=true;try{await api("/api/org/appointments",{method:"POST",body:JSON.stringify({patientNumber:selectedPatientNumber,doctorName:doctor.value.trim(),scheduledAt:new Date(date.value).toISOString()})});form.reset();selectedPatientNumber="";patientNumberHint.textContent="هنوز مریضی انتخاب نشده است.";status.textContent="درخواست نوبت ثبت شد؛ تا تأیید مسئول بخش قطعی نیست.";await refresh();}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
    }
    const list=document.createElement("div");list.style.cssText="display:grid;gap:8px";detail.append(list);
    const labels={pending:"در انتظار تأیید",confirmed:"تأیید شده",completed:"تکمیل شده",cancelled:"لغو شده"};
    const refresh=async()=>{try{const data=await api("/api/org/appointments");list.replaceChildren();
      if(!data.appointments.length){const empty=document.createElement("small");empty.textContent="نوبتی ثبت نشده است.";list.append(empty);}
      data.appointments.forEach(item=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:10px;display:grid;gap:6px";
        const heading=document.createElement("strong");heading.textContent="پرونده "+item.patient_number+" · "+item.doctor_name;heading.style.fontSize="12px";
        const meta=document.createElement("small");meta.textContent=new Intl.DateTimeFormat("fa-AF",{timeZone:"Asia/Kabul",dateStyle:"medium",timeStyle:"short"}).format(new Date(item.scheduled_at))+" · "+labels[item.status];meta.style.cssText="font-size:10px;color:#71877f";
        row.append(heading,meta);
        if(currentUser?.role!=="department_manager"||["reception","doctors"].includes((currentUser.departmentId||"").split(":").pop())){
          if(item.status==="pending"||item.status==="confirmed"){const actions=document.createElement("div");actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
            const options=item.status==="pending"?[["confirmed","تأیید نوبت"],["cancelled","لغو"]]:[["completed","تکمیل"],["cancelled","لغو"]];
            options.forEach(([value,label])=>{const button=document.createElement("button");button.type="button";button.textContent=label;button.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";button.addEventListener("click",async()=>{button.disabled=true;try{await api("/api/org/appointments/"+item.id,{method:"PATCH",body:JSON.stringify({status:value})});await refresh();}catch(e){status.textContent=e.message;}finally{button.disabled=false;}});actions.append(button);});row.append(actions);}
        }
        list.append(row);
      });
    }catch(e){status.textContent=e.message;}};
    await refresh();
  }

  async function openDoctorSchedule(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent="داکتران — برنامه حضور و ساعات ویزیت";
    const intro=document.createElement("p");intro.textContent="برنامهٔ هفتگی داکتران را ثبت و مدیریت کنید؛ نوبت‌های مریضان را نیز از گزینهٔ مدیریت نوبت‌ها ثبت و پیگیری نمایید.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const form=document.createElement("form");form.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const field=(placeholder,type="text")=>{const x=document.createElement("input");x.placeholder=placeholder;x.type=type;x.required=true;x.style.cssText="min-width:0;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";return x;};
    const doctor=field("نام داکتر"),specialty=field("تخصص"),start=field("ساعت شروع","time"),end=field("ساعت ختم","time"),location=field("اتاق/محل ویزیت");
    const weekday=document.createElement("select");["یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه","شنبه"].forEach((v,i)=>{const o=document.createElement("option");o.value=String(i);o.textContent=v;weekday.append(o);});weekday.style.cssText="padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";
    const save=document.createElement("button");save.type="submit";save.textContent="ثبت برنامه";save.style.cssText="grid-column:1/-1;border:0;border-radius:8px;padding:9px;background:#18785f;color:white;font:inherit";
    form.append(doctor,specialty,weekday,start,end,location,save);
    const list=document.createElement("div");list.style.cssText="display:grid;gap:7px";detail.append(title,intro,status,form,list);
    const refresh=async()=>{try{const data=await api("/api/org/doctors/schedule");list.replaceChildren();
      if(!data.schedules.length){const empty=document.createElement("small");empty.textContent="برنامه‌ای ثبت نشده است.";list.append(empty);}
      data.schedules.forEach(s=>{const row=document.createElement("div");row.style.cssText="display:flex;justify-content:space-between;gap:8px;align-items:center;border:1px solid #e2ece7;border-radius:8px;padding:9px";
        const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small");name.textContent=s.doctor_name+" · "+(s.specialty||"بدون تخصص");name.style.fontSize="11px";meta.textContent=["یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه","شنبه"][s.weekday]+" · "+s.start_time+" تا "+s.end_time+" · "+(s.location||"محل نامشخص")+" · "+(s.active?"فعال":"غیرفعال");meta.style.cssText="display:block;font-size:10px;color:#71877f;margin-top:3px";info.append(name,meta);
        const toggle=document.createElement("button");toggle.type="button";toggle.textContent=s.active?"غیرفعال":"فعال";toggle.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";toggle.addEventListener("click",async()=>{toggle.disabled=true;try{await api("/api/org/doctors/schedule/"+s.id,{method:"PATCH",body:JSON.stringify({active:!s.active})});await refresh();}catch(e){status.textContent=e.message;}finally{toggle.disabled=false;}});row.append(info,toggle);list.append(row);
      });
    }catch(e){status.textContent=e.message;}};
    form.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await api("/api/org/doctors/schedule",{method:"POST",body:JSON.stringify({doctorName:doctor.value.trim(),specialty:specialty.value.trim(),weekday:Number(weekday.value),startTime:start.value,endTime:end.value,location:location.value.trim()})});form.reset();await refresh();status.textContent="برنامه ثبت شد.";}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
    const appointments=document.createElement("button");appointments.type="button";appointments.textContent="مدیریت نوبت‌های ملاقات";appointments.style.cssText="border:0;border-radius:8px;padding:9px;background:#eaf3ef;color:#24594e;font:inherit;font-size:11px";appointments.addEventListener("click",()=>openAppointmentsWorkspace());detail.append(appointments);
        const patients=document.createElement("button");patients.type="button";patients.textContent="رفتن به گردش کار مریضان و درخواست‌ها";patients.style.cssText="border:0;border-radius:8px;padding:9px;background:#eaf3ef;color:#24594e;font:inherit;font-size:11px";patients.addEventListener("click",()=>openPatientWorkspace("doctors"));detail.append(patients);
    await refresh();
  }

  async function openOperationsWorkspace(moduleCode,moduleTitle){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const title=document.createElement("strong");title.textContent=moduleTitle+" — ثبت و پیگیری";
    const intro=document.createElement("p");intro.textContent="ثبت‌های این بخش در پایگاه داده آزمایشی ذخیره می‌شوند. نام و معلومات شخصی مریضان را در این قسمت وارد نکنید.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const form=document.createElement("form");form.style.cssText="display:grid;gap:8px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const titleInput=document.createElement("input");titleInput.placeholder=moduleCode==="wards"?"شماره بستر یا اتاق":"عنوان ثبت";titleInput.required=true;titleInput.maxLength=140;
    const details=document.createElement("textarea");details.placeholder="توضیحات و معلومات غیرشخصی";details.rows=3;details.maxLength=1000;details.style.cssText="width:100%;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:12px";
    const state=document.createElement("select");
    const states=moduleCode==="public_relations"?[["active","فعال/قابل نمایش"],["inactive","غیرفعال"]]:[["pending","در انتظار"],["in_progress","در حال اجرا"],["completed","تکمیل"],["inactive","غیرفعال"]];
    states.forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;state.append(o);});
    const save=document.createElement("button");save.type="submit";save.textContent="ثبت معلومات";
    [titleInput,details,state].forEach(x=>x.style.cssText+=";min-width:0;padding:10px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:12px");
    save.style.cssText="border:0;border-radius:8px;padding:10px;background:#18785f;color:white;font:inherit";
    form.append(titleInput,details,state,save);
    const list=document.createElement("div");list.style.cssText="display:grid;gap:8px";
    detail.append(title,intro,status,form,list);
    const refresh=async()=>{
      try{
        const data=await api("/api/org/operations/"+moduleCode);list.replaceChildren();
        if(!data.records.length){const empty=document.createElement("small");empty.textContent="هنوز ثبتی وجود ندارد.";list.append(empty);return;}
        data.records.forEach(record=>{
          const row=document.createElement("section");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:10px;display:grid;gap:6px";
          const heading=document.createElement("strong");heading.textContent=record.title;heading.style.fontSize="12px";
          const body=document.createElement("p");body.textContent=record.details||"بدون توضیحات";body.style.cssText="font-size:11px;margin:0;white-space:pre-wrap";
          const meta=document.createElement("small");meta.textContent="وضعیت: "+record.status+" · "+new Date(record.updated_at).toLocaleString();meta.style.color="#71877f";
          const change=document.createElement("select");states.forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;o.selected=v===record.status;change.append(o);});
          const update=document.createElement("button");update.type="button";update.textContent="تغییر وضعیت";update.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";
          update.addEventListener("click",async()=>{update.disabled=true;try{await api("/api/org/operations/"+moduleCode+"/"+record.id,{method:"PATCH",body:JSON.stringify({status:change.value})});await refresh();}catch(e){status.textContent=e.message;}finally{update.disabled=false;}});
          row.append(heading,body,meta,change,update);list.append(row);
        });
      }catch(e){status.textContent=e.message;}
    };
    form.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await api("/api/org/operations/"+moduleCode,{method:"POST",body:JSON.stringify({title:titleInput.value.trim(),details:details.value.trim(),status:state.value})});form.reset();await refresh();status.textContent="ثبت با موفقیت ذخیره شد.";}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
    await refresh();
  }

  async function openFinanceWorkspace(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const heading=document.createElement("strong");heading.textContent="مالی و حسابداری — صندوق و ثبت عواید و مصارف";
    const intro=document.createElement("p");intro.textContent="ثبت حساب‌های صندوق، عواید و مصارف با تفکیک افغانی و دالر. هر ثبت پس از ذخیره در دفتر مالی باقی می‌ماند.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#8a5a16";
    const accounts=document.createElement("div");accounts.style.cssText="display:grid;gap:7px";
    const totals=document.createElement("div");totals.style.cssText="display:grid;gap:6px;padding:10px;background:#f4f8f6;border-radius:10px";
    const accountForm=document.createElement("form");accountForm.style.cssText="display:grid;grid-template-columns:2fr 1fr auto;gap:7px";
    const accountName=document.createElement("input");accountName.placeholder="نام حساب (مثلاً صندوق اصلی)";accountName.required=true;accountName.maxLength=80;
    const accountCurrency=document.createElement("select");for(const [v,l] of [["AFN","افغانی"],["USD","دالر"]]){const o=document.createElement("option");o.value=v;o.textContent=l;accountCurrency.append(o);}
    const addAccount=document.createElement("button");addAccount.type="submit";addAccount.textContent="ساخت حساب";
    accountForm.append(accountName,accountCurrency,addAccount);
    const entryForm=document.createElement("form");entryForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const type=document.createElement("select");for(const [v,l] of [["income","عواید"],["expense","مصارف"]]){const o=document.createElement("option");o.value=v;o.textContent=l;type.append(o);}
    const account=document.createElement("select");account.required=true;
    const category=document.createElement("input");category.placeholder="کتگوری (مثلاً فیس معاینه)";category.required=true;category.maxLength=80;
    const amount=document.createElement("input");amount.type="number";amount.min="0.01";amount.step="0.01";amount.placeholder="مبلغ";amount.required=true;
    const currency=document.createElement("select");for(const [v,l] of [["AFN","افغانی"],["USD","دالر"]]){const o=document.createElement("option");o.value=v;o.textContent=l;currency.append(o);}
    const reference=document.createElement("input");reference.placeholder="شماره رسید/مرجع (اختیاری)";reference.maxLength=100;
    const description=document.createElement("input");description.placeholder="توضیحات (اختیاری)";description.maxLength=500;
    const save=document.createElement("button");save.type="submit";save.textContent="ثبت در دفتر مالی";save.style.gridColumn="1/-1";
    entryForm.append(type,account,category,amount,currency,reference,description,save);
    const entriesTitle=document.createElement("strong");entriesTitle.textContent="آخرین ثبت‌های مالی";
    const entries=document.createElement("div");entries.style.cssText="display:grid;gap:7px";
    const invoiceTitle=document.createElement("strong");invoiceTitle.textContent="فاکتور و دریافت پرداخت";
    const invoiceForm=document.createElement("form");invoiceForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const invoiceCategory=document.createElement("input");invoiceCategory.placeholder="شرح فاکتور";invoiceCategory.required=true;
    const invoiceAmount=document.createElement("input");invoiceAmount.type="number";invoiceAmount.min="0.01";invoiceAmount.step="0.01";invoiceAmount.placeholder="مبلغ فاکتور";invoiceAmount.required=true;
    const invoiceCurrency=document.createElement("select");for(const [v,l] of [["AFN","افغانی"],["USD","دالر"]]){const o=document.createElement("option");o.value=v;o.textContent=l;invoiceCurrency.append(o);}
    const invoicePatient=document.createElement("input");invoicePatient.placeholder="شماره پرونده (اختیاری)";
    const invoiceSave=document.createElement("button");invoiceSave.type="submit";invoiceSave.textContent="ایجاد فاکتور";invoiceSave.style.cssText="grid-column:1/-1;border:0;border-radius:8px;padding:9px;background:#18785f;color:white;font:inherit";
    invoiceForm.append(invoiceCategory,invoiceAmount,invoiceCurrency,invoicePatient,invoiceSave);
    const invoices=document.createElement("div");invoices.style.cssText="display:grid;gap:7px";
    detail.append(heading,intro,status,accountForm,accounts,totals,entryForm,entriesTitle,entries,invoiceTitle,invoiceForm,invoices);
    const fieldStyle="min-width:0;width:100%;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:11px";
    [accountName,accountCurrency,type,account,category,amount,currency,reference,description,invoiceCategory,invoiceAmount,invoiceCurrency,invoicePatient].forEach(x=>x.style.cssText=fieldStyle);
    [addAccount,save,invoiceSave].forEach(x=>x.style.cssText="border:0;border-radius:8px;padding:9px 12px;background:#18785f;color:white;font:inherit;font-size:11px");
    const refresh=async()=>{
      try{
        const [a,e,iv]=await Promise.all([api("/api/org/finance/accounts"),api("/api/org/finance/entries"),api("/api/org/finance/invoices")]);
        accounts.replaceChildren();account.replaceChildren();
        if(!a.accounts.length){const empty=document.createElement("small");empty.textContent="هنوز حساب صندوق نساخته‌اید.";accounts.append(empty);}
        a.accounts.forEach(item=>{
          const line=document.createElement("div");line.style.cssText="padding:8px;border:1px solid #e2ece7;border-radius:8px;font-size:11px";
          line.textContent=item.name+" · "+(item.currency==="AFN"?"افغانی":"دالر")+" · بیلانس: "+(Number(item.balance_minor)/100).toFixed(2);
          accounts.append(line);
          if(item.active){const o=document.createElement("option");o.value=item.id;o.textContent=item.name+" ("+item.currency+")";o.dataset.currency=item.currency;account.append(o);}
        });
        if(!account.options.length){const o=document.createElement("option");o.value="";o.textContent="ابتدا یک حساب بسازید";account.append(o);}
        const currencyTotals={AFN:{income:0,expense:0},USD:{income:0,expense:0}};
        e.totals.forEach(t=>{if(currencyTotals[t.currency]){currencyTotals[t.currency].income=Number(t.income_minor||0)/100;currencyTotals[t.currency].expense=Number(t.expense_minor||0)/100;}});
        totals.replaceChildren();
        for(const c of ["AFN","USD"]){const t=currencyTotals[c],line=document.createElement("p");line.style.cssText="margin:0;font-size:11px";line.textContent=(c==="AFN"?"افغانی":"دالر")+" — عواید: "+t.income.toFixed(2)+" | مصارف: "+t.expense.toFixed(2)+" | خالص: "+(t.income-t.expense).toFixed(2);totals.append(line);}
        entries.replaceChildren();
        if(!e.entries.length){const empty=document.createElement("small");empty.textContent="هنوز ثبت مالی وجود ندارد.";entries.append(empty);}
        e.entries.forEach(item=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:9px;display:grid;gap:4px";
          const label=document.createElement("strong");label.textContent=(item.entry_type==="income"?"عواید":"مصارف")+" · "+item.category+" · "+(Number(item.amount_minor)/100).toFixed(2)+" "+item.currency;label.style.fontSize="11px";
          const meta=document.createElement("small");meta.textContent=item.account_name+" · "+new Date(item.created_at).toLocaleString()+" · "+(item.reference||"بدون شماره مرجع");meta.style.color="#71877f";
          const note=document.createElement("p");note.textContent=item.description||"";note.style.cssText="font-size:11px;margin:0";
          row.append(label,meta,note);entries.append(row);
        });
        invoices.replaceChildren();
        if(!iv.invoices.length){const empty=document.createElement("small");empty.textContent="فاکتوری ثبت نشده است.";invoices.append(empty);}
        iv.invoices.forEach(item=>{const row=document.createElement("div");row.style.cssText="border:1px solid #e2ece7;border-radius:9px;padding:9px;display:grid;gap:5px";
          const label=document.createElement("strong");label.textContent=item.invoice_number+" · "+item.category;label.style.fontSize="11px";
          const paid=Number(item.paid_minor||0)/100,total=Number(item.total_minor)/100,remaining=Math.max(0,total-paid);
          const meta=document.createElement("small");meta.textContent="مبلغ: "+total.toFixed(2)+" "+item.currency+" · پرداخت‌شده: "+paid.toFixed(2)+" · باقی: "+remaining.toFixed(2)+" · "+({pending:"پرداخت‌نشده",partial:"پرداخت قسمی",paid:"تکمیل",cancelled:"لغو"}[item.status]||item.status);meta.style.cssText="font-size:10px;color:#71877f";
          row.append(label,meta);
          if(remaining>0){const pay=document.createElement("button");pay.type="button";pay.textContent="ثبت دریافت پرداخت";pay.style.cssText="border:0;border-radius:7px;padding:7px;background:#526b63;color:white;font:inherit;font-size:10px";pay.addEventListener("click",async()=>{const cash=prompt("مبلغ دریافتی ("+item.currency+") را وارد کنید:",remaining.toFixed(2));if(cash===null)return;const value=Number(cash);if(!Number.isFinite(value)||value<=0){status.textContent="مبلغ پرداخت معتبر نیست.";return;}const cashAccount=a.accounts.find(x=>x.active&&x.currency===item.currency);if(!cashAccount){status.textContent="برای این ارز ابتدا یک حساب صندوق بسازید.";return;}pay.disabled=true;try{await api("/api/org/finance/invoices/"+item.id+"/payments",{method:"POST",body:JSON.stringify({amount:value,accountId:cashAccount.id,method:"cash"})});await refresh();status.textContent="پرداخت ثبت شد.";}catch(err){status.textContent=err.message;}finally{pay.disabled=false;}});row.append(pay);}
          invoices.append(row);
        });
        status.textContent="دفتر مالی تازه شد.";
      }catch(err){status.textContent=err.message;}
    };
    accountForm.addEventListener("submit",async event=>{event.preventDefault();addAccount.disabled=true;try{await api("/api/org/finance/accounts",{method:"POST",body:JSON.stringify({name:accountName.value.trim(),currency:accountCurrency.value})});accountForm.reset();await refresh();}catch(e){status.textContent=e.message;}finally{addAccount.disabled=false;}});
    invoiceForm.addEventListener("submit",async event=>{event.preventDefault();invoiceSave.disabled=true;try{await api("/api/org/finance/invoices",{method:"POST",body:JSON.stringify({category:invoiceCategory.value.trim(),amount:Number(invoiceAmount.value),currency:invoiceCurrency.value,patientNumber:invoicePatient.value.trim()})});invoiceForm.reset();await refresh();status.textContent="فاکتور ایجاد شد.";}catch(e){status.textContent=e.message;}finally{invoiceSave.disabled=false;}});
    account.addEventListener("change",()=>{const selected=account.options[account.selectedIndex];if(selected?.dataset.currency)currency.value=selected.dataset.currency;});
    entryForm.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await api("/api/org/finance/entries",{method:"POST",body:JSON.stringify({type:type.value,accountId:account.value,category:category.value.trim(),amount:Number(amount.value),currency:currency.value,reference:reference.value.trim(),description:description.value.trim()})});entryForm.reset();await refresh();}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
    await refresh();
  }

  async function openPatientWorkspace(code){
    const detail=$("module-detail");if(!detail)return;
    detail.replaceChildren();
    const heading=document.createElement("strong");heading.textContent="پرونده‌های مریضان";
    const intro=document.createElement("p");intro.textContent="این محیط فقط برای آزمایش با اطلاعات ساختگی است؛ اطلاعات واقعی مریضان را وارد نکنید. علت مراجعه برای همه مراجعین الزامی است.";
    const status=document.createElement("p");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#9a5b18;margin:6px 0";
    const panel=document.createElement("div");panel.style.cssText="display:grid;gap:10px;margin-top:12px";
    detail.append(heading,intro,status,panel);
    if(currentUser?.role==="owner"){
      const reindex=document.createElement("button");reindex.type="button";reindex.textContent="بازسازی جست‌وجوی پرونده‌های قبلی";reindex.style.cssText="border:1px solid #b8d6c9;border-radius:8px;padding:9px 12px;background:#eff8f3;color:#17644f;font:inherit;font-size:11px";
      reindex.addEventListener("click",async()=>{reindex.disabled=true;let cursor="",total=0;try{for(;;){const result=await api("/api/org/patients/search/reindex?after="+encodeURIComponent(cursor),{method:"POST"});total+=result.indexed||0;status.textContent="شاخص‌گذاری پرونده‌های قبلی: "+total+" پرونده…";cursor=result.nextCursor||cursor;if(result.complete)break;if(!result.nextCursor||result.nextCursor===cursor&&!(result.indexed>0))throw new Error("ادامه شاخص‌گذاری متوقف شد؛ دوباره تلاش کنید.");}status.textContent="بازسازی تمام شد؛ "+total+" پرونده برای جست‌وجو آماده شد. حالا با حساب پذیرش احمد را جست‌وجو کنید.";}catch(e){status.textContent="شاخص‌گذاری کامل نشد: "+e.message;}finally{reindex.disabled=false;}});
      detail.insertBefore(reindex,panel);
    }
    const makeField=(placeholder,type="text")=>{const el=document.createElement("input");el.placeholder=placeholder;el.type=type;el.style.cssText="min-width:0;width:100%;padding:10px;border:1px solid #dce8e4;border-radius:9px;font:inherit;font-size:12px";return el;};
    const makeButton=(label)=>{const el=document.createElement("button");el.type="button";el.textContent=label;el.style.cssText="border:0;border-radius:8px;padding:9px 12px;background:#0f766e;color:white;font:inherit;font-size:11px";return el;};
    const list=document.createElement("div");list.style.cssText="display:grid;gap:8px";
    const taskPanel=document.createElement("section");taskPanel.style.cssText="display:grid;gap:8px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
    const taskTitle=document.createElement("strong");taskTitle.textContent=code==="doctors"?"درخواست‌های بین‌بخشی":"درخواست‌های رسیده به این بخش";
    const taskList=document.createElement("div");taskList.style.cssText="display:grid;gap:7px";taskPanel.append(taskTitle,taskList);
    const loadTasks=async()=>{
      if(code==="reception"||currentUser?.role==="owner")return;
      taskList.replaceChildren();
      try{
        const result=await api("/api/org/tasks");
        if(!result.tasks.length){const empty=document.createElement("small");empty.textContent="درخواستی وجود ندارد.";taskList.append(empty);return;}
        result.tasks.forEach(task=>{
          const row=document.createElement("div");row.style.cssText="border:1px solid #e7eeea;border-radius:8px;padding:8px;display:grid;gap:5px";
          const title=document.createElement("strong");title.textContent=(task.patientName||task.patientNumber)+" · "+task.encounterNumber;title.style.fontSize="11px";
          const desc=document.createElement("p");desc.textContent=task.description;desc.style.cssText="font-size:11px;margin:0";
          const taskStatusLabels={pending:"در انتظار پذیرش",accepted:"پذیرفته‌شده",in_progress:"در حال اجرا",awaiting_approval:"در انتظار تأیید",completed:"تکمیل‌شده",rejected:"ردشده",cancelled:"لغوشده"};const meta=document.createElement("small");meta.textContent=task.type+" · "+task.priority+" · "+(taskStatusLabels[task.status]||task.status);meta.style.color="#71877f";
          row.append(title,desc,meta);
          if(!["completed","rejected","cancelled"].includes(task.status)){
            const actions=document.createElement("div");actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
            const nextActions=task.status==="pending"?[["accepted","پذیرش"],["rejected","رد درخواست"]]:task.status==="accepted"?[["in_progress","شروع کار"],["rejected","رد درخواست"]]:task.status==="awaiting_approval"?[["completed","تأیید و تکمیل"],["rejected","رد درخواست"]]:[["completed","تکمیل"],["rejected","رد درخواست"]];for(const [state,label] of nextActions){
              const button=makeButton(label);button.addEventListener("click",async()=>{button.disabled=true;try{await api("/api/org/tasks/"+task.id+"/status",{method:"POST",body:JSON.stringify({status:state})});await loadTasks();}catch(e){status.textContent=e.message;}finally{button.disabled=false;}});
              actions.append(button);
            }
            row.append(actions);
          }
          taskList.append(row);
        });
      }catch(e){const error=document.createElement("small");error.textContent=e.message;taskList.append(error);}
    };
    const refreshPatients=async()=>{
      list.replaceChildren();
      if(code==="finance"){status.textContent="این بخش فقط درخواست‌های مالی را می‌بیند و به پرونده بالینی دسترسی ندارد.";return;}
      status.textContent="در حال دریافت پرونده‌ها…";
      try{
        const data=await api("/api/org/patients");
        if(!data.patients.length){status.textContent="هنوز پرونده‌ای برای این بخش ثبت نشده است.";return;}
        status.textContent="تعداد پرونده‌های قابل دسترس: "+data.patients.length;
        data.patients.forEach(patient=>{
          const row=document.createElement("div");row.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border:1px solid #e2ece7;border-radius:10px;padding:10px";
          const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small");
          name.textContent=patient.fullName||"بدون نام";name.style.fontSize="12px";
          meta.textContent=patient.patientNumber;meta.style.cssText="display:block;color:#71877f;font-size:10px;margin-top:4px";
          info.append(name,meta);const open=makeButton("باز کردن پرونده");
          open.addEventListener("click",()=>openPatient(patient.id));row.append(info,open);list.append(row);
        });
      }catch(e){status.textContent=e.message;}
    };
    const openPatient=async patientId=>{
      try{
        const data=await api("/api/org/patients/"+patientId);
        panel.replaceChildren();
        const back=makeButton("بازگشت به فهرست");back.addEventListener("click",()=>openPatientWorkspace(code));
        const title=document.createElement("strong");title.textContent=data.patient.fullName||"پرونده مریض";
        const meta=document.createElement("p");meta.textContent="شماره پرونده: "+data.patient.patientNumber+" · تماس: "+(data.patient.phone||"ثبت نشده");
        panel.append(back,title,meta);
        if(!data.encounters.length){const empty=document.createElement("p");empty.textContent="برای این بخش هنوز مراجعۀ قابل مشاهده ثبت نشده است.";panel.append(empty);}
        data.encounters.forEach(encounter=>{
          const box=document.createElement("section");box.style.cssText="border:1px solid #dce8e4;border-radius:10px;padding:10px;display:grid;gap:7px";
          const label=document.createElement("strong");label.textContent=encounter.encounterNumber+" · "+encounter.type+" · "+encounter.status;
          const complaint=document.createElement("p");complaint.textContent=encounter.chiefComplaint?.text||"شرح مراجعه ثبت نشده است.";
          box.append(label,complaint);
          const intake=encounter.chiefComplaint||{};
          const intakeFields=[["مدت مشکل",intake.onset],["علایم همراه",intake.symptoms],["سابقه",intake.history],["حساسیت‌ها",intake.allergies],["دواهای فعلی",intake.medications],["تخصص پیشنهادی",intake.suggestedSpecialty],["داکتر ارجاع‌شده",intake.assignedDoctor],["اتاق",intake.room],["اولویت",intake.urgency]];
          intakeFields.filter(([,value])=>value).forEach(([labelText,value])=>{
            const line=document.createElement("p");line.style.cssText="margin:0;font-size:11px;color:#526b63";
            line.textContent=labelText+": "+value;box.append(line);
          });
          const records=document.createElement("div");records.style.cssText="display:grid;gap:6px";
          const loadRecords=async()=>{
            try{
              const result=await api("/api/org/encounters/"+encounter.id+"/records");records.replaceChildren();
              result.records.forEach(record=>{const p=document.createElement("p");p.style.cssText="margin:0;padding:7px;background:#f5f8f6;border-radius:7px;font-size:11px";p.textContent=record.type+" — "+(record.payload.text||JSON.stringify(record.payload));records.append(p);});
              if(!result.records.length){const p=document.createElement("small");p.textContent="یادداشتی ثبت نشده است.";records.append(p);}
            }catch(e){const p=document.createElement("small");p.textContent=e.message;records.replaceChildren(p);}
          };
          const allowed={
            doctors:[["clinical_note","یادداشت بالینی"],["diagnosis","تشخیص"],["prescription","نسخه"],["discharge_summary","خلاصه رخصتی"]],
            nursing:[["clinical_note","یادداشت پرستاری"]],
            laboratory:[["lab_result","نتیجه لابراتوار"]],
            radiology:[["imaging_report","گزارش تصویربرداری"]],
            pharmacy:[["other","یادداشت دواخانه"]]
          }[code]||[];
          if(allowed.length&&currentUser?.role!=="owner"){
            const form=document.createElement("form");form.style.cssText="display:grid;gap:7px";
            const type=document.createElement("select");allowed.forEach(([value,labelText])=>{const option=document.createElement("option");option.value=value;option.textContent=labelText;type.append(option);});
            const content=document.createElement("textarea");content.placeholder="متن یادداشت یا نتیجه را وارد کنید";content.required=true;content.rows=3;content.style.cssText="width:100%;padding:9px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:12px";
            const save=makeButton("ثبت یادداشت رمزگذاری‌شده");save.type="submit";
            form.append(type,content,save);
            form.addEventListener("submit",async event=>{event.preventDefault();save.disabled=true;try{await api("/api/org/encounters/"+encounter.id+"/records",{method:"POST",body:JSON.stringify({type:type.value,payload:{text:content.value.trim()}})});content.value="";await loadRecords();}catch(e){status.textContent=e.message;}finally{save.disabled=false;}});
            box.append(form);
          }
          if(code==="doctors"&&currentUser?.role==="department_manager"){
            const taskForm=document.createElement("form");taskForm.style.cssText="display:grid;gap:7px;border-top:1px solid #e7eeea;padding-top:8px";
            const target=document.createElement("select");
            for(const [value,labelText] of [["laboratory","لابراتوار"],["radiology","رادیولوژی"],["pharmacy","دواخانه"],["finance","مالی"]]){const option=document.createElement("option");option.value=value;option.textContent=labelText;target.append(option);}
            const description=document.createElement("textarea");description.placeholder="شرح درخواست برای بخش مقصد";description.required=true;description.rows=2;description.style.cssText="width:100%;padding:8px;border:1px solid #dce8e4;border-radius:8px;font:inherit;font-size:12px";
            const send=makeButton("ارسال درخواست بین‌بخشی");send.type="submit";taskForm.append(target,description,send);
            taskForm.addEventListener("submit",async event=>{event.preventDefault();send.disabled=true;try{await api("/api/org/encounters/"+encounter.id+"/tasks",{method:"POST",body:JSON.stringify({targetDepartmentCode:target.value,description:description.value.trim(),priority:"normal"})});description.value="";status.textContent="درخواست به بخش مقصد فرستاده شد.";await loadTasks();}catch(e){status.textContent=e.message;}finally{send.disabled=false;}});
            box.append(taskForm);
          }
          box.append(records);panel.append(box);loadRecords();
        });
      }catch(e){status.textContent=e.message;}
    };
    if(code==="reception"&&currentUser?.role==="department_manager"){
      const form=document.createElement("form");form.style.cssText="display:grid;gap:8px;border:1px solid #dce8e4;border-radius:10px;padding:10px";
      const sectionTitle=document.createElement("strong");sectionTitle.textContent="ثبت مراجعه جدید و ارجاع به داکتر";
      const fullName=makeField("نام کامل مریض *"),phone=makeField("شماره تماس"),nationalId=makeField("شماره تذکره (اختیاری)"),birthDate=makeField("تاریخ تولد (اختیاری)");
      const complaint=document.createElement("textarea");complaint.placeholder="علت مراجعه را به زبان خود مریض ثبت کنید *";complaint.required=true;complaint.rows=3;
      const onset=makeField("از چه زمانی این مشکل شروع شده؟");
      const symptoms=document.createElement("textarea");symptoms.placeholder="علایم همراه (اختیاری)";symptoms.rows=2;
      const history=document.createElement("textarea");history.placeholder="سابقه بیماری یا مراجعه قبلی (اختیاری)";history.rows=2;
      const allergies=makeField("حساسیت‌ها (در صورت نبودن بنویسید: ندارد)");
      const medications=makeField("دواهای فعلی (اختیاری)");
      const urgency=document.createElement("select");[["routine","عادی"],["urgent","عاجل"],["emergency","حالت اضطراری — ارزیابی فوری"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;urgency.append(o);});
      const urgencyHint=document.createElement("small");urgencyHint.textContent="موارد عاجل باید بدون انتظار در صف معمول، فوراً به مسئول عاجل شفاخانه معرفی شوند.";
      urgency.addEventListener("change",()=>{urgencyHint.textContent=urgency.value==="emergency"?"حالت اضطراری: مریض را فوراً به بخش عاجل معرفی کنید؛ ثبت در سیستم جایگزین رسیدگی فوری نیست.":"موارد عاجل باید بدون انتظار در صف معمول، فوراً به مسئول عاجل شفاخانه معرفی شوند.";});
      const specialty=document.createElement("select");
      const specialties=["داخله عمومی","چشم","قلب و عروق","اطفال","نسایی و ولادی","اورتوپیدی","گوش، گلو و بینی","جلدی","اعصاب","جراحی عمومی","دندان‌پزشکی","روان‌پزشکی","نفرولوژی","رادیولوژی","لابراتوار","سایر"];
      specialties.forEach(v=>{const o=document.createElement("option");o.value=v;o.textContent=v;specialty.append(o);});
      const specialtyHint=document.createElement("small");specialtyHint.textContent="پیشنهاد تخصص فقط راهنمای اولیه است؛ تشخیص نهایی با داکتر است.";
      const doctor=document.createElement("select");
      const scheduleHint=document.createElement("small");scheduleHint.textContent="برنامه کاری ثبت‌شده را بررسی می‌کنیم؛ برنامه به‌تنهایی حضور فزیکی داکتر را ثابت نمی‌کند.";
      const loadSchedules=async()=>{
        try{
          const data=await api("/api/org/doctors/schedule");doctor.replaceChildren();
          const none=document.createElement("option");none.value="";none.textContent="ارسال به صف عمومی داکتران";doctor.append(none);
          const weekday=data.currentWeekday,clock=data.currentTime;
          const matches=(data.schedules||[]).filter(x=>x.active&&x.weekday===weekday&&x.start_time<=clock&&x.end_time>clock&&x.specialty===specialty.value);
          matches.forEach(x=>{const o=document.createElement("option");o.value=x.id;o.textContent=x.doctor_name+" · "+(x.location||"اتاق ثبت نشده");doctor.append(o);});
          if(matches.length){scheduleHint.textContent="داکتران دارای برنامه فعال این تخصص: "+matches.length;}
          else{
            const future=(data.schedules||[]).filter(x=>x.active&&x.specialty===specialty.value).map(x=>({...x,daysUntil:(x.weekday-weekday+7)%7})).filter(x=>x.daysUntil>0||(x.daysUntil===0&&x.start_time>clock)).sort((a,b)=>a.daysUntil-b.daysUntil||a.start_time.localeCompare(b.start_time));
            const next=future[0],days=["یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه","شنبه"];
            scheduleHint.textContent=next?"اکنون داکتر حاضر در برنامه ثبت‌شده نیست؛ نزدیک‌ترین برنامه بعدی: "+next.doctor_name+"، "+days[next.weekday]+" ساعت "+next.start_time+". مراجعه فعلی به صف داکتران می‌رود.":"داکتر فعال یا برنامه بعدی برای این تخصص ثبت نشده؛ مراجعه به صف داکتران می‌رود.";
          }
        }catch(e){scheduleHint.textContent="برنامه داکتران دریافت نشد؛ مراجعه به صف عمومی فرستاده می‌شود.";}
      };
      const suggest=()=>{
        const t=complaint.value.toLowerCase();
        const rules=[[/چشم|دید|بینای|پلک/,"چشم"],[/قلب|سینه|تپش|نفس تنگ/,"قلب و عروق"],[/گوش|گلو|بینی|سینوس/,"گوش، گلو و بینی"],[/شکم|معده|روده|دل درد|بطنی/,"داخله عمومی"],[/تب|سرفه|گلو درد/,"داخله عمومی"],[/طفل|نوزاد|کودک/,"اطفال"],[/حاملگی|باردار|قاعدگی|رحم/,"نسایی و ولادی"],[/استخوان|مفصل|شکستگی|کمر/,"اورتوپیدی"]];
        const found=rules.find(([p])=>p.test(t));if(found&&specialty.value!==found[1]){specialty.value=found[1];loadSchedules();}
      };
      complaint.addEventListener("input",suggest);specialty.addEventListener("change",loadSchedules);
      const submit=makeButton("ثبت علت مراجعه و ارجاع");submit.type="submit";
      form.append(sectionTitle,fullName,phone,nationalId,birthDate,complaint,onset,symptoms,history,allergies,medications,urgency,urgencyHint,specialty,specialtyHint,doctor,scheduleHint,submit);
      form.addEventListener("submit",async event=>{
        event.preventDefault();if(!complaint.value.trim()){status.textContent="ثبت علت مراجعه الزامی است.";complaint.focus();return;}
        submit.disabled=true;status.textContent="در حال ثبت پرونده و ارجاع…";
        try{
          const result=await api("/api/org/reception/intakes",{method:"POST",body:JSON.stringify({
            fullName:fullName.value.trim(),phone:phone.value.trim(),nationalId:nationalId.value.trim(),birthDate:birthDate.value.trim(),
            chiefComplaint:complaint.value.trim(),onset:onset.value.trim(),symptoms:symptoms.value.trim(),history:history.value.trim(),
            allergies:allergies.value.trim(),medications:medications.value.trim(),urgency:urgency.value,
            suggestedSpecialty:specialty.value,doctorScheduleId:doctor.value||null
          })});
          form.reset();await loadSchedules();
          status.textContent="مراجعه ثبت شد · پرونده: "+result.patientNumber+" · "+(result.assignedDoctor?"ارجاع به "+result.assignedDoctor+"، "+(result.room||"اتاق ثبت‌شده"):"در صف داکتران قرار گرفت.");
          await refreshPatients();
        }catch(e){status.textContent=e.message;}finally{submit.disabled=false;}
      });
      panel.append(form);await loadSchedules();
    }
    if(code==="reception"){const appointments=makeButton("مدیریت نوبت‌های ملاقات");appointments.addEventListener("click",openAppointmentsWorkspace);panel.append(appointments);}
    const refresh=makeButton("تازه‌سازی فهرست");refresh.addEventListener("click",async()=>{await refreshPatients();await loadTasks();});
    if(code!=="reception"&&currentUser?.role==="department_manager")panel.append(taskPanel);
    panel.append(refresh,list);
    await refreshPatients();if(currentUser?.role==="department_manager")await loadTasks();
  }


  let orgChatReady=false,orgChatConversationId="",orgChatReload=null,orgChatToolbar=null;
  async function initializeOrganizationChat(){
    if(!chatCard)return;
    if(orgChatToolbar)orgChatToolbar.hidden=false;
    const messages=$("messages"),chatForm=$("chat-form"),prompt=$("prompt"),send=$("send");
    if(!messages||!chatForm||!prompt||!send)return;
    if(!orgChatReady){
      orgChatReady=true;
      const toolbar=document.createElement("div");toolbar.style.cssText="display:grid;gap:8px;padding:10px 12px;border-bottom:1px solid #e5eee9;background:#f8fbf9";
      const controls=document.createElement("div");controls.style.cssText="display:flex;gap:7px;align-items:center;flex-wrap:wrap";
      const newButton=document.createElement("button");newButton.type="button";newButton.textContent="＋ گفتگوی تازه";newButton.style.cssText="border:0;border-radius:8px;padding:8px 11px;background:#0f766e;color:white;font:inherit;font-size:12px;font-weight:700";
      const historyButton=document.createElement("button");historyButton.type="button";historyButton.textContent="گفتگوهای قبلی";historyButton.style.cssText="border:1px solid #d5e4dc;border-radius:8px;padding:8px 11px;background:white;color:#245447;font:inherit;font-size:12px";
      const deleteButton=document.createElement("button");deleteButton.type="button";deleteButton.textContent="حذف این گفتگو";deleteButton.style.cssText="border:1px solid #f0d7d3;border-radius:8px;padding:8px 11px;background:#fff8f7;color:#a33b32;font:inherit;font-size:12px";
      const status=document.createElement("small");status.textContent="گفتگوها به‌صورت خصوصی در حساب شما ذخیره می‌شوند.";status.style.cssText="color:#647b72;font-size:11px";
      const list=document.createElement("div");list.hidden=true;list.style.cssText="display:grid;gap:5px;max-height:180px;overflow:auto";
      controls.append(newButton,historyButton,deleteButton);toolbar.append(controls,list,status);chatCard.prepend(toolbar);orgChatToolbar=toolbar;
      const renderMessages=rows=>{
        messages.replaceChildren();
        if(!rows.length){const welcome=document.createElement("div");welcome.className="message assistant";welcome.textContent="سلام! من دستیار هوشمند محیا هستم. گفتگوهای شما در همین حساب محفوظ می‌ماند.";messages.append(welcome);}
        rows.forEach(row=>{const el=document.createElement("div");el.className="message "+row.role;el.textContent=row.content;messages.append(el);});
        messages.scrollTop=messages.scrollHeight;
      };
      const loadConversation=async id=>{
        const data=await api("/api/org/chat/messages?conversationId="+encodeURIComponent(id));
        orgChatConversationId=id;renderMessages(data.messages||[]);
        status.textContent="گفتگو ذخیره است؛ پس از خروج و ورود دوباره نیز باقی می‌ماند.";
      };
      const loadConversationList=async()=>{
        const data=await api("/api/org/chat/conversations");list.replaceChildren();
        (data.conversations||[]).forEach(conv=>{
          const pick=document.createElement("button");pick.type="button";pick.textContent=conv.title||"گفتگوی بدون عنوان";pick.style.cssText="width:100%;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:1px solid #dce8e2;border-radius:8px;background:white;padding:8px;font:inherit;font-size:12px";
          pick.addEventListener("click",async()=>{try{await loadConversation(conv.id);list.hidden=true;}catch(e){status.textContent=e.message;}});
          list.append(pick);
        });
        if(!data.conversations?.length){const empty=document.createElement("small");empty.textContent="هنوز گفتگوی قبلی وجود ندارد.";list.append(empty);}
        return data.conversations||[];
      };
      const createConversation=async()=>{
        const data=await api("/api/org/chat/conversations",{method:"POST",body:JSON.stringify({})});
        orgChatConversationId=data.conversation.id;renderMessages([]);await loadConversationList();status.textContent="گفتگوی تازه آماده است.";
      };
      orgChatReload=async()=>{
        const conversations=await loadConversationList();
        if(conversations.length)await loadConversation(conversations[0].id);
        else await createConversation();
      };
      newButton.addEventListener("click",async()=>{try{await createConversation();list.hidden=true;}catch(e){status.textContent=e.message;}});
      historyButton.addEventListener("click",async()=>{try{await loadConversationList();list.hidden=!list.hidden;}catch(e){status.textContent=e.message;}});
      deleteButton.addEventListener("click",async()=>{
        if(!orgChatConversationId)return;
        if(!window.confirm("این گفتگو و پیام‌های آن برای همیشه حذف شود؟"))return;
        try{await api("/api/org/chat/conversations/"+orgChatConversationId,{method:"DELETE"});orgChatConversationId="";await orgChatReload();}
        catch(e){status.textContent=e.message;}
      });
      const sendOrganizationMessage=async value=>{
        const clean=String(value||"").trim();if(!clean)return;
        prompt.value="";prompt.disabled=true;send.disabled=true;status.textContent="در حال دریافت پاسخ و ذخیره گفتگو…";
        try{
          const data=await api("/api/org/chat/send",{method:"POST",body:JSON.stringify({conversationId:orgChatConversationId||null,message:clean})});
          orgChatConversationId=data.conversationId;
          const historyData=await api("/api/org/chat/messages?conversationId="+encodeURIComponent(orgChatConversationId));
          renderMessages(historyData.messages||[]);await loadConversationList();status.textContent="پیام و پاسخ با موفقیت ذخیره شد.";
        }catch(e){status.textContent=e.message||"ذخیره گفتگو انجام نشد.";}
        finally{prompt.disabled=false;send.disabled=false;prompt.focus();}
      };
      chatForm.addEventListener("submit",event=>{
        if(!currentUser)return;
        event.preventDefault();event.stopImmediatePropagation();sendOrganizationMessage(prompt.value);
      },true);
      $("suggestions")?.addEventListener("click",event=>{
        if(!currentUser)return;
        const button=event.target.closest("button[data-question]");if(!button)return;
        event.preventDefault();event.stopImmediatePropagation();sendOrganizationMessage(button.dataset.question);
      },true);
    }
    try{await orgChatReload();}catch(e){const status=chatCard.querySelector("small");if(status)status.textContent=e.message||"تاریخچه گفتگو بارگذاری نشد.";}
  }

  function setupPlanningModule(){
    const grid=orgView.querySelector(".org-grid");if(!grid||grid.querySelector('[data-module="پلان و عملیات"]'))return;
    const card=document.createElement("button");card.type="button";card.className="org-module";card.dataset.module="پلان و عملیات";card.dataset.detail="پلان مصوب منابع و ثبت وضعیت واقعی اجرای شیفت و خدمات.";
    card.innerHTML="<span>▦</span><strong>پلان و عملیات</strong><small>شیفت‌ها، منابع، حضور و وضعیت جاری</small>";grid.append(card);
  }
  async function openResourcePlanning(){
    const detail=$("module-detail");if(!detail)return;detail.replaceChildren();
    const heading=document.createElement("strong");heading.textContent="پلان و عملیات شفاخانه";heading.style.fontSize="17px";
    const intro=document.createElement("p");intro.textContent="پلان رسمی، حضور واقعی و وضعیت جاری خدمت جداگانه ثبت می‌شوند. ثبت شیفت به‌تنهایی به معنی حاضر بودن یا ظرفیت آزاد نیست.";intro.style.cssText="font-size:12px;color:#64766f;line-height:1.8";
    const panel=document.createElement("div");panel.style.cssText="display:grid;gap:14px;margin-top:10px";
    const style="min-width:0;width:100%;padding:9px;border:1px solid #dce8e4;border-radius:8px;background:#fff;font:inherit;font-size:12px;box-sizing:border-box";
    const field=(placeholder,type="text")=>{const x=document.createElement("input");x.placeholder=placeholder;x.type=type;x.style.cssText=style;return x;};
    const select=(items)=>{const x=document.createElement("select");x.style.cssText=style;items.forEach(([value,label])=>{const o=document.createElement("option");o.value=value;o.textContent=label;x.append(o);});return x;};
    const block=(title)=>{const box=document.createElement("section");box.style.cssText="display:grid;gap:8px;padding:12px;border:1px solid #e1ebe6;border-radius:11px";const h=document.createElement("strong");h.textContent=title;h.style.fontSize="13px";box.append(h);return box;};
    const status=document.createElement("p");status.style.cssText="font-size:11px;margin:0";
    const planForm=document.createElement("form");planForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px";
    const planDept=select([]),resourceType=select([["doctor","داکتر"],["staff","کارمند"],["room","اتاق/معاینه‌خانه"],["service","خدمت"],["equipment","تجهیزات"]]),resourceName=field("نام داکتر یا منبع"),specialty=field("تخصص (اختیاری)"),location=field("محل/اتاق (اختیاری)"),weekday=select([["0","یک‌شنبه"],["1","دوشنبه"],["2","سه‌شنبه"],["3","چهارشنبه"],["4","پنج‌شنبه"],["5","جمعه"],["6","شنبه"]]),start=field("ساعت شروع","time"),end=field("ساعت ختم","time"),capacity=field("ظرفیت برنامه‌ریزی‌شده","number"),effectiveFrom=field("تاریخ آغاز اعتبار","date"),effectiveTo=field("تاریخ ختم اعتبار (اختیاری)","date");
    capacity.min="1";capacity.max="10000";capacity.value="1";
    const planSubmit=document.createElement("button");planSubmit.type="submit";planSubmit.textContent="ثبت پلان";planSubmit.style.cssText="grid-column:1/-1;padding:10px;border:0;border-radius:8px;background:#176b58;color:white;font:inherit";
    planForm.append(planDept,resourceType,resourceName,specialty,location,weekday,start,end,capacity,effectiveFrom,effectiveTo,planSubmit);
    const planBox=block("۱. پلان مصوب منابع و شیفت‌ها");planBox.append(planForm);
    const eventForm=document.createElement("form");eventForm.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px";
    const eventDept=select([]),eventResourceType=select([["doctor","داکتر"],["staff","کارمند"],["room","اتاق/معاینه‌خانه"],["service","خدمت"],["equipment","تجهیزات"]]),eventName=field("نام دقیق منبع"),eventType=select([["present","حاضر"],["absent","غایب"],["shift_started","شروع شیفت"],["shift_ended","پایان شیفت"],["room_open","اتاق فعال"],["room_closed","اتاق بسته"],["busy","مصروف"],["available","آزاد"],["queue_entered","ورود به صف"],["queue_called","فراخوان صف"],["service_started","شروع خدمت"],["service_completed","ختم خدمت"],["cancelled","لغو"],["no_show","عدم مراجعه"]]),expiry=field("اعتبار وضعیت تا","datetime-local"),note=field("یادداشت (اختیاری)");
    const planChoice=select([["","بدون اتصال به پلان"]]);expiry.required=true;
    const eventSubmit=document.createElement("button");eventSubmit.type="submit";eventSubmit.textContent="ثبت وضعیت واقعی";eventSubmit.style.cssText="grid-column:1/-1;padding:10px;border:0;border-radius:8px;background:#245d85;color:white;font:inherit";
    eventForm.append(eventDept,eventResourceType,eventName,eventType,planChoice,expiry,note,eventSubmit);
    const eventBox=block("۲. وضعیت واقعی حضور و عملیات");eventBox.append(eventForm);
    const refreshButton=document.createElement("button");refreshButton.type="button";refreshButton.textContent="تازه‌سازی پلان و رویدادها";refreshButton.style.cssText="padding:9px;border:1px solid #dce8e4;border-radius:8px;background:#f5f9f7;font:inherit";
    const planList=document.createElement("div"),eventList=document.createElement("div");planList.style.cssText=eventList.style.cssText="display:grid;gap:7px";
    const lists=block("۳. وضعیت ثبت‌شده");lists.append(refreshButton,status,planList,eventList);panel.append(planBox,eventBox,lists);detail.append(heading,intro,panel);
    const departments=await api("/api/org/departments");
    planDept.add(new Option("انتخاب بخش",""));eventDept.add(new Option("انتخاب بخش",""));planDept.required=true;eventDept.required=true;
    const permitted=currentUser?.role==="department_manager"?departments.departments.filter(d=>d.id===currentUser.departmentId):departments.departments;
    for(const d of permitted){for(const sel of [planDept,eventDept]){const opt=document.createElement("option");opt.value=d.id;opt.textContent=d.name;sel.append(opt);}}
    if(currentUser?.role==="department_manager"){planDept.value=currentUser.departmentId;eventDept.value=currentUser.departmentId;}
    const kabulEpoch=value=>{if(!value)return null;const [date,time]=value.split("T"),[year,month,day]=date.split("-").map(Number),[hour,minute]=time.split(":").map(Number);return Date.UTC(year,month-1,day,hour,minute)-270*60*1000;};
    const today=new Date(Date.now()+4.5*60*60*1000).toISOString().slice(0,10);effectiveFrom.value=today;expiry.value=new Date(Date.now()+60*60*1000+4.5*60*60*1000).toISOString().slice(0,16);
    const refresh=async()=>{
      const dept=currentUser?.role==="department_manager"?"?departmentId="+encodeURIComponent(currentUser.departmentId):"";
      const [plans,events]=await Promise.all([api("/api/org/planning/plans"+dept),api("/api/org/planning/events"+dept)]);
      planList.replaceChildren();eventList.replaceChildren();planChoice.replaceChildren();planChoice.add(new Option("بدون اتصال به پلان",""));
      plans.plans.forEach(p=>{const label=p.resource_name+" — "+p.start_time+" تا "+p.end_time+" · ظرفیت "+p.capacity;const option=new Option(label,p.id);option.dataset.department=p.department_id;option.dataset.resourceType=p.resource_type;option.dataset.resourceName=p.resource_name;planChoice.add(option);const row=document.createElement("div");row.style.cssText="padding:9px;border:1px solid #e4ece8;border-radius:8px;font-size:11px";const state=p.current_event||"وضعیت زنده تأیید نشده";row.textContent=p.resource_name+" · "+p.resource_type+" · "+["یک‌شنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنج‌شنبه","جمعه","شنبه"][p.weekday]+" · "+p.start_time+"–"+p.end_time+" · ظرفیت "+p.capacity+" · "+state+" · "+p.effective_from;planList.append(row);});
      filterPlanChoices();
      if(!plans.plans.length)planList.textContent="هنوز پلان مصوبی ثبت نشده است.";
      events.events.slice(0,60).forEach(e=>{const row=document.createElement("div");row.style.cssText="padding:8px;border-bottom:1px solid #edf2ef;font-size:11px";row.textContent=e.resource_name+" · "+e.event_type+" · "+new Date(e.event_at).toLocaleString("fa-AF");eventList.append(row);});
      if(!events.events.length)eventList.textContent="هنوز رویداد عملیاتی ثبت نشده است.";
      status.textContent="تازه‌سازی: "+new Date(plans.asOf).toLocaleString("fa-AF")+" · وضعیت‌های منقضی‌شده به‌عنوان وضعیت زنده نمایش داده نمی‌شوند.";
    };
    planForm.addEventListener("submit",async e=>{e.preventDefault();planSubmit.disabled=true;try{await api("/api/org/planning/plans",{method:"POST",body:JSON.stringify({departmentId:planDept.value,resourceType:resourceType.value,resourceName:resourceName.value,specialty:specialty.value||undefined,location:location.value||undefined,weekday:Number(weekday.value),startTime:start.value,endTime:end.value,capacity:Number(capacity.value),effectiveFrom:effectiveFrom.value,effectiveTo:effectiveTo.value||null})});resourceName.value="";status.textContent="پلان ثبت شد.";await refresh();}catch(err){status.textContent=err.message;}finally{planSubmit.disabled=false;}});
    eventForm.addEventListener("submit",async e=>{e.preventDefault();eventSubmit.disabled=true;try{await api("/api/org/planning/events",{method:"POST",body:JSON.stringify({departmentId:eventDept.value,resourceType:eventResourceType.value,resourceName:eventName.value,eventType:eventType.value,planId:planChoice.value||null,expiresAt:kabulEpoch(expiry.value),note:note.value||undefined})});note.value="";status.textContent="وضعیت ثبت شد.";await refresh();}catch(err){status.textContent=err.message;}finally{eventSubmit.disabled=false;}});
    refreshButton.addEventListener("click",()=>refresh().catch(e=>status.textContent=e.message));
    await refresh();
  }

  function enterModuleView(){
    const grid=orgView.querySelector(".org-grid");if(grid)grid.hidden=true;
    const heading=orgView.querySelector(".org-heading");if(heading)heading.hidden=true;
    const notice=orgView.querySelector(".org-notice");if(notice)notice.hidden=true;
    const admin=$("org-user-admin");if(admin)admin.hidden=true;
    const detail=$("module-detail");
    if(detail){
      detail.hidden=false;
      detail.style.cssText="position:fixed!important;inset:0!important;z-index:10000!important;width:100vw!important;height:100dvh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:calc(16px + env(safe-area-inset-top)) 14px calc(18px + env(safe-area-inset-bottom))!important;box-sizing:border-box!important;overflow-x:hidden!important;overflow-y:auto!important;background:#fff!important;border:0!important;border-radius:0!important;box-shadow:none!important;transform:none!important";
      detail.setAttribute("role","main");detail.setAttribute("aria-label","صفحه مستقل بخش انتخاب‌شده");
    }
  }
  function addModuleBackButton(){
    const detail=$("module-detail");if(!detail)return;
    if(detail.querySelector(".org-module-back"))return;
    const back=document.createElement("button");
    back.type="button";back.className="org-module-back";
    back.textContent="← بازگشت به صفحه اصلی بخش سازمانی";
    back.style.cssText="display:block;width:100%;margin:0 0 14px;padding:11px 14px;border:1px solid #cfe0d8;border-radius:10px;background:#f3f8f5;color:#176b58;font:inherit;font-size:12px;font-weight:700;text-align:right;cursor:pointer";
    back.addEventListener("click",returnToOrganizationHome);detail.prepend(back);
  }
  function returnToOrganizationHome(){
    const detail=$("module-detail");
    if(chatCard&&chatCardHomeParent){
      chatCardHomeParent.insertBefore(chatCard,chatCardHomeNext&&chatCardHomeNext.parentNode===chatCardHomeParent?chatCardHomeNext:null);hideChatCard();
    }
    if(chatCard){
      chatCard.removeAttribute("style");
      const messages=$("messages");if(messages)messages.removeAttribute("style");
      const suggestions=$("suggestions");if(suggestions)suggestions.removeAttribute("style");
      const composer=$("chat-form");if(composer)composer.removeAttribute("style");
      const privacy=chatCard.querySelector(".privacy");if(privacy)privacy.hidden=false;
    }
    if(detail){detail.replaceChildren();detail.hidden=true;detail.removeAttribute("style");detail.removeAttribute("role");detail.removeAttribute("aria-label");}
    const grid=orgView.querySelector(".org-grid");if(grid)grid.hidden=false;
    const heading=orgView.querySelector(".org-heading");if(heading)heading.hidden=false;
    const notice=orgView.querySelector(".org-notice");if(notice)notice.hidden=false;
    const admin=$("org-user-admin");if(admin)admin.hidden=false;
    orgView.querySelectorAll(".org-module").forEach(item=>item.classList.remove("selected"));
  }
  async function showModule(card){
    if(currentUser?.role==="department_manager"&&card.hidden)return;
    const detail=$("module-detail");if(!detail)return;
    enterModuleView();
    if((card.dataset.module||"")==="چت با هوش مصنوعی"){
      setupChatModule();detail.replaceChildren();
      detail.style.display="flex";detail.style.flexDirection="column";detail.style.gap="10px";
      const heading=document.createElement("strong");heading.textContent="چت با هوش مصنوعی";heading.style.cssText="font-size:17px;flex:0 0 auto";
      const intro=document.createElement("p");intro.textContent="برای گفتگو با دستیار هوشمند پیام خود را بنویسید.";intro.style.cssText="font-size:12px;color:#71877f;flex:0 0 auto";
      detail.append(heading,intro);
      if(chatCard){
        showChatCard();chatCard.style.cssText="display:flex;flex:1 1 auto;flex-direction:column;min-height:0;width:100%;max-width:none;margin:0;border:0;border-radius:0;box-shadow:none;overflow:hidden";
        const messages=$("messages");if(messages)messages.style.cssText="flex:1 1 auto;min-height:0;height:auto;max-height:none;overflow-y:auto;padding:16px";
        const suggestions=$("suggestions");if(suggestions)suggestions.style.cssText="flex:0 0 auto;display:flex;gap:6px;flex-wrap:wrap;padding:8px 10px";
        const composer=$("chat-form");if(composer)composer.style.cssText="flex:0 0 auto;display:flex;gap:8px;padding:10px";
        const privacy=chatCard.querySelector(".privacy");if(privacy)privacy.hidden=true;
        detail.append(chatCard);
      }
      addModuleBackButton();initializeOrganizationChat();return;
    }
    if(chatCard)hideChatCard();
    if((card.dataset.module||"").includes("پلان و عملیات")){await openResourcePlanning();addModuleBackButton();return;}
    if((card.dataset.module||"").includes("گدام")){await openInventory();addModuleBackButton();return;}
    const code=(currentUser?.departmentId||"").split(":").pop();
    if(currentUser?.role==="general_manager"&&(card.dataset.module||"").includes("پذیرش")){await openAppointmentsWorkspace();addModuleBackButton();return;}
    if(currentUser?.role==="owner"){
      const moduleName=card.dataset.module||"";
      if(moduleName.includes("پذیرش")){await openPatientWorkspace("reception");addModuleBackButton();return;}
      if(moduleName.includes("پرستاری")){await openPatientWorkspace("nursing");addModuleBackButton();return;}
      if(moduleName.includes("لابراتوار")){await openPatientWorkspace("laboratory");addModuleBackButton();return;}
      if(moduleName.includes("رادیولوژی")){await openPatientWorkspace("radiology");addModuleBackButton();return;}
    }
    if(code==="finance"||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("مالی"))){await openFinanceWorkspace();addModuleBackButton();return;}
    if(code==="wards"||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("بسترها"))){await openBedsWorkspace();addModuleBackButton();return;}
    if(code==="pharmacy"||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("دواخانه"))){await openPharmacyWorkspace();addModuleBackButton();return;}
    if(code==="doctors"||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("داکتران"))){await openResourcePlanning();addModuleBackButton();return;}
    if(code==="hr"||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("منابع بشری"))){await openHrWorkspace();addModuleBackButton();return;}
    if(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes("مدیریت عمومی")){await openReportsWorkspace();addModuleBackButton();return;}
    const operationMap=[["information","معلومات"],["wards","بسترها"],["equipment","تجهیزات"],["general_services","خدمات عمومی"],["public_relations","روابط عمومی"]];
    const operation=operationMap.find(([key,label])=>code===key||(currentUser?.role!=="department_manager"&&(card.dataset.module||"").includes(label)));
    if(operation){await openOperationsWorkspace(operation[0],card.dataset.module||departmentNames[operation[0]]);addModuleBackButton();return;}
    if(["reception","doctors","nursing","laboratory","radiology","pharmacy"].includes(code)){await openPatientWorkspace(code);addModuleBackButton();return;}
    detail.replaceChildren();const heading=document.createElement("strong"),paragraph=document.createElement("p");heading.textContent=card.dataset.module||"بخش انتخاب‌شده";paragraph.textContent=card.dataset.detail||"برای این بخش توضیحات بیشتری ثبت نشده است.";detail.append(heading,paragraph);addModuleBackButton();
  }
  async function refresh(){
    try{const data=await api("/api/org/session");if(!data.authenticated)return false;currentUser=data.user;orgView.hidden=false;$("public-view").hidden=true;loginPanel.hidden=true;applyRole(currentUser);return true;}
    catch(_){return false;}
  }
  if(form)form.addEventListener("submit",async event=>{
    event.preventDefault();event.stopImmediatePropagation();loginMessage.textContent="در حال بررسی اطلاعات ورود…";loginButton.disabled=true;
    try{await api("/api/org/login",{method:"POST",body:JSON.stringify({username:$("org-user").value.trim(),password:$("org-pass").value})});$("org-user").value="";$("org-pass").value="";await refresh();}
    catch(e){
      if(e.status===503){
        try{
          const response=await fetch("/api/management/login",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({username:$("org-user").value.trim(),password:$("org-pass").value})});
          const data=await response.json();if(!response.ok)throw new Error(data.error||"ورود انجام نشد.");
          const old=await fetch("/api/management/session",{credentials:"same-origin",cache:"no-store"});const state=await old.json();if(!state.authenticated)throw new Error("نشست ایجاد نشد.");
          loginPanel.hidden=true;orgView.hidden=false;$("public-view").hidden=true;setupChatModule();
          const h=orgView.querySelector(".org-heading h2");if(h)h.textContent="بخش سازمانی — نسخه نمایشی";
          const n=orgView.querySelector(".org-notice");if(n)n.textContent="این ورود قدیمی صرفاً نمایشی است؛ برای حساب‌های مستقل، پایگاه داده سازمانی باید تنظیم شود.";
        }catch(oldError){loginMessage.textContent=oldError.message;}
      }else loginMessage.textContent=e.message;
    }finally{loginButton.disabled=false;}
  },true);
  document.addEventListener("click",event=>{const card=event.target.closest("#organization-view .org-module");if(!card)return;orgView.querySelectorAll(".org-module").forEach(item=>item.classList.toggle("selected",item===card));showModule(card).catch(error=>{const detail=$("module-detail");if(detail){detail.replaceChildren();const message=document.createElement("p");message.textContent=error.message||"بازکردن این بخش با مشکل روبه‌رو شد.";detail.append(message);addModuleBackButton();}});});
  const logout=$("org-logout");
  if(logout)logout.addEventListener("click",async event=>{
    event.preventDefault();event.stopImmediatePropagation();
    try{if(currentUser)await api("/api/org/logout",{method:"POST",body:"{}"});else await fetch("/api/management/logout",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:"{}"});}catch(_){}
    currentUser=null;if(orgChatToolbar)orgChatToolbar.hidden=true;if(chatCard){const privateMessages=$("messages");if(privateMessages){privateMessages.replaceChildren();const welcome=document.createElement("div");welcome.className="message assistant";welcome.textContent="سلام! من دستیار هوشمند شفاخانه حبیب‌یار هستم. 🌿 درباره خدمات، داکتران و نوبت‌گیری بپرسید.";privateMessages.append(welcome);}if(chatCardHomeParent)chatCardHomeParent.insertBefore(chatCard,chatCardHomeNext&&chatCardHomeNext.parentNode===chatCardHomeParent?chatCardHomeNext:null);showChatCard();}orgView.hidden=true;$("public-view").hidden=false;
  },true);
  refresh().then(ok=>{if(!ok)fetch("/api/management/session",{credentials:"same-origin",cache:"no-store"}).then(r=>r.json()).then(s=>{if(s.authenticated){orgView.hidden=false;$("public-view").hidden=true;}}).catch(()=>{});});
})();