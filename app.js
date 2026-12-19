{
const S = window.Store;
let Q = [], topics = [];
const $ = s => document.querySelector(s);
const view = $("#view");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let toastT;
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800); };

// ניסוח לכרטיסייה (שאלה ותשובה). אם לא הוגדר ניסוח נפרד, משתמשים בשאלה ובתשובה של המבחן
const quizQs = () => Q.filter(q => !q.card_only); // כרטיסייה בלבד (בלי תשובות שגויות) לא מופיעה במבחנים ובמרוץ
const cardQs = () => Q.filter(q => q.in_cards !== false && !LAST.test(ca(q))); // שאלות שמתאימות לכרטיסייה ולמשחק ההתאמה
const cq = q => q.card_q || q.q, ca = q => q.card_a || q.a;
// בחירת כמה נושאים: קבוצה ריקה = הכול
const inSel = (set, q) => !set.size || set.has(q.topic);
const selLabel = set => set.size ? [...set].join(", ") : "all";
const cnt = (n, one, many, oneIsWord) => n === 1 ? (oneIsWord ? one : "כרטיס אחד") : n + " " + many;
const RKEY = "kb.round";
function saveRound(r) { try { r ? localStorage.setItem(RKEY, JSON.stringify(Object.assign(r, { u: S.user() && S.user().id }))) : localStorage.removeItem(RKEY); } catch (e) {} }
function loadRound() { try { const r = JSON.parse(localStorage.getItem(RKEY)); return r && r.queue && r.queue.length && r.u === (S.user() && S.user().id) ? r : null; } catch (e) { return null; } }

/* ---------- ניווט ---------- */
const TABS = ["home", "cards", "quiz", "games", "progress"];
const isStaff = () => { const u = S.user(); return !!u && (u.role === "commander" || u.role === "super"); };
function chrome(on) {
  $("#tabs").hidden = !on;
  const u = $("#userBtn"), m = $("#manageBtn");
  u.hidden = !on; $("#logoutBtn").hidden = !on; m.hidden = !(on && isStaff());
  document.body.classList.toggle("staff", on && isStaff());
  if (on) u.textContent = S.user().name.split(" ")[0];
}
function route() {
  if (!S.user()) { chrome(false); return authScreen("in"); }
  if (location.hash === "#manage" || location.hash === "#admin") {
    chrome(true); $("#tabs").hidden = true;
    if (!isStaff()) { view.innerHTML = `<div class="soon"><b>אין הרשאה</b>מסך הניהול פתוח למפקדים ולמנהל-על בלבד.<br><br><a class="link" href="#home">חזרה לאפליקציה</a></div>`; return; }
    return window.KBAdmin(view, { esc, $, toast, S });
  }
  if (!S.user().class && S.user().role === "trainee") return joinScreen();
  chrome(true);
  let tab = location.hash.slice(1);
  if (tab === "account") return account();
  if (!TABS.includes(tab)) tab = "home";
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  ({ home, cards: cardsSetup, quiz: quizSetup, games, progress })[tab](tab);
  window.scrollTo(0, 0);
}
document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
  if (location.hash === "#" + b.dataset.tab) route(); else location.hash = b.dataset.tab;
}));
window.addEventListener("hashchange", route);
async function logout() {
  const b = $("#logoutBtn"); b.disabled = true;
  await S.logout(); saveRound(null);
  b.disabled = false; Q = []; topics = []; location.hash = ""; route();
}
$("#logoutBtn").addEventListener("click", logout);
$("#userBtn").addEventListener("click", () => { location.hash = "account"; });
$("#manageBtn").addEventListener("click", () => { location.hash = "manage"; });

/* ---------- חשבון ---------- */
const ROLE = { trainee: "חניך", commander: "מפקד", super: "מנהל-על" };
function account() {
  const u = S.user();
  view.innerHTML = `<h1>החשבון שלי</h1>
    <div class="row"><span>אימייל</span><b dir="ltr">${esc(u.email)}</b></div>
    <div class="row"><span>תפקיד</span><b>${ROLE[u.role] || ""}</b></div>
    ${u.class ? `<div class="row"><span>כיתה</span><b>${esc(u.class.name)}</b></div>` : ""}
    <form id="nf" novalidate>
      <label for="nn">שם מלא</label>
      <input id="nn" class="field" autocomplete="name" value="${esc(u.name)}">
      <p class="err" id="ne" hidden></p>
      <button class="btn" id="ns" style="margin-top:14px">שמירת שם</button>
    </form>
    <div class="donebtns">${isStaff() ? `<a class="btn" href="#manage" style="text-align:center;text-decoration:none">מסך ניהול</a>` : ""}<button class="btn ghost" id="out">התנתקות</button><button class="btn ghost" id="back">חזרה</button></div>`;
  $("#back").onclick = () => { location.hash = "home"; };
  $("#out").onclick = logout;
  $("#nf").addEventListener("submit", async e => {
    e.preventDefault(); const b = $("#ns"), er = $("#ne"), v = $("#nn").value.trim();
    if (v.length < 2) { er.textContent = ERR.bad_name; er.hidden = false; return; }
    b.disabled = true; er.hidden = true;
    try { await S.setName(v); chrome(true); toast("השם עודכן"); }
    catch (x) { er.textContent = ERR[x.code] || ERR.network; er.hidden = false; }
    b.disabled = false;
  });
}

/* ---------- הרשמה וכניסה ---------- */
const ERR = {
  bad_code: "קוד הכיתה שגוי. את הקוד מקבלים מהמפקד שלכם.",
  bad_name: "יש לכתוב שם מלא (לפחות שתי אותיות).",
  bad_email: "כתובת האימייל לא תקינה.",
  email_taken: "האימייל הזה כבר רשום. אפשר להיכנס עם הסיסמה שלו.",
  bad_login: "האימייל או הסיסמה שגויים.",
  unconfirmed: "האימייל עוד לא אושר. כדאי לבדוק את תיבת הדואר (גם בספאם) וללחוץ על הקישור.",
  weak_password: "הסיסמה חלשה מדי. כדאי לבחור סיסמה של 8 תווים לפחות.",
  already_in_class: "כבר שייכים לכיתה.",
  rate: "נשלחו יותר מדי בקשות. כדאי להמתין כמה דקות ולנסות שוב.",
  network: "אין חיבור לשרת כרגע. כדאי לבדוק את החיבור לאינטרנט ולנסות שוב."
};
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const demoNote = () => S.mock ? `<p class="sub" style="font-size:13px;text-align:center">${S.preview ? "מצב בדיקה: הנתונים נשמרים רק במכשיר הזה ולא במסד האמיתי." : "מצב הדגמה: הנתונים נשמרים רק במכשיר הזה."}<br>
  כיתת דוגמה: <b dir="ltr">AAA111</b>. חשבונות לדוגמה, סיסמה <b dir="ltr">123456</b>: <b dir="ltr">trainee1@demo.test</b> (חניך), <b dir="ltr">cmd@demo.test</b> (מפקד), <b dir="ltr">admin@demo.test</b> (מנהל-על).</p>` : "";

