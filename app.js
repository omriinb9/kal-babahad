{
const S = window.Store;
let Q = [], topics = [];
const $ = s => document.querySelector(s);
const view = $("#view");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let toastT;
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800); };

/* ---------- ניווט ---------- */
const TABS = ["home", "cards", "quiz", "games", "progress"];
function route() {
  if (!S.user()) return login();
  $("#tabs").hidden = false;
  const u = $("#userBtn"); u.hidden = false; u.textContent = S.user().name;
  let tab = location.hash.slice(1);
  if (!TABS.includes(tab)) tab = "home";
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  ({ home, cards: cardsSetup, quiz: soon, games: soon, progress: soon })[tab](tab);
  window.scrollTo(0, 0);
}
document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => {
  if (location.hash === "#" + b.dataset.tab) route(); else location.hash = b.dataset.tab;
}));
window.addEventListener("hashchange", route);
$("#userBtn").addEventListener("click", () => {
  view.innerHTML = `<h1>שלום, ${esc(S.user().name)}</h1><p class="sub">החשבון שלך באפליקציה.</p>
    <div class="donebtns"><button class="btn ghost" id="back">חזרה</button><button class="btn" id="out">יציאה מהחשבון</button></div>`;
  $("#back").onclick = route;
  $("#out").onclick = () => { S.logout(); location.hash = ""; route(); };
});

/* ---------- כניסה ---------- */
const ERR = {
  bad_code: "קוד הקורס שגוי. בקש אותו ממי ששלח לך את הקישור.",
  bad_name: "צריך לכתוב שם.",
  bad_pin: "הקוד האישי צריך להיות 4 עד 8 ספרות.",
  wrong_pin: "כבר יש משתמש בשם הזה עם קוד אישי אחר. אם זה אתה, בדוק את הקוד. אם אתה משתמש אחר, הוסף משהו לשם (למשל שם משפחה).",
  network: "אין חיבור לשרת כרגע. בדוק את האינטרנט ונסה שוב."
};
function login() {
  $("#tabs").hidden = true; $("#userBtn").hidden = true;
  view.innerHTML = `
    <section class="hero">
      <div class="stack3" aria-hidden="true"><span></span><span></span><span>?</span></div>
      <h1>קל בבה״ד</h1>
      <p>לומדים את החומר בכרטיסיות, חזרות, מבחנים ומשחקים.</p>
    </section>
    <form id="lf" novalidate>
      <label for="nm">שם מלא</label>
      <input id="nm" class="field" autocomplete="name" placeholder="שם פרטי ושם משפחה">
      <label for="pin">קוד אישי <span class="opt">(4 ספרות שתבחר ותזכור, לכניסה מכל מכשיר)</span></label>
      <input id="pin" class="field" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="current-password" placeholder="למשל 2580" dir="ltr">
      ${S.online ? `<label for="cc">קוד הקורס</label>
      <input id="cc" class="field" inputmode="numeric" autocomplete="off" placeholder="הקוד שקיבלת עם הקישור" dir="ltr">` : ""}
      <label for="em">אימייל <span class="opt">(רשות)</span></label>
      <input id="em" class="field" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" dir="ltr">
      <div class="notice"><input type="checkbox" id="ok"><label for="ok" style="margin:0;font-weight:400">
        ידוע לי שהאפליקציה שומרת את שמי ואת נתוני הלימוד שלי (זמן לימוד, תשובות וציונים) לצורך מעקב התקדמות ושיפור החומר.</label></div>
      <p class="err" id="er" hidden></p>
      <button class="btn" id="go" disabled>כניסה</button>
      <p class="sub" style="margin-top:12px;font-size:14px;text-align:center">משתמש חוזר? אותו שם ואותו קוד אישי, וכל ההתקדמות שלך חוזרת.</p>
      ${S.online ? "" : `<p class="sub" style="font-size:13px;text-align:center">מצב הדגמה: הנתונים נשמרים רק במכשיר הזה.</p>`}
    </form>`;
  const nm = $("#nm"), pin = $("#pin"), ok = $("#ok"), go = $("#go"), er = $("#er"), cc = $("#cc");
  const check = () => go.disabled = !(nm.value.trim().length > 1 && /^[0-9]{4,8}$/.test(pin.value) && (!cc || cc.value.trim()) && ok.checked);
  view.querySelectorAll("input").forEach(i => i.addEventListener("input", check));
  ok.addEventListener("change", check);
  let force = false;
  $("#lf").addEventListener("submit", async e => {
    e.preventDefault(); if (go.disabled) return;
    go.disabled = true; go.textContent = "נכנס…"; er.hidden = true;
    try {
      await S.join({ code: cc ? cc.value.trim() : "", name: nm.value.trim(), pin: pin.value, email: $("#em").value.trim(), force });
      location.hash = "home"; await boot();
    } catch (x) {
      er.textContent = ERR[x.code] || ERR.network; er.hidden = false;
      go.textContent = "כניסה"; check();
      if (x.code === "wrong_pin" && !force) {
        const nb = document.createElement("button"); nb.type = "button"; nb.className = "btn ghost"; nb.style.marginTop = "10px";
        nb.textContent = "אני משתמש אחר, ליצור חשבון חדש בשם הזה";
        nb.onclick = () => { force = true; nb.remove(); $("#lf").requestSubmit(); };
        go.after(nb);
      }
    }
  });
}

