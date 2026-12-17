// מסך ניהול: מפקדים (הכיתות שלהם) ומנהל-על (כל הכיתות, מפקדים ושאלות).
// ההרשאות נאכפות בשרת. כאן רק מציגים מה שמותר.
window.KBAdmin = (view, { esc, $, toast, S }) => {
  const DAY = 864e5;
  const fmtD = t => new Date(t).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "2-digit" });
  const fmtDT = t => new Date(t).toLocaleString("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const dayKey = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const ANS = ["card", "quiz", "game"];
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const MSG = { bad_code_format: "הקוד חייב להיות באותיות אנגלית גדולות וספרות בלבד, 4 עד 12 תווים.", code_taken: "הקוד כבר תפוס בכיתה אחרת.", forbidden: "אין הרשאה לפעולה הזאת.", bad_name: "השם קצר מדי.", bad_user: "המשתמש לא נמצא.", bad_class: "הכיתה לא נמצאה.",
    bad_question: "חסר טקסט שאלה, תשובה נכונה או לפחות תשובה שגויה אחת.", not_signed_in: "ההתחברות פגה. יש להיכנס מחדש.", network: "הפעולה נכשלה. כדאי לבדוק את החיבור ולנסות שוב." };
  const SKEY = "kb.mgclass";
  const isSuper = S.user() && S.user().role === "super";
  let classes = [], tab = "classes", selClass = null;
  try { selClass = sessionStorage.getItem(SKEY); } catch (e) {}
  const run = async (fn, args, ok) => { try { const r = await S.rpc(fn, args); if (ok) toast(ok); return { r }; } catch (e) { toast(MSG[e.code] || MSG.network); return null; } };

  shell();
  function shell() {
    view.innerHTML = `
      <div class="adminhead"><h1>ניהול</h1><a class="chip" href="#home" style="text-decoration:none;display:inline-flex;align-items:center">חזרה לאפליקציה</a></div>
      <div class="adm-tabs" role="tablist">
        <button class="adm-tab" role="tab" data-g="classes">כיתות</button>
        ${isSuper ? `<button class="adm-tab" role="tab" data-g="people">מפקדים</button><button class="adm-tab" role="tab" data-g="questions">שאלות</button>` : ""}
      </div>
      <div id="mg"><p class="loading">טוען…</p></div>`;
    view.querySelectorAll("[data-g]").forEach(b => b.onclick = () => { tab = b.dataset.g; go(); });
    go();
  }
  async function go() {
    view.querySelectorAll("[data-g]").forEach(b => b.setAttribute("aria-selected", b.dataset.g === tab));
    const mg = $("#mg"); mg.innerHTML = `<p class="loading">טוען…</p>`;
    const r = await run("cmd_classes");
    if (!r) { mg.innerHTML = `<div class="soon"><b>אין חיבור לשרת</b>כדאי לבדוק את החיבור ולנסות שוב.<br><br><button class="btn" id="rt">לנסות שוב</button></div>`; $("#rt").onclick = go; return; }
    classes = r.r || [];
    ({ classes: classesTab, people: peopleTab, questions: questionsTab })[tab](mg);
  }

  /* ---------- כיתות ---------- */
  function classesTab(mg) {
    if (!classes.find(c => c.id === selClass)) selClass = classes.length ? classes[0].id : null;
    const cl = classes.find(c => c.id === selClass);
    mg.innerHTML = `
      <div class="chips" id="cc">${classes.map(c => `<button class="chip ${c.id === selClass ? "on" : ""}" data-c="${esc(c.id)}">${esc(c.name)} <small>(${c.members})</small></button>`).join("")}
        <button class="chip" id="newc">+ כיתה חדשה</button></div>
      <form id="ncf" class="inrow" hidden><input id="ncn" class="field" placeholder="שם הכיתה, למשל פלוגה ג׳" maxlength="60"><button class="btn">יצירה</button></form>
      ${cl ? classPanel(cl) : `<div class="soon"><b>עוד אין כיתות</b>אפשר ליצור כיתה חדשה, ואז לשלוח לחניכים את הקוד שלה.</div>`}
      <div id="stats"></div>`;
    mg.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { selClass = b.dataset.c; try { sessionStorage.setItem(SKEY, selClass); } catch (e) {} classesTab(mg); });
    $("#newc").onclick = () => { $("#ncf").hidden = false; $("#ncn").focus(); };
    $("#ncf").onsubmit = async e => {
      e.preventDefault(); const n = $("#ncn").value.trim(); if (n.length < 2) return toast(MSG.bad_name);
      const r = await run("cmd_create_class", { p_name: n }, "הכיתה נוצרה"); if (r) { selClass = r.r.id; go(); }
    };
    if (!cl) return;
    $("#cname").onclick = () => {
      const row = $("#nrow"), old = cl.name;
      row.innerHTML = `<small>כיתה</small>
        <form class="codeedit" id="nform" novalidate><input id="nin" class="field namein" maxlength="60" autocomplete="off" aria-label="שם הכיתה" value="${esc(old)}">
        <button class="chip on" id="nsave" type="submit">שמירה</button><button class="chip" id="ncancel" type="button">ביטול</button></form>`;
      const inp = $("#nin"), save = $("#nsave");
      const check = () => { save.disabled = inp.value.trim().length < 2 || inp.value.trim() === old; };
      inp.oninput = check; inp.focus(); inp.select(); check();
      $("#ncancel").onclick = () => go();
      $("#nform").onsubmit = async e => { e.preventDefault(); if (save.disabled) return; save.disabled = true; if (await run("cmd_rename_class", { p_class: cl.id, p_name: inp.value.trim() }, "השם עודכן")) go(); else check(); };
    };
    $("#ccopy").onclick = async () => { try { await navigator.clipboard.writeText(cl.join_code); toast("הקוד הועתק"); } catch (e) { toast("הקוד: " + cl.join_code); } };
    $("#cnew").onclick = async () => {
      const b = $("#cnew"); if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "ללחוץ שוב: הקוד הישן יפסיק לעבוד"; setTimeout(() => { b.dataset.sure = ""; b.textContent = "קוד חדש"; }, 5000); return; }
      if (await run("cmd_new_code", { p_class: cl.id }, "נוצר קוד חדש")) go();
    };
    if ($("#cedit")) $("#cedit").onclick = () => {
      const row = $("#crow"), old = cl.join_code;
      row.innerHTML = `<small>קוד הצטרפות לחניכים</small>
        <form class="codeedit" id="cform" novalidate><input id="cin" class="field" dir="ltr" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="latin" aria-label="קוד כיתה" value="${esc(old)}">
        <button class="chip on" id="csave" type="submit">שמירה</button><button class="chip" id="ccancel" type="button">ביטול</button></form>
        <p class="codehint" id="chint">אותיות אנגלית גדולות וספרות, 4 עד 12 תווים. הקוד הישן יפסיק לעבוד.</p>`;
      const inp = $("#cin"), save = $("#csave"), hint = $("#chint");
      const check = () => { const ok = /^[A-Z0-9]{4,12}$/.test(inp.value) && inp.value !== old; save.disabled = !ok; hint.classList.toggle("bad", !!inp.value && !/^[A-Z0-9]{4,12}$/.test(inp.value)); };
      inp.oninput = () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); check(); };
      inp.focus(); inp.select(); check();
      $("#ccancel").onclick = () => go();
      $("#cform").onsubmit = async e => { e.preventDefault(); if (save.disabled) return; save.disabled = true; if (await run("cmd_set_code", { p_class: cl.id, p_code: inp.value }, "הקוד עודכן")) go(); else check(); };
    };
    loadStats(cl);
  }
  function classPanel(cl) {
    return `<div class="mgpanel">
      <div id="nrow"><small>כיתה</small><button class="mgcode editable mgname" id="cname" title="לחיצה לשינוי שם" aria-label="שינוי שם הכיתה">${esc(cl.name)}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button></div>
      <div id="crow"><small>קוד הצטרפות לחניכים</small>${isSuper ? `<button class="mgcode editable" id="cedit" dir="ltr" title="לחיצה לעריכת הקוד" aria-label="עריכת קוד הכיתה">${esc(cl.join_code)}<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>` : `<b class="mgcode" dir="ltr">${esc(cl.join_code)}</b>`}<button class="chip" id="ccopy">העתקה</button><button class="chip" id="cnew">קוד חדש</button></div>
      <div><small>מפקדים</small><b>${cl.commanders.length ? cl.commanders.map(m => esc(m.name)).join(", ") : "אין"}</b></div>
    </div>`;
  }
  async function loadStats(cl) {
    const box = $("#stats"); box.innerHTML = `<p class="loading">טוען נתונים…</p>`;
    const r = await run("cmd_class_data", { p_class: cl.id });
    if (!r) { box.innerHTML = `<p class="sub">הטעינה נכשלה.</p>`; return; }
    if (selClass !== cl.id) return;
    if (!(r.r.users || []).length) { box.innerHTML = `<div class="soon"><b>עוד אין חניכים בכיתה</b>שולחים להם את הקישור לאפליקציה ואת קוד הכיתה <b dir="ltr" style="display:inline">${esc(cl.join_code)}</b>.</div>`; return; }
    render(r.r, cl, box, go);
  }

  /* ---------- מפקדים (מנהל-על) ---------- */
  async function peopleTab(mg) {
    mg.innerHTML = `<p class="sub">כאן ממנים מפקדים. מי שנרשם עם קוד כיתה הוא חניך, ואפשר למנות אותו למפקד של אותה כיתה, או להוסיף אותו גם לכיתות נוספות.</p>
      <input id="ps" class="field adm-search" type="search" placeholder="חיפוש לפי שם או אימייל" aria-label="חיפוש אדם">
      <div id="pl"></div>`;
    let t; const load = async () => {
      const r = await run("adm_people", { p_q: $("#ps").value }); if (!r) return;
      const rows = r.r || [], cmdOf = id => classes.filter(c => c.commanders.some(m => m.id === id));
      $("#pl").innerHTML = rows.length ? rows.map(p => `<div class="mgperson" data-id="${esc(p.id)}">
        <div><b>${esc(p.name)}</b> <small>${ROLE[p.role]}</small><br><small dir="ltr">${esc(p.email)}</small>${p.class_name ? `<br><small>כיתה: ${esc(p.class_name)}</small>` : ""}
        ${p.role !== "trainee" ? `<div class="chips">${cmdOf(p.id).map(c => `<button class="chip on" data-rm="${esc(c.id)}" title="הסרה">${esc(c.name)} ✕</button>`).join("")}</div>` : ""}</div>
        <div class="mgact">
          ${p.role === "trainee" ? `<button class="chip" data-role="commander">מינוי למפקד</button>` : ""}
          ${p.role === "commander" ? `<select class="field" data-add aria-label="הוספה לכיתה"><option value="">הוספה לכיתה…</option>${classes.filter(c => !cmdOf(p.id).includes(c)).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select><button class="chip" data-role="trainee">החזרה לחניך</button>` : ""}
        </div></div>`).join("") : `<p class="sub">לא נמצאו אנשים.</p>`;
      $("#pl").querySelectorAll(".mgperson").forEach(el => {
        const id = el.dataset.id, again = async (fn, args, ok) => { if (await run(fn, args, ok)) { classes = (await run("cmd_classes") || { r: classes }).r; load(); } };
        el.querySelectorAll("[data-role]").forEach(b => b.onclick = () => again("adm_set_role", { p_user: id, p_role: b.dataset.role }, b.dataset.role === "commander" ? "מונה למפקד" : "הוחזר לחניך"));
        el.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => again("adm_remove_commander", { p_user: id, p_class: b.dataset.rm }, "הוסר"));
        el.querySelectorAll("[data-add]").forEach(sel => sel.onchange = () => sel.value && again("adm_add_commander", { p_user: id, p_class: sel.value }, "נוסף"));
      });
    };
    $("#ps").oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
    load();
  }

  /* ---------- שאלות (מנהל-על) ---------- */
  async function questionsTab(mg) {
    const r = await run("adm_questions"); if (!r) { mg.innerHTML = `<p class="sub">הטעינה נכשלה.</p>`; return; }
    const qs = r.r || []; let filt = "all", search = "";
    mg.innerHTML = `<div class="inrow" style="margin-bottom:10px"><button class="btn" id="qnew" style="flex:1">שאלה חדשה</button></div>
      <p class="sub">שאלה חדשה נשמרת כטיוטה, והחניכים רואים אותה רק אחרי פרסום.</p>
      <div class="chips" id="qf">${[["all", "הכול"], ["draft", "טיוטות"], ["pub", "מפורסמות"]].map(f => `<button class="chip ${f[0] === "all" ? "on" : ""}" data-f="${f[0]}">${f[1]}</button>`).join("")}</div>
      <input id="qs" class="field adm-search" type="search" placeholder="חיפוש בטקסט השאלה" aria-label="חיפוש שאלה">
      <div id="ql"></div>`;
    const list = () => {
      const rs = qs.filter(q => (filt === "all" || (filt === "draft") === !q.published) && (!search || (q.q + q.a).includes(search)));
      $("#ql").innerHTML = rs.length ? rs.map(q => `<div class="mgq" data-id="${esc(q.id)}">
        <div><span class="badge ${q.published ? "pub" : "draft"}">${q.published ? "מפורסמת" : "טיוטה"}</span> <small>${esc(q.topic || "")}</small>
          <p>${esc(q.q)}</p><small>תשובה: ${esc(q.a)}</small></div>
        <div class="mgact"><button class="chip" data-a="edit">עריכה</button><button class="chip" data-a="pub">${q.published ? "ביטול פרסום" : "פרסום"}</button><button class="chip" data-a="del">מחיקה</button></div></div>`).join("") : `<p class="sub">אין שאלות להצגה.</p>`;
      $("#ql").querySelectorAll(".mgq").forEach(el => {
        const q = qs.find(x => x.id === el.dataset.id);
        el.querySelector('[data-a="edit"]').onclick = () => edit(q);
        el.querySelector('[data-a="pub"]').onclick = async () => { if (await run("adm_set_published", { p_id: q.id, p_pub: !q.published }, q.published ? "הפרסום בוטל" : "פורסמה")) questionsTab(mg); };
        const d = el.querySelector('[data-a="del"]');
        d.onclick = async () => {
          if (d.dataset.sure !== "1") { d.dataset.sure = "1"; d.textContent = "לאישור"; setTimeout(() => { d.dataset.sure = ""; d.textContent = "מחיקה"; }, 4000); return; }
          if (await run("adm_delete_question", { p_id: q.id }, "השאלה נמחקה")) questionsTab(mg);
        };
      });
    };
    $("#qf").querySelectorAll("[data-f]").forEach(b => b.onclick = () => { filt = b.dataset.f; $("#qf").querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === b)); list(); });
    $("#qs").oninput = e => { search = e.target.value.trim(); list(); };
    $("#qnew").onclick = () => edit(null);
    list();
    function edit(q) {
      const topics = [...new Set(qs.map(x => x.topic).filter(Boolean))];
      mg.innerHTML = `<button class="chip adm-back" id="qback">חזרה לרשימה</button>
        <h2 class="adm-title">${q ? "עריכת שאלה" : "שאלה חדשה"}</h2>
        <form id="qf2" novalidate>
          <label for="f-topic">נושא</label><input id="f-topic" class="field" list="tl" value="${esc(q ? q.topic : topics[0] || "")}"><datalist id="tl">${topics.map(t => `<option value="${esc(t)}">`).join("")}</datalist>
          <label for="f-sub">תת־נושא <span class="opt">(רשות)</span></label><input id="f-sub" class="field" value="${esc(q ? q.subtopic : "")}">
          <label for="f-q">השאלה</label><textarea id="f-q" class="field" rows="3">${esc(q ? q.q : "")}</textarea>
          <label for="f-a">התשובה הנכונה</label><textarea id="f-a" class="field" rows="2">${esc(q ? q.a : "")}</textarea>
          <label for="f-w">תשובות שגויות <span class="opt">(אחת בכל שורה, לפחות אחת)</span></label><textarea id="f-w" class="field" rows="4">${esc(q ? (q.wrong || []).join("\n") : "")}</textarea>
          <label for="f-e">הסבר <span class="opt">(רשות, מוצג אחרי התשובה)</span></label><textarea id="f-e" class="field" rows="2">${esc(q ? q.exp : "")}</textarea>
          <label for="f-h">רמז <span class="opt">(רשות)</span></label><input id="f-h" class="field" value="${esc(q ? q.hint : "")}">
          <p class="err" id="qe" hidden></p>
          <button class="btn" id="qsv" style="margin-top:14px">${q ? "שמירה" : "שמירה כטיוטה"}</button>
        </form>`;
      $("#qback").onclick = () => questionsTab(mg);
      $("#qf2").onsubmit = async e => {
        e.preventDefault(); const row = { id: q ? q.id : null, topic: $("#f-topic").value, subtopic: $("#f-sub").value, q: $("#f-q").value, a: $("#f-a").value,
          wrong: $("#f-w").value.split("\n").map(x => x.trim()).filter(Boolean), exp: $("#f-e").value, hint: $("#f-h").value, level: q ? q.level : null };
        if (row.q.trim().length < 2 || !row.a.trim() || !row.wrong.length) { $("#qe").textContent = MSG.bad_question; $("#qe").hidden = false; return; }
        $("#qsv").disabled = true;
        if (await run("adm_save_question", { p_row: row }, q ? "נשמר" : "נשמרה כטיוטה. אפשר לפרסם מהרשימה")) questionsTab(mg); else $("#qsv").disabled = false;
      };
    }
  }
  const ROLE = { trainee: "חניך", commander: "מפקד", super: "מנהל-על" };

  function crunch(d) {
    const users = d.users || [], qs = d.questions || [];
    const ev = (d.events || []).map(e => Object.assign({}, e, { t: Date.parse(e.created_at) }));
    const qById = Object.fromEntries(qs.map(q => [q.id, q]));
    const now = Date.now();
    const per = Object.fromEntries(users.map(u => [u.id, { u, ans: 0, ok: 0, ms: 0, quizzes: [], qlog: [], byQ: {}, byDay: {}, days: new Set(), box: {} }]));
    const qs2 = Object.fromEntries(qs.map(q => [q.id, { q, n: 0, ok: 0 }]));
    for (const e of ev) {
      const p = per[e.user_id]; if (!p) continue;
      p.days.add(dayKey(e.t));
      if (ANS.includes(e.kind)) {
        p.ans++; if (e.ok) p.ok++;
        const ms = Math.min(e.ms || 0, 5 * 60e3);
        p.ms += ms; if (e.ms) { p.msN = (p.msN || 0) + 1; p.msSum = (p.msSum || 0) + ms; }
        p.byDay[dayKey(e.t)] = (p.byDay[dayKey(e.t)] || 0) + 1;
        if (e.question_id) { const b = p.byQ[e.question_id] || (p.byQ[e.question_id] = { n: 0, ok: 0 }); b.n++; if (e.ok) b.ok++; }
        if (e.question_id && qs2[e.question_id]) { qs2[e.question_id].n++; if (e.ok) qs2[e.question_id].ok++; }
      }
      if (e.kind === "card" && e.question_id) p.box[e.question_id] = e.ok ? Math.min(3, (p.box[e.question_id] || 0) + 1) : 0;
      if (e.kind === "quiz_done" && e.score != null) p.quizzes.push({ t: e.t, score: +e.score });
    }
    const rows = Object.values(per).map(p => ({
      name: p.u.name, email: p.u.email || "", joined: Date.parse(p.u.created_at), last: Date.parse(p.u.last_seen),
      ans: p.ans, acc: pct(p.ok, p.ans), mins: Math.round(p.ms / 60e3), days: p.days.size,
      mastery: qs.length ? Math.round(Object.values(p.box).reduce((a, b) => a + b, 0) / (qs.length * 3) * 100) : 0,
      id: p.u.id, byQ: p.byQ, byDay: p.byDay, quizzes: p.quizzes,
      avgMs: p.msN ? p.msSum / p.msN : null,
      quizN: p.quizzes.length, quizAvg: p.quizzes.length ? Math.round(p.quizzes.reduce((a, b) => a + b.score, 0) / p.quizzes.length) : null,
      quizLast: p.quizzes.length ? p.quizzes[p.quizzes.length - 1].score : null
    })).sort((a, b) => b.last - a.last);
    const qstats = Object.values(qs2).map(x => ({ q: x.q, n: x.n, acc: x.n ? pct(x.ok, x.n) : null }));
    const hard = Object.values(qs2).filter(x => x.n >= 3).map(x => ({ q: x.q, n: x.n, acc: pct(x.ok, x.n) })).sort((a, b) => a.acc - b.acc || b.n - a.n);
    const days = [...Array(30)].map((_, i) => { const t = now - (29 - i) * DAY; return { t, k: dayKey(t), n: 0, users: new Set() }; });
    const dk = Object.fromEntries(days.map(x => [x.k, x]));
    for (const e of ev) { const x = dk[dayKey(e.t)]; if (x && ANS.includes(e.kind)) { x.n++; x.users.add(e.user_id); } }
    const answers = ev.filter(e => ANS.includes(e.kind));
    return {
      users, qs, ev, qById, rows, hard, qstats, days,
      active7: new Set(ev.filter(e => e.t > now - 7 * DAY).map(e => e.user_id)).size,
      total: answers.length, acc: pct(answers.filter(e => e.ok).length, answers.length),
      mins: Math.round(answers.reduce((a, e) => a + Math.min(e.ms || 0, 5 * 60e3), 0) / 60e3)
    };
  }

  function render(d, cl, box, reload) {
    const c = crunch(d), mx = Math.max(1, ...c.days.map(x => x.n));
    c.cls = cl; c.box = box; c.reload = reload;
    box.innerHTML = `
      <div class="stats s4">
        <div class="stat"><b>${c.users.length}</b><span>חניכים</span></div>
        <div class="stat"><b>${c.active7}</b><span>פעילים השבוע</span></div>
        <div class="stat"><b>${c.total}</b><span>תשובות</span></div>
        <div class="stat"><b>${c.acc}%</b><span>הצלחה</span></div>
      </div>
      <button class="btn" id="xls">ייצוא לאקסל</button>
      <h2>פעילות ב־30 הימים האחרונים</h2>
      <div class="days d30">${c.days.map(x => `<div class="day" title="${fmtD(x.t)}: ${x.n} תשובות, ${x.users.size} משתמשים"><i style="height:${x.n ? Math.max(4, x.n / mx * 100) : 0}%"></i><span>${new Date(x.t).getDate() % 5 === 0 ? new Date(x.t).getDate() : ""}</span></div>`).join("")}</div>
      <p class="sub" style="font-size:13px">סך הכול כ־${c.mins} דקות לימוד.</p>
      <div class="adm-tabs" role="tablist"><button class="adm-tab" role="tab" data-t="users">משתתפים</button><button class="adm-tab" role="tab" data-t="qs">שאלות</button></div>
      <div id="adm-main"></div>
      <h2>השאלות הקשות ביותר</h2>
      ${c.hard.length ? c.hard.slice(0, 10).map(h => `<div class="hard"><p>${esc(h.q.q)}</p><span class="bar"><i style="width:${h.acc}%"></i></span><small>${h.acc}% הצלחה מתוך ${h.n} ניסיונות</small></div>`).join("") : `<p class="sub">יופיעו כאן אחרי שלכל שאלה יהיו לפחות 3 תשובות.</p>`}
`;
    adm(c);
    box.querySelector("#xls").onclick = () => exportXlsx(c);
  }

  // ---------- סטטיסטיקה לפי משתתף ושאלה ----------
  const fmtSec = ms => ms == null ? "–" : (ms / 1000).toFixed(1).replace(/\.0$/, "") + " שנ׳";
  const dash = v => v == null ? "–" : v;
  function adm(c) {
    const box = c.box;
    const st = { tab: "users", q: "", key: "last", dir: -1, sel: null };
    const main = box.querySelector("#adm-main");
    const COLS = [
      ["name", "שם", "", r => r.name], ["ans", "תשובות", "", r => r.ans], ["acc", "הצלחה", "", r => r.ans ? r.acc : null],
      ["quizN", "מבחנים", "", r => r.quizN], ["quizAvg", "ציון ממוצע", "", r => r.quizAvg], ["quizLast", "ציון אחרון", "", r => r.quizLast],
      ["avgMs", "זמן ממוצע", "adm-wide", r => r.avgMs], ["last", "כניסה אחרונה", "", r => r.last]
    ];
    const tabs = () => box.querySelectorAll(".adm-tab").forEach(b => b.setAttribute("aria-selected", b.dataset.t === st.tab));
    box.querySelectorAll(".adm-tab").forEach(b => b.onclick = () => { st.tab = b.dataset.t; st.sel = null; draw(); });
    function draw() {
      tabs();
      if (st.tab === "qs") return drawQs();
      st.sel ? drawUser(c.rows.find(r => r.id === st.sel)) : drawUsers();
    }
    function sorted() {
      const col = COLS.find(x => x[0] === st.key), q = st.q.trim().toLowerCase();
      return c.rows.filter(r => !q || r.name.toLowerCase().includes(q)).sort((a, b) => {
        const x = col[3](a), y = col[3](b);
        if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
        return (typeof x === "string" ? x.localeCompare(y, "he") : x - y) * st.dir;
      });
    }
    function bodyRows() {
      const rs = sorted();
      if (!c.rows.length) return `<tr><td colspan="8" class="adm-empty">עוד אין משתתפים.</td></tr>`;
      if (!rs.length) return `<tr><td colspan="8" class="adm-empty">לא נמצא משתתף בשם הזה.</td></tr>`;
      return rs.map(r => `<tr><td><button class="adm-name" data-id="${esc(r.id)}">${esc(r.name)}</button></td><td>${r.ans}</td><td>${r.ans ? r.acc + "%" : "–"}</td><td>${r.quizN}</td><td>${dash(r.quizAvg)}</td><td>${dash(r.quizLast)}</td><td class="adm-wide">${fmtSec(r.avgMs)}</td><td>${isNaN(r.last) ? "–" : fmtDT(r.last)}</td></tr>`).join("");
    }
    function bindRows() { main.querySelectorAll(".adm-name").forEach(b => b.onclick = () => { st.sel = b.dataset.id; draw(); scrollTo(0, 0); }); }
    function drawUsers() {
      main.innerHTML = `
        <input id="adm-s" class="field adm-search" type="search" placeholder="חיפוש לפי שם" aria-label="חיפוש משתתף לפי שם" value="${esc(st.q)}">
        <div class="adm-scroll"><table class="adm-tbl"><thead><tr>${COLS.map(x => `<th class="${x[2]}" aria-sort="${st.key === x[0] ? (st.dir > 0 ? "ascending" : "descending") : "none"}"><button class="adm-th" data-k="${x[0]}">${x[1]}<i>${st.key === x[0] ? (st.dir > 0 ? "▲" : "▼") : ""}</i></button></th>`).join("")}</tr></thead><tbody id="adm-tb">${bodyRows()}</tbody></table></div>
        <p class="sub adm-note">לחיצה על שם פותחת את הפירוט של המשתתף.</p>`;
      $("#adm-s").oninput = e => { st.q = e.target.value; $("#adm-tb").innerHTML = bodyRows(); bindRows(); };
      main.querySelectorAll(".adm-th").forEach(b => b.onclick = () => {
        const k = b.dataset.k; if (st.key === k) st.dir = -st.dir; else { st.key = k; st.dir = k === "name" ? 1 : -1; } drawUsers();
      });
      bindRows();
    }
    function drawQs() {
      const rs = c.qstats.slice().sort((a, b) => (a.acc == null) - (b.acc == null) || a.acc - b.acc || b.n - a.n);
      main.innerHTML = rs.length ? `<p class="sub">אחוז ההצלחה של כל המשתתפים יחד, מהשאלה הקשה לקלה. שאלות שעוד לא נענו בסוף.</p>
        <div class="adm-list">${rs.map(x => `<div class="adm-q"><p>${esc(x.q.q)}</p>${x.acc == null ? `<small>עוד לא נענתה</small>` : `<span class="adm-bar"><i style="width:${x.acc}%"></i></span><small>${x.acc}% הצלחה, ${x.n} תשובות</small>`}</div>`).join("")}</div>`
        : `<p class="sub">אין עדיין שאלות להצגה.</p>`;
    }
    function drawUser(r) {
      if (!r) { st.sel = null; return drawUsers(); }
      const qrows = Object.entries(r.byQ).filter(([id]) => c.qById[id]).map(([id, b]) => ({ q: c.qById[id], n: b.n, acc: pct(b.ok, b.n) }))
        .sort((a, b) => a.acc - b.acc || b.n - a.n);
      const topics = [...new Set(qrows.map(x => x.q.topic).filter(Boolean))];
      const item = x => `<div class="adm-q"><p>${esc(x.q.q)}</p><span class="adm-bar ${x.acc >= 70 ? "ok" : ""}"><i style="width:${x.acc}%"></i></span><small>${x.acc}% הצלחה, ${x.n} תשובות</small></div>`;
      let qhtml;
      if (!qrows.length) qhtml = `<p class="sub">המשתתף עוד לא ענה על שאלות.</p>`;
      else if (topics.length > 1) qhtml = topics.map(t => { const g = qrows.filter(x => x.q.topic === t); const n = g.reduce((a, x) => a + x.n, 0), ok = g.reduce((a, x) => a + x.acc * x.n / 100, 0);
        return `<h3 class="adm-h3">${esc(t)} <small>${pct(ok, n)}% הצלחה</small></h3>${g.map(item).join("")}`; }).join("");
      else qhtml = qrows.map(item).join("");
      const dkeys = Object.keys(r.byDay).map(Number).sort((a, b) => b - a), dmx = Math.max(1, ...dkeys.map(k => r.byDay[k]));
      const dl = k => { const s = String(k); return fmtD(new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8))); };
      main.innerHTML = `
        <button class="chip adm-back" id="adm-back">חזרה לרשימה</button>
        <h2 class="adm-title">${esc(r.name)}</h2>
        <p class="sub" dir="ltr" style="text-align:end">${esc(r.email || "")}</p>
        <div class="adm-kpis">
          <div class="stat"><b>${r.ans}</b><span>תשובות</span></div>
          <div class="stat"><b>${r.ans ? r.acc + "%" : "–"}</b><span>הצלחה</span></div>
          <div class="stat"><b>${r.quizN}</b><span>מבחנים</span></div>
          <div class="stat"><b>${dash(r.quizAvg)}</b><span>ציון ממוצע</span></div>
          <div class="stat"><b>${dash(r.quizLast)}</b><span>ציון אחרון</span></div>
          <div class="stat"><b>${fmtSec(r.avgMs)}</b><span>זמן ממוצע</span></div>
        </div>
        <h2>ציוני מבחנים לאורך זמן</h2>
        ${r.quizzes.length ? chart(r.quizzes) : `<p class="sub">המשתתף עוד לא סיים מבחן.</p>`}
        <h2>חוזקות וחולשות</h2>
        ${qrows.length ? `<p class="sub">מהחלשה לחזקה. כל שאלה עם מספר התשובות ושיעור ההצלחה.</p>` : ""}${qhtml}
        <h2>פעילות לפי יום</h2>
        ${dkeys.length ? `<div class="adm-days">${dkeys.slice(0, 30).map(k => `<div class="adm-day"><span>${dl(k)}</span><span class="adm-bar"><i style="width:${r.byDay[k] / dmx * 100}%"></i></span><b>${r.byDay[k]}</b></div>`).join("")}</div>` : `<p class="sub">אין עדיין פעילות.</p>`}`;
      $("#adm-back").onclick = () => { st.sel = null; draw(); };
      const rm = document.createElement("button");
      rm.className = "btn ghost"; rm.style.marginTop = "28px"; rm.textContent = "הסרה מהכיתה";
      rm.onclick = async () => {
        if (rm.dataset.sure !== "1") { rm.dataset.sure = "1"; rm.textContent = "ללחוץ שוב לאישור: להסיר את " + r.name + " מהכיתה"; setTimeout(() => { rm.dataset.sure = ""; rm.textContent = "הסרה מהכיתה"; }, 5000); return; }
        rm.disabled = true;
        try { await S.rpc("cmd_remove_member", { p_user: r.id }); toast("החניך הוסר מהכיתה"); c.reload(); }
        catch (e) { toast(MSG[e.code] || MSG.network); rm.disabled = false; }
      };
      main.appendChild(rm);
    }
    function chart(qz) {
      const W = 320, H = 150, L = 30, R = 10, T = 12, B = 24, n = qz.length;
      const x = i => n === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (n - 1), y = v => T + (100 - Math.max(0, Math.min(100, v))) * (H - T - B) / 100;
      const pts = qz.map((p, i) => `${x(i).toFixed(1)},${y(p.score).toFixed(1)}`);
      const lbl = i => `<text class="adm-ax" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="${n === 1 ? "middle" : i ? "end" : "start"}">${esc(fmtD(qz[i].t))}</text>`;
      return `<svg class="adm-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="גרף ציוני מבחנים לאורך זמן">
        ${[0, 50, 100].map(v => `<line class="adm-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="adm-ax" x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
        ${n > 1 ? `<polyline class="adm-line" points="${pts.join(" ")}"/>` : ""}
        ${qz.map((p, i) => `<circle class="adm-dot" cx="${x(i).toFixed(1)}" cy="${y(p.score).toFixed(1)}" r="4"><title>${esc(fmtD(p.t))}: ${p.score}</title></circle>`).join("")}
        ${lbl(0)}${n > 1 ? lbl(n - 1) : ""}</svg>`;
    }
    draw();
  }

  function lib() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
      s.onload = ok; s.onerror = no; document.head.appendChild(s);
    });
  }
  async function exportXlsx(c) {
    const b = c.box.querySelector("#xls"); b.disabled = true; b.textContent = "מכין קובץ…";
    try {
      await lib();
      const names = Object.fromEntries(c.users.map(u => [u.id, u.name]));
      const KIND = { card: "כרטיסייה", quiz: "מבחן", game: "משחק", quiz_done: "סיום מבחן", game_done: "סיום משחק", session: "סיום סבב" };
      const sheets = {
        "חניכים": c.rows.map(r => ({ "שם": r.name, "אימייל": r.email, "הצטרפות": new Date(r.joined), "נראה לאחרונה": new Date(r.last),
          "ימי פעילות": r.days, "תשובות": r.ans, "אחוז הצלחה": r.acc, "שליטה בחומר %": r.mastery, "דקות לימוד": r.mins,
          "מבחנים": r.quizN, "ממוצע מבחנים": r.quizAvg })),
        "משתתפים": c.rows.map(r => ({ "שם": r.name, "מספר תשובות": r.ans, "אחוז הצלחה": r.ans ? r.acc : "", "מבחנים שהושלמו": r.quizN,
          "ציון ממוצע": r.quizAvg == null ? "" : r.quizAvg, "ציון אחרון": r.quizLast == null ? "" : r.quizLast,
          "זמן ממוצע לתשובה (שניות)": r.avgMs == null ? "" : Math.round(r.avgMs / 100) / 10, "כניסה אחרונה": isNaN(r.last) ? "" : new Date(r.last) })),
        "תשובות לפי משתתף ושאלה": c.ev.filter(e => ANS.includes(e.kind)).map(e => ({ "שם": names[e.user_id] || "",
          "שאלה": e.question_id ? (c.qById[e.question_id] || {}).q || e.question_id : "", "נכון/לא": e.ok == null ? "" : e.ok ? "נכון" : "לא נכון",
          "זמן (שניות)": e.ms ? Math.round(e.ms / 100) / 10 : "", "תאריך": new Date(e.t) })),
        "שאלות": c.qs.map(q => { const h = c.hard.find(x => x.q.id === q.id);
          const all = c.ev.filter(e => e.question_id === q.id && ANS.includes(e.kind));
          return { "מספר": q.num, "נושא": q.topic, "שאלה": q.q, "תשובה": q.a, "ניסיונות": all.length,
            "אחוז הצלחה": all.length ? pct(all.filter(e => e.ok).length, all.length) : null }; }),
        "פעילות יומית": c.days.map(x => ({ "תאריך": new Date(x.t), "תשובות": x.n, "משתמשים פעילים": x.users.size })),
        "כל האירועים": c.ev.map(e => ({ "זמן": new Date(e.t), "שם": names[e.user_id] || "", "סוג": KIND[e.kind] || e.kind,
          "שאלה": e.question_id ? (c.qById[e.question_id] || {}).q || e.question_id : "",
          "נכון": e.ok == null ? "" : e.ok ? "כן" : "לא", "זמן תגובה (שניות)": e.ms ? Math.round(e.ms / 100) / 10 : "",
          "ציון": e.score == null ? "" : +e.score }))
      };
      const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
      for (const [n, rows] of Object.entries(sheets)) {
        const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{}], { cellDates: true });
        ws["!cols"] = Object.keys(rows[0] || {}).map(k => ({ wch: k === "שאלה" || k === "תשובה" ? 50 : 16 }));
        XLSX.utils.book_append_sheet(wb, ws, n);
      }
      const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      XLSX.writeFile(wb, `kal-babahad-${(c.cls && c.cls.name || "class").replace(/[^\w\u0590-\u05ff]+/g, "-")}-${stamp}.xlsx`);
    } catch (e) { toast("הייצוא נכשל, אולי אין חיבור"); }
    b.disabled = false; b.textContent = "ייצוא לאקסל";
  }
};