function heroHtml() {
  return `<section class="hero">
      <div class="stack3" aria-hidden="true"><img src="img/icon-192.png" alt=""></div>
      <h1>קל בבה״ד</h1>
      <p>לומדים את החומר בכרטיסיות, חזרות, מבחנים ומשחקים.</p>
    </section>`;
}
function showErr(er, msg, field) {
  er.textContent = msg; er.hidden = false;
  if (field) { field.classList.contains("field") && field.classList.add("bad"); field.focus(); }
}
function wireClear(er) {
  const clear = () => { er.hidden = true; view.querySelectorAll(".field.bad").forEach(f => f.classList.remove("bad")); };
  view.querySelectorAll("input").forEach(i => i.addEventListener("input", clear));
  return clear;
}
// mode: in / up / forgot / reset / confirm
function authScreen(mode, note) {
  const tabs = mode === "in" || mode === "up" ? `<div class="chips" role="tablist" style="margin-top:0">
      <button type="button" class="chip ${mode === "in" ? "on" : ""}" data-m="in" role="tab" aria-selected="${mode === "in"}">כניסה</button>
      <button type="button" class="chip ${mode === "up" ? "on" : ""}" data-m="up" role="tab" aria-selected="${mode === "up"}">הרשמה</button></div>` : "";
  const F = {
    in: `<label for="em">אימייל</label>
      <input id="em" class="field" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" dir="ltr">
      <label for="pw">סיסמה</label>
      <input id="pw" class="field" type="password" autocomplete="current-password" dir="ltr">
      <p class="err" id="er" hidden></p>
      <button class="btn" id="go" style="margin-top:14px">כניסה</button>`,
    up: `<label for="nm">שם מלא</label>
      <input id="nm" class="field" autocomplete="name" placeholder="שם פרטי ושם משפחה">
      <label for="em">אימייל</label>
      <input id="em" class="field" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" dir="ltr">
      <label for="pw">סיסמה <span class="opt">(8 תווים לפחות)</span></label>
      <input id="pw" class="field" type="password" autocomplete="new-password" dir="ltr">
      <label for="cc">קוד כיתה</label>
      <input id="cc" class="field" autocomplete="off" autocapitalize="characters" placeholder="הקוד שהמפקד שלכם נתן" dir="ltr">
      <div class="notice"><input type="checkbox" id="ok"><label for="ok" style="margin:0;font-weight:400">
        ידוע לי שהאפליקציה שומרת את שמי ואת נתוני הלימוד שלי (זמן לימוד, תשובות וציונים), והמפקד של הכיתה שלי רואה אותם, לצורך מעקב התקדמות ושיפור החומר.</label></div>
      <p class="err" id="er" hidden></p>
      <button class="btn" id="go">הרשמה</button>`,
    forgot: `<h2 style="margin-top:0">איפוס סיסמה</h2><p class="sub">נשלח קישור לאיפוס אל כתובת האימייל שלכם.</p>
      <label for="em">אימייל</label>
      <input id="em" class="field" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" dir="ltr">
      <p class="err" id="er" hidden></p>
      <button class="btn" id="go" style="margin-top:14px">שליחת קישור</button>
      <p class="sub" style="margin-top:12px;text-align:center"><a href="#" class="link" id="bk">חזרה לכניסה</a></p>`,
    reset: `<h2 style="margin-top:0">סיסמה חדשה</h2>
      <label for="pw">סיסמה חדשה <span class="opt">(8 תווים לפחות)</span></label>
      <input id="pw" class="field" type="password" autocomplete="new-password" dir="ltr">
      <p class="err" id="er" hidden></p>
      <button class="btn" id="go" style="margin-top:14px">שמירת סיסמה</button>`,
    confirm: `<h2 style="margin-top:0">בדקו את האימייל</h2>
      <p class="sub">${esc(note || "")}</p>
      <button class="btn ghost" id="bk" style="margin-top:14px">חזרה לכניסה</button>`
  }[mode];
  chrome(false);
  view.innerHTML = `${heroHtml()}<form id="lf" novalidate>${tabs}${note && mode !== "confirm" ? `<p class="sub" style="color:var(--ink)">${esc(note)}</p>` : ""}${F}${mode === "in" || mode === "up" ? demoNote() : ""}</form>`;
  view.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => authScreen(b.dataset.m)));
  const bk = $("#bk"); if (bk) bk.addEventListener("click", e => { e.preventDefault(); authScreen("in"); });
  const fg = $("#fg"); if (fg) fg.addEventListener("click", e => { e.preventDefault(); authScreen("forgot"); });
  const er = $("#er"), go = $("#go"), clear = er ? wireClear(er) : null;
  const ok = $("#ok"); if (ok) ok.addEventListener("change", clear);
  if (!go) return;
  const v = id => ($("#" + id) || { value: "" }).value.trim();
  $("#lf").addEventListener("submit", async e => {
    e.preventDefault(); if (go.disabled) return;
    const label = go.textContent; let bad = null;
    if (mode === "up") {
      bad = v("nm").length < 2 ? ["nm", ERR.bad_name] : !EMAIL_RE.test(v("em")) ? ["em", ERR.bad_email] : $("#pw").value.length < 8 ? ["pw", ERR.weak_password]
        : !v("cc") ? ["cc", "יש להקליד את קוד הכיתה."] : !ok.checked ? ["ok", "יש לאשר את ההודעה על שמירת נתוני הלימוד."] : null;
    } else if (mode === "in") bad = !EMAIL_RE.test(v("em")) ? ["em", ERR.bad_email] : !$("#pw").value ? ["pw", "יש להקליד סיסמה."] : null;
    else if (mode === "forgot") bad = !EMAIL_RE.test(v("em")) ? ["em", ERR.bad_email] : null;
    else if (mode === "reset") bad = $("#pw").value.length < 8 ? ["pw", ERR.weak_password] : null;
    if (bad) return showErr(er, bad[1], $("#" + bad[0]));
    go.disabled = true; er.hidden = true; go.textContent = "רגע…";
    try {
      if (mode === "in") { await S.signIn({ email: v("em"), password: $("#pw").value }); location.hash = "home"; await boot(); }
      else if (mode === "up") {
        const r = await S.signUp({ name: v("nm"), email: v("em"), password: $("#pw").value, code: v("cc") });
        if (r.confirm) return authScreen("confirm", "שלחנו קישור אישור לאימייל שלכם. אחרי הלחיצה עליו אפשר להיכנס עם האימייל והסיסמה.");
        location.hash = "home"; await boot();
      } else if (mode === "forgot") { await S.forgot(v("em")); return authScreen("confirm", "אם האימייל רשום אצלנו, נשלח אליו קישור לאיפוס הסיסמה."); }
      else { await S.setPassword($("#pw").value); toast("הסיסמה עודכנה"); location.hash = "home"; await boot(); }
    } catch (x) {
      showErr(er, ERR[x.code] || ERR.network, x.code === "bad_code" ? $("#cc") : x.code === "email_taken" || x.code === "bad_email" ? $("#em") : null);
      go.textContent = label; go.disabled = false;
    }
  });
  const first = view.querySelector(".field"); if (first && matchMedia("(min-width:768px)").matches) first.focus();
}