async function boot() {
  if (!S.user()) return route();
  $("#tabs").hidden = true;
  view.innerHTML = `<p class="loading">טוען את החומר…</p>`;
  try { await S.load(); }
  catch (x) {
    if (!S.user()) return route();
    view.innerHTML = `<div class="soon"><b>אין חיבור לשרת</b>בדוק את האינטרנט ונסה שוב.<br><br><button class="btn" id="rt">לנסות שוב</button></div>`;
    $("#rt").onclick = boot; return;
  }
  Q = S.questions(); topics = [...new Set(Q.map(q => q.topic))];
  route();
}

/* ---------- בית ---------- */
function home() {
  const known = Q.filter(q => S.isKnown(q.id)).length;
  const seen = Q.filter(q => S.card(q.id).seen).length;
  const pct = Q.length ? Math.round(known / Q.length * 100) : 0;
  view.innerHTML = `
    <h1>היי ${esc(S.user().name.split(" ")[0])}</h1>
    <p class="sub">${known ? "ממשיכים מאיפה שעצרת." : "מוכן להתחיל? הכרטיסיות מחכות."}</p>
    <div class="bar" aria-label="התקדמות כללית"><i style="width:${pct}%"></i></div>
    <div class="stats">
      <div class="stat"><b>${pct}%</b><span>שליטה בחומר</span></div>
      <div class="stat"><b>${known}</b><span>כרטיסים שאתה יודע</span></div>
      <div class="stat"><b>${Q.length - seen}</b><span>עוד לא נפתחו</span></div>
    </div>
    <button class="btn" id="start">להתחיל ללמוד</button>
    <h2>לפי נושא</h2>
    ${topics.map(t => {
      const qs = Q.filter(q => q.topic === t), k = qs.filter(q => S.isKnown(q.id)).length;
      return `<button class="topic" data-t="${esc(t)}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:start">
        <span class="t"><b>${esc(t)}</b><small>${k} מתוך ${qs.length} כרטיסים</small></span>
        <span class="bar"><i style="width:${Math.round(k / qs.length * 100)}%"></i></span></button>`;
    }).join("")}
    ${S.online ? "" : `<p class="sub" style="margin-top:14px;font-size:13px">מצב הדגמה עם שאלות לדוגמה.</p>`}`;
  $("#start").onclick = () => { pick = "all"; location.hash = "cards"; };
  view.querySelectorAll(".topic").forEach(b => b.onclick = () => { pick = b.dataset.t; location.hash = "cards"; });
}

/* ---------- כרטיסיות ---------- */
let pick = "all";
function cardsSetup() {
  view.innerHTML = `
    <h1>כרטיסיות</h1>
    <p class="sub">הקש על הכרטיס כדי לראות תשובה. החלק ימינה אם ידעת, שמאלה אם עוד לא.</p>
    <div class="chips" id="ch">
      ${["all", ...topics].map(t => `<button class="chip ${t === pick ? "on" : ""}" data-t="${esc(t)}">${t === "all" ? "הכול" : esc(t)}</button>`).join("")}
    </div>
    <div class="chips" id="md">
      <button class="chip on" data-m="smart">קודם מה שעוד לא יודע</button>
      <button class="chip" data-m="rand">סדר אקראי</button>
    </div>
    <button class="btn" id="go">התחל</button>`;
  let mode = "smart";
  view.querySelectorAll("#ch .chip").forEach(b => b.onclick = () => {
    pick = b.dataset.t; view.querySelectorAll("#ch .chip").forEach(x => x.classList.toggle("on", x === b));
  });
  view.querySelectorAll("#md .chip").forEach(b => b.onclick = () => {
    mode = b.dataset.m; view.querySelectorAll("#md .chip").forEach(x => x.classList.toggle("on", x === b));
  });
  $("#go").onclick = () => {
    let deck = shuffle(Q.filter(q => pick === "all" || q.topic === pick));
    if (mode === "smart") deck.sort((a, b) => S.isKnown(a.id) - S.isKnown(b.id));
    session(deck);
  };
}