// חניך שהוסר מהכיתה (או שחשבונו בלי כיתה) מצטרף מחדש עם קוד
function joinScreen() {
  chrome(true); $("#tabs").hidden = true; $("#manageBtn").hidden = true;
  view.innerHTML = `<h1>הצטרפות לכיתה</h1>
    <p class="sub">כרגע אינכם משויכים לכיתה. כדי להמשיך ללמוד, יש להקליד את קוד הכיתה שהמפקד שלכם נתן.</p>
    <form id="jf" novalidate>
      <label for="cc">קוד כיתה</label>
      <input id="cc" class="field" autocomplete="off" autocapitalize="characters" dir="ltr">
      <p class="err" id="er" hidden></p>
      <button class="btn" id="go" style="margin-top:14px">הצטרפות</button>
    </form>
    <div class="donebtns"><button class="btn ghost" id="out">התנתקות</button></div>`;
  $("#out").onclick = logout;
  const er = $("#er"); wireClear(er);
  $("#jf").addEventListener("submit", async e => {
    e.preventDefault(); const cc = $("#cc"), go = $("#go");
    if (!cc.value.trim()) return showErr(er, "יש להקליד את קוד הכיתה.", cc);
    go.disabled = true; er.hidden = true;
    try { await S.joinClass(cc.value.trim()); await boot(); }
    catch (x) { showErr(er, ERR[x.code] || ERR.network, x.code === "bad_code" ? cc : null); go.disabled = false; }
  });
}

let AUTHEV = S.takeAuthEvent();
async function boot() {
  const ev = AUTHEV; AUTHEV = null;
  chrome(false);
  if (ev && ev.type === "error") { toast("הקישור שבאימייל פג תוקף. אפשר לבקש קישור חדש."); }
  if (S.hasSession()) {
    view.innerHTML = `<p class="loading">טוען…</p>`;
    try { await S.restore(); }
    catch (x) {
      if (!S.user()) { view.innerHTML = `<div class="soon"><b>אין חיבור לשרת</b>כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.<br><br><button class="btn" id="rt">לנסות שוב</button></div>`; $("#rt").onclick = boot; return; }
    }
  }
  if (!S.user()) return route();
  if (ev && ev.type === "recovery") return authScreen("reset");
  if (S.user().role === "trainee" && !S.user().class) return route();
  view.innerHTML = `<p class="loading">טוען את החומר…</p>`;
  try { await S.load(); }
  catch (x) {
    if (x.code === "no_class") { await S.restore().catch(() => {}); return route(); }
    if (!S.user()) return route();
    view.innerHTML = `<div class="soon"><b>אין חיבור לשרת</b>כדאי לבדוק את החיבור לאינטרנט ולנסות שוב.<br><br><button class="btn" id="rt">לנסות שוב</button></div>`;
    $("#rt").onclick = boot; return;
  }
  Q = S.questions(); topics = [...new Set(Q.map(q => q.topic))];
  route();
}

/* ---------- בית ---------- */
const dayKey = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const ANSWER_KINDS = ["card", "quiz", "game"];
function activity() {
  const h = S.history(), today = dayKey(Date.now());
  const days = new Set(h.map(e => dayKey(e.t)));
  let streak = 0; const d = new Date();
  if (!days.has(today)) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }
  const todayCount = h.filter(e => ANSWER_KINDS.includes(e.kind) && dayKey(e.t) === today).length;
  return { streak, todayCount, playedToday: days.has(today) };
}
function mastery(qs) { return qs.length ? Math.round(qs.reduce((n, q) => n + S.card(q.id).box, 0) / (qs.length * 3) * 100) : 0; }
function home() {
  const due = cardQs().filter(q => S.isDue(q.id)).length, fresh = cardQs().filter(q => !S.card(q.id).seen).length;
  const pct = mastery(Q), act = activity(), goal = S.goal();
  view.innerHTML = `
    <h1>היי ${esc(S.user().name.split(" ")[0])}</h1>
    <p class="sub">${due ? `${cnt(due, "כרטיס", "כרטיסים")} ${due === 1 ? "מחכה" : "מחכים"} לחזרה היום.` : act.playedToday ? "כל החזרות להיום בוצעו. אפשר להמשיך לכרטיסים חדשים." : "מתחילים? הכרטיסיות מחכות."}</p>
    <div class="goal"><div class="goalt"><b>יעד יומי</b><span>${Math.min(act.todayCount, goal)}/${goal}</span></div>
      <div class="bar"><i style="width:${Math.min(100, act.todayCount / goal * 100)}%"></i></div></div>
    <div class="stats">
      <div class="stat"><b>${pct}%</b><span>שליטה בחומר</span></div>
      <div class="stat"><b>${act.streak}</b><span>${act.streak === 1 ? "יום ברצף" : "ימים ברצף"}</span></div>
      <div class="stat"><b>${fresh}</b><span>כרטיסים חדשים</span></div>
    </div>
    <button class="btn" id="start">${due ? "לחזרה של היום" : "להתחיל ללמוד"}</button>
    <h2>לפי נושא</h2>
    ${topics.map(t => {
      const qs = cardQs().filter(q => q.topic === t), dd = qs.filter(q => S.isDue(q.id)).length;
      return `<button class="topic" data-t="${esc(t)}">
        <span class="t"><b>${esc(t)}</b><small>${cnt(qs.length, "כרטיס", "כרטיסים")}${dd ? ` · ${dd} לחזרה` : ""}</small></span>
        <span class="bar"><i style="width:${mastery(qs)}%"></i></span></button>`;
    }).join("")}
    ${S.online ? "" : `<p class="sub" style="margin-top:14px;font-size:13px">${S.preview ? "מצב בדיקה: הנתונים נשמרים רק במכשיר הזה." : "מצב הדגמה עם שאלות לדוגמה."}</p>`}`;
  $("#start").onclick = () => { pick = new Set(); startSmart(); };
  view.querySelectorAll(".topic").forEach(b => b.onclick = () => { pick = new Set([b.dataset.t]); startSmart(); });
}
// סדר חזרה חכמה: קודם מה שטעו בו, אחר כך מה שהגיע זמנו לפי קופסה, אחר כך חדשים, ובסוף השאר לפי מועד
function smartDeck(qs) {
  const now = Date.now(), rank = q => {
    const c = S.card(q.id);
    if (c.seen && c.due <= now) return c.box * 1e13 + c.due;
    if (!c.seen) return 5e13;
    return 6e13 + c.due;
  };
  return shuffle(qs).sort((a, b) => rank(a) - rank(b));
}
function startSmart() {
  const qs = cardQs().filter(q => inSel(pick, q));
  const now = Date.now(), active = qs.filter(q => !S.card(q.id).seen || S.card(q.id).due <= now);
  if (location.hash !== "#cards") { history.replaceState(null, "", "#cards"); document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === "cards")); }
  session(smartDeck(active.length ? active : qs).slice(0, 30));
}

/* ---------- כרטיסיות ---------- */
let pick = new Set();
function cardsSetup() {
  view.innerHTML = `
    <h1>כרטיסיות</h1>
    <p class="sub">הקשה על הכרטיס מציגה את התשובה. החלקה ימינה: ידעתי. החלקה שמאלה: עוד לא. מה שיודעים חוזר בעוד 1, 3 ו־7 ימים, ומה שלא חוזר מיד.</p>
    ${topicChips("ch", pick)}
    <div class="chips" id="md">
      <button class="chip on" data-m="smart">חזרה חכמה</button>
      <button class="chip" data-m="rand">סדר אקראי</button>
    </div>
    <button class="btn" id="go">להתחיל</button>
    ${loadRound() ? `<button class="btn ghost" id="resume" style="margin-top:10px">להמשיך את הסבב הקודם (${loadRound().queue.length} כרטיסים נשארו)</button>` : ""}`;
  let mode = "smart";
  const rs = $("#resume"); if (rs) rs.onclick = () => session(null, loadRound());
  bindChips("ch", pick);
  view.querySelectorAll("#md .chip").forEach(b => b.onclick = () => {
    mode = b.dataset.m; view.querySelectorAll("#md .chip").forEach(x => x.classList.toggle("on", x === b));
  });
  $("#go").onclick = () => {
    if (mode === "smart") return startSmart();
    session(shuffle(cardQs().filter(q => inSel(pick, q))));
  };
}

function session(deck, saved) {
  const byId = id => Q.find(q => q.id === id);
  let total, queue, retried, touched, done, right, wrongList;
  if (saved) {
    ({ total, done, right } = saved);
    queue = saved.queue.map(byId).filter(Boolean); retried = new Set(saved.retried); touched = new Set(saved.touched);
    wrongList = saved.wrong.map(byId).filter(Boolean);
  } else {
    total = deck.length; queue = deck.slice(); retried = new Set(); touched = new Set(); done = 0; right = 0; wrongList = [];
  }
  const persist = () => saveRound(queue.length ? { total, done, right, queue: queue.map(q => q.id), retried: [...retried], touched: [...touched], wrong: wrongList.map(q => q.id) } : null);
  persist();
  next();

  function next() {
    if (!queue.length) return finish();
    const q = queue[0];
    const t0 = Date.now();
    view.innerHTML = `
      <div class="deckhead"><button class="chip" id="quit">סיום</button>
        <span class="bar"><i style="width:${Math.round(done / total * 100)}%"></i></span><span>${done}/${total}</span></div>
      <div class="stage">
        <div class="under"></div>
        <div class="card" id="card" role="button" tabindex="0" aria-label="כרטיס. הקשה הופכת אותו">
          <div class="stamp yes">יודע</div><div class="stamp no">עוד לא</div>
          <div class="inner">
            <div class="face front">
              <span class="tag">${esc(q.topic)}${q.subtopic ? " · " + esc(q.subtopic) : ""}</span>
              <div class="qtext ${cq(q).length > 70 ? "long" : ""}">${esc(cq(q))}</div>
              ${q.hint ? `<div class="hint" id="hint" hidden>רמז: ${esc(q.hint)}</div><button class="hintbtn" id="hb">צריך רמז?</button>` : ""}
              <div class="tapnote">הקשה מציגה את התשובה</div>
            </div>
            <div class="face back">
              <span class="tag">תשובה</span>
              <div class="qtext ${ca(q).length > 40 ? "long" : ""}">${esc(ca(q))}</div>
            </div>
          </div>
        </div>
      </div>
      ${q.exp ? `<div class="expbelow" id="expb" hidden><b>הסבר</b>${esc(q.exp)}</div>` : ""}
      <div class="answers">
        <button class="btn yes" id="yes">ידעתי</button>
        <button class="btn no" id="no">עוד לא</button>
      </div>
      <p class="swipehelp">אפשר גם להחליק: ימינה ידעתי, שמאלה עוד לא</p>`;
    const card = $("#card");
    const flip = () => { card.classList.toggle("flip"); const eb = $("#expb"); if (eb) eb.hidden = !card.classList.contains("flip"); };
    const hb = $("#hb");
    if (hb) hb.addEventListener("click", e => { e.stopPropagation(); $("#hint").hidden = false; hb.remove(); });
    card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
    $("#yes").onclick = () => decide(true);
    $("#no").onclick = () => decide(false);
    $("#quit").onclick = finish;

    // החלקה
    let x0 = null, y0 = 0, dx = 0, moved = false;
    const yes = card.querySelector(".stamp.yes"), no = card.querySelector(".stamp.no");
    card.addEventListener("pointerdown", e => {
      if (e.target.closest(".hintbtn")) return;
      x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; card.classList.add("drag");
      card.setPointerCapture(e.pointerId);
    });
    card.addEventListener("pointermove", e => {
      if (x0 === null) return;
      dx = e.clientX - x0;
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - y0)) moved = true;
      if (!moved) return;
      card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
      yes.style.opacity = Math.max(0, Math.min(1, dx / 90));
      no.style.opacity = Math.max(0, Math.min(1, -dx / 90));
    });
    const end = () => {
      if (x0 === null) return;
      x0 = null; card.classList.remove("drag");
      if (!moved) return flip();
      if (Math.abs(dx) > 90) return decide(dx > 0);
      card.style.transform = ""; yes.style.opacity = no.style.opacity = 0;
    };
    card.addEventListener("pointerup", end);
    card.addEventListener("pointercancel", () => { x0 = null; card.classList.remove("drag"); card.style.transform = ""; yes.style.opacity = no.style.opacity = 0; });

    let busy = false;
    function decide(ok) {
      if (busy) return; busy = true;
      S.answer(q.id, ok, Date.now() - t0); touched.add(q.id);
      const dir = ok ? 1 : -1;
      card.style.transition = "transform .3s ease-in";
      card.style.transform = `translateX(${dir * 140}%) rotate(${dir * 18}deg)`;
      (ok ? yes : no).style.opacity = 1;
      queue.shift();
      if (ok) { done++; right++; }
      else if (!retried.has(q.id)) { retried.add(q.id); wrongList.push(q); queue.splice(Math.min(3, queue.length), 0, q); }
      else { done++; }
      persist();
      setTimeout(next, 260);
    }
  }

  function finish() {
    saveRound(null);
    const base = touched.size;
    const pct = base ? Math.round(right / base * 100) : 0;
    S.log("session", { score: pct, meta: { right, total: base, deck: total } });
    view.innerHTML = `
      <div class="done">
        <h1>${!base ? "לא נענו כרטיסים" : pct >= 80 ? "כל הכבוד!" : pct >= 50 ? "יפה, ממשיכים" : "התחלה טובה"}</h1>
        <div class="ring" style="--p:${pct}"><b>${pct}%</b></div>
        <p class="sub">ידעת ${right} מתוך ${cnt(base, "כרטיס", "כרטיסים")}${wrongList.length ? `, ו־${cnt(wrongList.length, "כרטיס אחד", "כרטיסים", true)} יחזרו אליך בסבב הבא` : ""}.</p>
        ${wrongList.length ? `<div class="missed"><h2>כדאי לחזור על אלה</h2>${wrongList.map(q => `<div class="mist"><p class="qq">${esc(cq(q))}</p><p class="mr">${esc(ca(q))}</p></div>`).join("")}</div>` : ""}
        <div class="donebtns">
          ${wrongList.length ? `<button class="btn" id="again">לחזור עליהם עכשיו</button>` : ""}
          <button class="btn ${wrongList.length ? "ghost" : ""}" id="new">סבב חדש</button>
          <button class="btn ghost" id="hm">לבית</button>
        </div>
      </div>`;
    const a = $("#again"); if (a) a.onclick = () => session(shuffle(wrongList));
    $("#new").onclick = cardsSetup;
    $("#hm").onclick = () => { location.hash = "home"; };
  }
}