function session(deck) {
  const total = deck.length, queue = deck.slice(), retried = new Set();
  let done = 0, right = 0, wrongList = [];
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
        <div class="card" id="card" role="button" tabindex="0" aria-label="כרטיס. הקש כדי להפוך">
          <div class="stamp yes">יודע</div><div class="stamp no">עוד לא</div>
          <div class="inner">
            <div class="face front">
              <span class="tag">${esc(q.topic)}${q.subtopic ? " · " + esc(q.subtopic) : ""}</span>
              <div class="qtext ${q.q.length > 70 ? "long" : ""}">${esc(q.q)}</div>
              ${q.hint ? `<div class="hint" id="hint" hidden>רמז: ${esc(q.hint)}</div><button class="hintbtn" id="hb">צריך רמז?</button>` : ""}
              <div class="tapnote">הקש כדי לראות תשובה</div>
            </div>
            <div class="face back ${(q.exp || "").length > 120 ? "scroll" : ""}">
              <span class="tag">תשובה</span>
              <div class="qtext ${q.a.length > 40 ? "long" : ""}">${esc(q.a)}</div>
              ${q.exp ? `<div class="exp">${esc(q.exp)}</div>` : ""}
            </div>
          </div>
        </div>
      </div>
      <div class="answers">
        <button class="btn yes" id="yes">ידעתי</button>
        <button class="btn no" id="no">עוד לא</button>
      </div>
      <p class="swipehelp">אפשר גם להחליק את הכרטיס: ימינה ידעתי, שמאלה עוד לא</p>`;
    const card = $("#card");
    const flip = () => card.classList.toggle("flip");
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
      S.answer(q.id, ok, Date.now() - t0);
      const dir = ok ? 1 : -1;
      card.style.transition = "transform .3s ease-in";
      card.style.transform = `translateX(${dir * 140}%) rotate(${dir * 18}deg)`;
      (ok ? yes : no).style.opacity = 1;
      queue.shift();
      if (ok) { done++; right++; }
      else if (!retried.has(q.id)) { retried.add(q.id); wrongList.push(q); queue.splice(Math.min(3, queue.length), 0, q); }
      else { done++; }
      setTimeout(next, 260);
    }
  }

  function finish() {
    const pct = total ? Math.round(right / total * 100) : 0;
    view.innerHTML = `
      <div class="done">
        <h1>${pct >= 80 ? "כל הכבוד!" : pct >= 50 ? "יפה, ממשיכים" : "התחלה טובה"}</h1>
        <div class="ring" style="--p:${pct}"><b>${pct}%</b></div>
        <p class="sub">ידעת ${right} מתוך ${total} כרטיסים${wrongList.length ? `, ו־${wrongList.length} כרטיסים כדאי לחזור עליהם` : ""}.</p>
        <div class="donebtns">
          ${wrongList.length ? `<button class="btn" id="again">לחזור על מה שלא ידעתי</button>` : ""}
          <button class="btn ${wrongList.length ? "ghost" : ""}" id="new">סבב חדש</button>
          <button class="btn ghost" id="hm">לבית</button>
        </div>
      </div>`;
    const a = $("#again"); if (a) a.onclick = () => session(shuffle(wrongList));
    $("#new").onclick = cardsSetup;
    $("#hm").onclick = () => { location.hash = "home"; };
  }
}

/* ---------- בקרוב ---------- */
function soon(tab) {
  const names = { quiz: ["מבחנים", "מבחנים אמריקאיים ופתוחים לפי נושא, עם ציון וסיכום טעויות."],
    games: ["משחקים", "משחק התאמה ומרוץ נגד השעון."], progress: ["התקדמות", "אחוז שליטה לפי נושא, היסטוריה וציונים."] }[tab];
  view.innerHTML = `<div class="soon"><b>${names[0]}</b>${names[1]}<br>בקרוב.</div>`;
}

boot();
}