/* ---------- עזרי שאלות אמריקאיות ---------- */
// "כל התשובות נכונות" ודומיו נשארים אחרונים כדי שהשאלה תהיה הגיונית. כל שאר האפשרויות מעורבבות בכל הצגה
const LAST = /^\s*(כל התשובות|כל הנ״ל|כל האמור|אף תשובה|אין תשובה|אף אחת מהתשובות|אף אחד מהמסיחים|כולן|כל התשובות הנכונות)/;
function optionsFor(q, n = 4) {
  let wrong = (q.wrong || []).filter(Boolean);
  if (wrong.length < n - 1) {
    const pool = shuffle(quizQs().filter(x => x.id !== q.id && x.a !== q.a && !wrong.includes(x.a)));
    pool.sort((a, b) => (b.topic === q.topic) - (a.topic === q.topic));
    wrong = wrong.concat(pool.slice(0, n - 1 - wrong.length).map(x => x.a));
  }
  // מי שהתשובה שלו "כל התשובות נכונות" מקבל את כל החלופות שהוגדרו לו, ולא חותכים אותן
  const all = [q.a, ...(q.wrong && q.wrong.length > n - 1 ? wrong : shuffle(wrong).slice(0, n - 1))];
  const fixed = all.filter(o => LAST.test(o)), free = all.filter(o => !LAST.test(o));
  return [...shuffle(free), ...fixed];
}
const LET = ["א", "ב", "ג", "ד", "ה", "ו"];
function topicChips(id, set, list = topics) {
  return `<div class="chips" id="${id}" role="group" aria-label="בחירת נושאים. אפשר לבחור כמה">${["all", ...list].map(t =>
    `<button class="chip ${t === "all" ? !set.size : set.has(t) ? "on" : ""}" data-v="${esc(t)}" aria-pressed="${t === "all" ? !set.size : set.has(t)}">${t === "all" ? "הכול" : esc(t)}</button>`).join("")}</div>`;
}
// "הכול" מנקה את הבחירה; נושא מוסיף או מסיר. כשלא נשאר נושא מסומן חוזרים ל"הכול"
function bindChips(id, set, list = topics) {
  const paint = () => view.querySelectorAll(`#${id} .chip`).forEach(x => {
    const on = x.dataset.v === "all" ? !set.size : set.has(x.dataset.v);
    x.classList.toggle("on", on); x.setAttribute("aria-pressed", on);
  });
  view.querySelectorAll(`#${id} .chip`).forEach(b => b.onclick = () => {
    const v = b.dataset.v;
    if (v === "all") set.clear(); else if (set.has(v)) set.delete(v); else set.add(v);
    if (set.size === list.length) set.clear();
    paint();
  });
}

/* ---------- מבחנים ---------- */
const quizTopics = () => [...new Set(quizQs().map(q => q.topic))];
let qzTopic = new Set(), qzCount = "10";
function quizSetup() {
  view.innerHTML = `
    <h1>מבחן</h1>
    <p class="sub">שאלות אמריקאיות, משוב מיידי עם הסבר, ובסוף ציון וסיכום טעויות.</p>
    <h2>נושאים <small class="sub">אפשר לבחור כמה</small></h2>${topicChips("qt", qzTopic, quizTopics())}
    <h2>כמה שאלות</h2>
    <div class="chips" id="qc">${["10", "20", "all"].map(c => `<button class="chip ${c === qzCount ? "on" : ""}" data-v="${c}">${c === "all" ? "כל השאלות" : c}</button>`).join("")}</div>
    <button class="btn" id="go">התחל מבחן</button>`;
  bindChips("qt", qzTopic, quizTopics());
  view.querySelectorAll("#qc .chip").forEach(b => b.onclick = () => { qzCount = b.dataset.v; view.querySelectorAll("#qc .chip").forEach(x => x.classList.toggle("on", x === b)); });
  $("#go").onclick = () => {
    let qs = shuffle(quizQs().filter(q => inSel(qzTopic, q)));
    if (qzCount !== "all") qs = qs.slice(0, +qzCount);
    if (!qs.length) return toast("אין שאלות בנושאים שנבחרו");
    quizRun(qs);
  };
}

function quizRun(qs) {
  let i = 0, score = 0; const mistakes = [], t0all = Date.now();
  show();
  function show() {
    if (i >= qs.length) return end();
    const q = qs[i], opts = optionsFor(q), t0 = Date.now();
    view.innerHTML = `
      <div class="deckhead"><button class="chip" id="quit">סיום</button>
        <span class="bar"><i style="width:${Math.round(i / qs.length * 100)}%"></i></span><span>${i + 1}/${qs.length}</span></div>
      <div class="qcard"><span class="tag">${esc(q.topic)}</span><p class="qq">${esc(q.q)}</p></div>
      <div class="opts">${opts.map((o, k) => `<button class="opt" data-k="${k}"><b>${LET[k]}</b><span>${esc(o)}</span></button>`).join("")}</div>
      <div id="fb"></div>`;
    $("#quit").onclick = end;
    view.querySelectorAll(".opt").forEach(b => b.onclick = () => {
      const pickA = opts[+b.dataset.k], ok = pickA === q.a;
      view.querySelectorAll(".opt").forEach(x => {
        x.disabled = true;
        const v = opts[+x.dataset.k];
        if (v === q.a) x.classList.add("right"); else if (x === b) x.classList.add("wrong");
      });
      if (ok) score++; else mistakes.push({ q, pick: pickA });
      S.log("quiz", { question_id: q.id, ok, ms: Date.now() - t0 });
      $("#fb").innerHTML = `
        <div class="fb ${ok ? "good" : "bad"}"><b>${ok ? "נכון!" : "לא נכון"}</b>${q.exp ? `<p>${esc(q.exp)}</p>` : ok ? "" : `<p>התשובה הנכונה: ${esc(q.a)}</p>`}</div>
        <button class="btn" id="nx">${i + 1 < qs.length ? "לשאלה הבאה" : "לתוצאות"}</button>`;
      $("#nx").onclick = () => { i++; show(); };
      $("#nx").scrollIntoView({ behavior: "smooth", block: "end" });
    });
  }
  function end() {
    const n = i >= qs.length ? qs.length : i + (view.querySelector(".opt:disabled") ? 1 : 0);
    const pct = n ? Math.round(score / n * 100) : 0;
    S.log("quiz_done", { score: pct, ms: Date.now() - t0all, meta: { right: score, total: n, topic: selLabel(qzTopic) } });
    view.innerHTML = `
      <div class="done">
        <h1>${!n ? "המבחן הופסק" : pct >= 80 ? "מצוין!" : pct >= 60 ? "עובר, ואפשר עוד" : "צריך עוד חזרה"}</h1>
        <div class="ring" style="--p:${pct}"><b>${pct}</b></div>
        <p class="sub">${score === 1 ? "תשובה נכונה אחת" : score + " תשובות נכונות"} מתוך ${n}</p>
      </div>
      ${mistakes.length ? `<h2>הטעויות שלך</h2>${mistakes.map(m => `
        <div class="mist"><p class="qq">${esc(m.q.q)}</p>
          <p class="mw">התשובה שנבחרה: ${esc(m.pick)}</p><p class="mr">נכון: ${esc(m.q.a)}</p>
          ${m.q.exp ? `<p class="me">${esc(m.q.exp)}</p>` : ""}</div>`).join("")}` : ""}
      <div class="donebtns">
        ${mistakes.length ? `<button class="btn" id="again">מבחן חוזר על הטעויות</button>` : ""}
        <button class="btn ${mistakes.length ? "ghost" : ""}" id="new">מבחן חדש</button>
      </div>`;
    const a = $("#again"); if (a) a.onclick = () => quizRun(shuffle(mistakes.map(m => m.q)));
    $("#new").onclick = quizSetup;
  }
}

/* ---------- משחקים ---------- */
const best = (k, v) => { try { const o = +localStorage.getItem("kb.best." + k) || 0; if (v > o) localStorage.setItem("kb.best." + k, v); return Math.max(o, v || 0); } catch (e) { return v || 0; } };
function games() {
  view.innerHTML = `
    <h1>משחקים</h1>
    <p class="sub">לומדים תוך כדי משחק, ומנסים לשבור את השיא האישי.</p>
    <button class="game" id="g1"><span class="gi gi-match"></span><span><b>התאמה</b><small>מחברים כל שאלה לתשובה שלה, מהר ובלי טעויות.</small><em>שיא: ${best("match")} נקודות</em></span></button>
    <button class="game" id="g2"><span class="gi gi-race"></span><span><b>מרוץ נגד השעון</b><small>60 שניות, כמה שיותר תשובות נכונות. טעות עולה 3 שניות.</small><em>שיא: ${best("race")} נקודות</em></span></button>`;
  $("#g1").onclick = () => matchGame();
  $("#g2").onclick = () => raceGame();
}

function matchGame() {
  // זוגות קצרים וברורים בלבד: שאלה קצרה, תשובה קצרה שאינה "כל התשובות נכונות", וכל תשובה שונה מהאחרות
  const okPair = q => cq(q).length <= 90 && ca(q).length <= 70;
  const want = innerWidth >= 700 ? 6 : 5; // 6 זוגות במחשב, 5 בטלפון
  const pairs = [];
  for (const q of [...shuffle(cardQs().filter(okPair)), ...shuffle(cardQs().filter(x => !okPair(x)))]) {
    if (pairs.length < want && !pairs.some(p => ca(p) === ca(q) || cq(p) === cq(q))) pairs.push(q);
  }
  const N = pairs.length;
  const tiles = [...pairs.map(p => ({ id: p.id, side: "q", text: cq(p) })), ...shuffle(pairs).map(p => ({ id: p.id, side: "a", text: ca(p) }))];
  let sel = null, matched = 0, miss = 0; const t0 = Date.now();
  view.innerHTML = `
    <div class="deckhead"><button class="chip" id="quit">יציאה</button><span id="mt">0 שניות</span><span id="mm">טעויות: 0</span></div>
    <p class="sub">בוחרים שאלה ואז את התשובה שלה.</p>
    <div class="mgrid" style="--rows:${N}">${tiles.map((t, k) => `<button class="tile ${t.side}" data-k="${k}">${esc(t.text)}</button>`).join("")}</div>`;
  const tick = setInterval(() => { const el = $("#mt"); if (!el) return clearInterval(tick); el.textContent = Math.round((Date.now() - t0) / 1000) + " שניות"; }, 500);
  $("#quit").onclick = () => { clearInterval(tick); games(); };
  view.querySelectorAll(".tile").forEach(b => b.onclick = () => {
    const t = tiles[+b.dataset.k];
    if (b.classList.contains("done")) return;
    if (!sel || sel.t.side === t.side) { if (sel) sel.b.classList.remove("sel"); sel = { t, b }; b.classList.add("sel"); return; }
    if (sel.t.id === t.id) {
      [sel.b, b].forEach(x => { x.classList.remove("sel"); x.classList.add("done"); x.disabled = true; });
      matched++; S.log("game", { question_id: t.id, ok: true, meta: { game: "match" } });
      if (matched === N) { clearInterval(tick); setTimeout(() => over(), 350); }
    } else {
      miss++; $("#mm").textContent = "טעויות: " + miss;
      S.log("game", { question_id: (sel.t.side === "q" ? sel.t : t).id, ok: false, meta: { game: "match" } });
      [sel.b, b].forEach(x => { x.classList.add("shake"); setTimeout(() => x.classList.remove("shake", "sel"), 400); });
    }
    sel = null;
  });
  function over() {
    const secs = Math.round((Date.now() - t0) / 1000);
    const pts = Math.max(10, N * 100 - secs * 2 - miss * 25);
    S.log("game_done", { score: pts, ms: Date.now() - t0, meta: { game: "match", miss } });
    gameOver("כל הזוגות הותאמו!", pts, best("match", pts), `${secs} שניות, ${miss} טעויות`, matchGame);
  }
}

// במרוץ יש לחץ זמן: קודם שאלות קצרות עם תשובות קצרות, והארוכות בסוף
function raceDeck() {
  const short = q => q.q.length <= 150 && [q.a, ...(q.wrong || [])].every(o => String(o).length <= 90);
  const all = shuffle(quizQs());
  return [...all.filter(short), ...all.filter(q => !short(q))];
}
function raceGame() {
  let left = 60, pts = 0, streak = 0, right = 0, wrong = 0, deck = raceDeck(), idx = 0, alive = true; const t0 = Date.now();
  view.innerHTML = `
    <div class="race">
      <div class="deckhead"><button class="chip" id="quit">יציאה</button><b class="clock" id="clk">60</b><span id="pts">0 נק׳</span></div>
      <div class="bar"><i id="tb" style="width:100%"></i></div>
      <div id="rq"></div>
    </div>`;
  const tick = setInterval(() => { left -= .1; upd(); if (left <= 0) stop(); }, 100);
  $("#quit").onclick = () => { alive = false; clearInterval(tick); games(); };
  next();
  function upd() { const c = $("#clk"); if (!c) return; c.textContent = Math.max(0, Math.ceil(left)); $("#tb").style.width = Math.max(0, left / 60 * 100) + "%"; c.classList.toggle("hot", left < 10); }
  function next() {
    if (!alive) return;
    if (idx >= deck.length) { deck = raceDeck(); idx = 0; }
    const q = deck[idx++], opts = optionsFor(q), tq = Date.now();
    $("#rq").innerHTML = `<p class="qq">${esc(q.q)}</p>
      <div class="opts">${opts.map((o, k) => `<button class="opt" data-k="${k}"><b>${LET[k]}</b><span>${esc(o)}</span></button>`).join("")}</div>
      ${streak >= 3 ? `<p class="combo">רצף ${streak}! בונוס כפול</p>` : ""}`;
    view.querySelectorAll("#rq .opt").forEach(b => b.onclick = () => {
      if (!alive) return;
      const ok = opts[+b.dataset.k] === q.a;
      S.log("game", { question_id: q.id, ok, ms: Date.now() - tq, meta: { game: "race" } });
      if (ok) { streak++; right++; pts += streak >= 3 ? 20 : 10; b.classList.add("right"); }
      else { streak = 0; wrong++; left -= 3; b.classList.add("wrong"); view.querySelectorAll("#rq .opt").forEach(x => { if (opts[+x.dataset.k] === q.a) x.classList.add("right"); }); }
      $("#pts").textContent = pts + " נק׳"; upd();
      view.querySelectorAll("#rq .opt").forEach(x => x.disabled = true);
      setTimeout(next, ok ? 250 : 900);
    });
  }
  function stop() {
    if (!alive) return; alive = false; clearInterval(tick);
    S.log("game_done", { score: pts, ms: Date.now() - t0, meta: { game: "race", right, wrong } });
    gameOver("נגמר הזמן!", pts, best("race", pts), `${right} נכונות, ${wrong} טעויות`, raceGame);
  }
}

function gameOver(title, pts, top, detail, again) {
  view.innerHTML = `
    <div class="done">
      <h1>${title}</h1>
      <div class="ring" style="--p:${top ? Math.min(100, Math.round(pts / top * 100)) : 100}"><b>${pts}</b></div>
      <p class="sub">${detail}<br>${pts >= top ? "שיא חדש!" : "השיא האישי: " + top}</p>
      <div class="donebtns"><button class="btn" id="ag">שוב</button><button class="btn ghost" id="gl">לכל המשחקים</button></div>
    </div>`;
  $("#ag").onclick = again; $("#gl").onclick = games;
}

/* ---------- חוזקות וחולשות ---------- */
function swStats() {
  const byId = new Map(Q.map(q => [q.id, q]));
  const per = new Map();
  S.history().filter(e => ANSWER_KINDS.includes(e.kind) && byId.has(e.question_id)).slice()
    .sort((a, b) => (a.t || 0) - (b.t || 0)).forEach(e => {
      const r = per.get(e.question_id) || { q: byId.get(e.question_id), n: 0, ok: 0, last: false };
      r.n++; if (e.ok) r.ok++; r.last = !!e.ok; per.set(e.question_id, r);
    });
  const rows = [...per.values()].map(r => Object.assign(r, { rate: r.ok / r.n }));
  const weak = rows.filter(r => r.rate < 0.6 || !r.last).sort((a, b) => a.rate - b.rate || a.n - b.n);
  const strong = rows.filter(r => !weak.includes(r) && r.n >= 2 && r.rate >= 0.8).sort((a, b) => b.rate - a.rate || b.n - a.n);
  const quiz = S.history().filter(e => e.kind === "quiz" && byId.has(e.question_id));
  return { rows, weak, strong, quizN: quiz.length, quizPct: quiz.length ? Math.round(quiz.filter(e => e.ok).length / quiz.length * 100) : 0 };
}
function swGroups(rows) {
  const tp = new Map();
  rows.forEach(r => {
    const t = r.q.topic || "", st = r.q.subtopic || "";
    const g = tp.get(t) || { n: 0, ok: 0, subs: new Map() };
    g.n += r.n; g.ok += r.ok;
    if (st) { const s = g.subs.get(st) || { n: 0, ok: 0 }; s.n += r.n; s.ok += r.ok; g.subs.set(st, s); }
    tp.set(t, g);
  });
  return tp;
}
const swBar = (name, n, ok, sub) => { const p = Math.round(ok / n * 100);
  return `<div class="sw-row ${sub ? "sw-sub" : ""}"><span class="sw-name">${esc(name)}</span><span class="sw-bar"><i style="width:${p}%"></i></span><b class="sw-pct">${p}%</b></div>`; };
function swHtml(st) {
  const pc = r => Math.round(r.rate * 100) + "%";
  if (!st.rows.length) return `<h2>חוזקות וחולשות</h2><div class="sw-empty">עוד אין מספיק נתונים. ענו על כמה שאלות במבחן, בכרטיסים או במשחקים, וכאן יופיע מה כבר חזק אצלכם ומה כדאי לחזק.</div>`;
  const tp = swGroups(st.rows), nSub = [...tp.values()].reduce((a, g) => a + g.subs.size, 0);
  const bars = tp.size > 1 || nSub > 1 ? `<h2>הצלחה לפי נושא</h2><div class="sw-bars">${[...tp].map(([t, g]) =>
    swBar(t, g.n, g.ok) + (g.subs.size ? [...g.subs].map(([s, x]) => swBar(s, x.n, x.ok, true)).join("") : "")).join("")}</div>` : "";
  return `<h2>חוזקות וחולשות</h2>
    <div class="sw-sum"><div><b>${st.quizN ? st.quizPct + "%" : "-"}</b><span>הצלחה במבחנים</span></div><div><b>${st.quizN}</b><span>תשובות במבחנים</span></div></div>
    <h2>חוזקות</h2>
    ${st.strong.length ? `<ul class="sw-list">${st.strong.map(r => `<li class="sw-item sw-good"><p>${esc(r.q.q)}</p><small>${pc(r)} הצלחה, ${r.n} תשובות</small></li>`).join("")}</ul>`
      : `<div class="sw-empty">עוד אין שאלות שנענו נכון בעקביות. צריך לפחות שתי תשובות ושיעור הצלחה של 80% ומעלה.</div>`}
    <h2>חולשות</h2>
    ${st.weak.length ? `<ul class="sw-list">${st.weak.map(r => `<li class="sw-item sw-bad"><p>${esc(r.q.q)}</p><p class="sw-ans">התשובה הנכונה: ${esc(r.q.a)}</p>${r.q.exp ? `<p class="sw-exp">${esc(r.q.exp)}</p>` : ""}<small>${pc(r)} הצלחה, ${r.n} תשובות</small></li>`).join("")}</ul>
      <button class="btn sw-practice" id="swp">תרגל את החולשות</button>` : `<div class="sw-empty">אין כרגע חולשות. כל הכבוד!</div>`}
    ${bars}`;
}

/* ---------- התקדמות ---------- */
function progress() {
  const sw = swStats();
  const act = activity(), h = S.history(), goal = S.goal();
  const box = [0, 0, 0, 0], fresh = cardQs().filter(q => !S.card(q.id).seen).length;
  Q.forEach(q => { const c = S.card(q.id); if (c.seen) box[c.box]++; });
  const parts = [["חדשים", fresh, "p0"], ["צריך חזרה", box[0], "p1"], ["בלמידה", box[1] + box[2], "p2"], ["שולטים", box[3], "p3"]];
  const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return d; });
  const per = days.map(d => h.filter(e => ANSWER_KINDS.includes(e.kind) && dayKey(e.t) === dayKey(d)).length);
  const mx = Math.max(goal, ...per);
  const quizzes = h.filter(e => e.kind === "quiz_done" && e.score != null).slice(-8).reverse();
  const fmt = t => new Date(t).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" });
  const bestOf = k => { try { return +localStorage.getItem("kb.best." + k) || 0; } catch (e) { return 0; } };
  view.innerHTML = `
    <h1>התקדמות</h1>
    <div class="stats">
      <div class="stat"><b>${mastery(Q)}%</b><span>שליטה בחומר</span></div>
      <div class="stat"><b>${act.streak}</b><span>${act.streak === 1 ? "יום ברצף" : "ימים ברצף"}</span></div>
      <div class="stat"><b>${act.todayCount}</b><span>תשובות היום</span></div>
    </div>
    <h2>יעד יומי</h2>
    <div class="goal"><div class="goalt"><b>${Math.min(act.todayCount, goal)} מתוך ${goal}</b><span>${act.todayCount >= goal ? "היעד הושג!" : `עוד ${goal - act.todayCount}`}</span></div>
      <div class="bar"><i style="width:${Math.min(100, act.todayCount / goal * 100)}%"></i></div></div>
    <div class="chips" id="gl" style="margin-top:10px">${[10, 20, 30, 50].map(n => `<button class="chip ${n === goal ? "on" : ""}" data-v="${n}">${n} ביום</button>`).join("")}</div>
    ${swHtml(sw)}
    <h2>מצב הכרטיסים</h2>
    <div class="stackbar">${parts.filter(p => p[1]).map(p => `<i class="${p[2]}" style="flex:${p[1]}"></i>`).join("")}</div>
    <div class="legend">${parts.map(p => `<span><i class="${p[2]}"></i>${p[0]}: ${p[1]}</span>`).join("")}</div>
    <h2>לפי נושא</h2>
    ${topics.map(t => { const qs = Q.filter(q => q.topic === t), m = mastery(qs);
      return `<div class="topic"><span class="t"><b>${esc(t)}</b><small>${m}% שליטה</small></span><span class="bar"><i style="width:${m}%"></i></span></div>`; }).join("")}
    <h2>14 הימים האחרונים</h2>
    <div class="days">${per.map((n, i) => `<div class="day ${n >= goal ? "hit" : ""}" title="${fmt(days[i])}: ${n}"><i style="height:${n ? Math.max(6, n / mx * 100) : 0}%"></i><span>${days[i].getDate()}</span></div>`).join("")}</div>
    <h2>מבחנים אחרונים</h2>
    ${quizzes.length ? quizzes.map(e => `<div class="row"><span>${fmt(e.t)}</span><span>${e.meta && e.meta.total ? `${e.meta.right} מתוך ${e.meta.total}` : ""}</span><b>${Math.round(e.score)}</b></div>`).join("") : `<p class="sub">עוד לא נעשו מבחנים.</p>`}
    <h2>שיאים במשחקים</h2>
    <div class="row"><span>התאמה</span><b>${bestOf("match")}</b></div>
    <div class="row"><span>מרוץ נגד השעון</span><b>${bestOf("race")}</b></div>`;
  view.querySelectorAll("#gl .chip").forEach(b => b.onclick = () => { S.setGoal(+b.dataset.v); progress(); });
  const swp = $("#swp"); if (swp) swp.onclick = () => quizRun(shuffle(sw.weak.map(r => r.q)));
}

boot();
}
