{
const S = window.Store;
let Q = [], topics = [];
const $ = s => document.querySelector(s);
const view = $("#view");
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let toastT;
const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 1800); };

const cnt = (n, one, many, oneIsWord) => n === 1 ? (oneIsWord ? one : "כרטיס אחד") : n + " " + many;
const RKEY = "kb.round";
function saveRound(r) { try { r ? localStorage.setItem(RKEY, JSON.stringify(Object.assign(r, { u: S.user() && S.user().id }))) : localStorage.removeItem(RKEY); } catch (e) {} }
function loadRound() { try { const r = JSON.parse(localStorage.getItem(RKEY)); return r && r.queue && r.queue.length && r.u === (S.user() && S.user().id) ? r : null; } catch (e) { return null; } }

/* ---------- ניווט ---------- */
const TABS = ["home", "cards", "quiz", "games", "progress"];
function route() {
  if (!S.user()) return login();
  $("#tabs").hidden = false;
  const u = $("#userBtn"); u.hidden = false; u.textContent = S.user().name.split(" ")[0]; $("#logoutBtn").hidden = false;
  let tab = location.hash.slice(1);
  if (!TABS.includes(tab)) tab = "home";
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
  ({ home, cards: cardsSetup, quiz: quizSetup, games, progress: soon })[tab](tab);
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
$("#userBtn").addEventListener("click", () => {
  view.innerHTML = `<h1>שלום, ${esc(S.user().name)}</h1><p class="sub">מחובר כ־${esc(S.user().name)}. ההתקדמות שלך נשמרת בשרת, ואפשר להיכנס מכל מכשיר עם אותו שם וקוד אישי.</p>
    <div class="donebtns"><button class="btn" id="out">התנתקות</button><button class="btn ghost" id="back">חזרה</button></div>`;
  $("#back").onclick = route;
  $("#out").onclick = logout;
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
  $("#tabs").hidden = true; $("#userBtn").hidden = true; $("#logoutBtn").hidden = true;
  view.innerHTML = `
    <section class="hero">
      <div class="stack3" aria-hidden="true"><img src="img/icon-192.png" alt=""></div>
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
      <button class="btn" id="go">כניסה</button>
      <p class="sub" style="margin-top:12px;font-size:14px;text-align:center">משתמש חוזר? אותו שם ואותו קוד אישי, וכל ההתקדמות שלך חוזרת.</p>
      ${S.online ? "" : `<p class="sub" style="font-size:13px;text-align:center">מצב הדגמה: הנתונים נשמרים רק במכשיר הזה.</p>`}
    </form>`;
  const nm = $("#nm"), pin = $("#pin"), ok = $("#ok"), go = $("#go"), er = $("#er"), cc = $("#cc");
  const problem = () =>
    nm.value.trim().length < 2 ? ["nm", "כתוב שם מלא."] :
    !/^[0-9]{4,8}$/.test(pin.value) ? ["pin", ERR.bad_pin] :
    cc && !cc.value.trim() ? ["cc", "כתוב את קוד הקורס."] :
    !ok.checked ? ["ok", "צריך לאשר את ההודעה על שמירת נתוני הלימוד."] : null;
  const clear = () => { er.hidden = true; view.querySelectorAll(".field.bad").forEach(f => f.classList.remove("bad")); };
  pin.addEventListener("input", () => { const v = pin.value.replace(/\D/g, ""); if (v !== pin.value) pin.value = v; });
  view.querySelectorAll("input").forEach(i => i.addEventListener("input", clear));
  ok.addEventListener("change", clear);
  let force = false;
  $("#lf").addEventListener("submit", async e => {
    e.preventDefault(); if (go.disabled) return;
    const pr = problem();
    if (pr) { er.textContent = pr[1]; er.hidden = false; const f = $("#" + pr[0]); if (f.classList.contains("field")) f.classList.add("bad"); f.focus(); return; }
    go.disabled = true; go.textContent = "נכנס…"; er.hidden = true;
    try {
      await S.join({ code: cc ? cc.value.trim() : "", name: nm.value.trim(), pin: pin.value, email: $("#em").value.trim(), force });
      location.hash = "home"; await boot();
    } catch (x) {
      er.textContent = ERR[x.code] || ERR.network; er.hidden = false;
      go.textContent = "כניסה"; go.disabled = false;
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
      <div class="stat"><b>${known}</b><span>${known === 1 ? "כרטיס שאתה יודע" : "כרטיסים שאתה יודע"}</span></div>
      <div class="stat"><b>${Q.length - seen}</b><span>עוד לא נפתחו</span></div>
    </div>
    <button class="btn" id="start">להתחיל ללמוד</button>
    <h2>לפי נושא</h2>
    ${topics.map(t => {
      const qs = Q.filter(q => q.topic === t), k = qs.filter(q => S.isKnown(q.id)).length;
      return `<button class="topic" data-t="${esc(t)}" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:start">
        <span class="t"><b>${esc(t)}</b><small>${k} מתוך ${cnt(qs.length, "כרטיס", "כרטיסים")}</small></span>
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
    <button class="btn" id="go">התחל</button>
    ${loadRound() ? `<button class="btn ghost" id="resume" style="margin-top:10px">להמשיך את הסבב הקודם (${loadRound().queue.length} כרטיסים נשארו)</button>` : ""}`;
  let mode = "smart";
  const rs = $("#resume"); if (rs) rs.onclick = () => session(null, loadRound());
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
        <p class="sub">ידעת ${right} מתוך ${cnt(base, "כרטיס", "כרטיסים")}${wrongList.length ? `, ועל ${cnt(wrongList.length, "כרטיס אחד", "כרטיסים", true)} כדאי לחזור` : ""}.</p>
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

/* ---------- עזרי שאלות אמריקאיות ---------- */
function optionsFor(q, n = 4) {
  let wrong = (q.wrong || []).filter(Boolean);
  if (wrong.length < n - 1) {
    const pool = shuffle(Q.filter(x => x.id !== q.id && x.a !== q.a && !wrong.includes(x.a)));
    pool.sort((a, b) => (b.topic === q.topic) - (a.topic === q.topic));
    wrong = wrong.concat(pool.slice(0, n - 1 - wrong.length).map(x => x.a));
  }
  return shuffle([q.a, ...shuffle(wrong).slice(0, n - 1)]);
}
const LET = ["א", "ב", "ג", "ד", "ה", "ו"];
function topicChips(id, cur) {
  return `<div class="chips" id="${id}">${["all", ...topics].map(t =>
    `<button class="chip ${t === cur ? "on" : ""}" data-v="${esc(t)}">${t === "all" ? "הכול" : esc(t)}</button>`).join("")}</div>`;
}
function bindChips(id, set) {
  view.querySelectorAll(`#${id} .chip`).forEach(b => b.onclick = () => {
    set(b.dataset.v); view.querySelectorAll(`#${id} .chip`).forEach(x => x.classList.toggle("on", x === b));
  });
}

/* ---------- מבחנים ---------- */
let qzTopic = "all", qzCount = "10";
function quizSetup() {
  view.innerHTML = `
    <h1>מבחן</h1>
    <p class="sub">שאלות אמריקאיות, משוב מיידי עם הסבר, ובסוף ציון וסיכום טעויות.</p>
    <h2>נושא</h2>${topicChips("qt", qzTopic)}
    <h2>כמה שאלות</h2>
    <div class="chips" id="qc">${["10", "20", "all"].map(c => `<button class="chip ${c === qzCount ? "on" : ""}" data-v="${c}">${c === "all" ? "כל השאלות" : c}</button>`).join("")}</div>
    <button class="btn" id="go">התחל מבחן</button>`;
  bindChips("qt", v => qzTopic = v); bindChips("qc", v => qzCount = v);
  $("#go").onclick = () => {
    let qs = shuffle(Q.filter(q => qzTopic === "all" || q.topic === qzTopic));
    if (qzCount !== "all") qs = qs.slice(0, +qzCount);
    if (!qs.length) return toast("אין שאלות בנושא הזה");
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
    S.log("quiz_done", { score: pct, ms: Date.now() - t0all, meta: { right: score, total: n, topic: qzTopic } });
    view.innerHTML = `
      <div class="done">
        <h1>${!n ? "המבחן הופסק" : pct >= 80 ? "מצוין!" : pct >= 60 ? "עברת, אפשר עוד" : "צריך עוד חזרה"}</h1>
        <div class="ring" style="--p:${pct}"><b>${pct}</b></div>
        <p class="sub">${score === 1 ? "תשובה נכונה אחת" : score + " תשובות נכונות"} מתוך ${n}</p>
      </div>
      ${mistakes.length ? `<h2>הטעויות שלך</h2>${mistakes.map(m => `
        <div class="mist"><p class="qq">${esc(m.q.q)}</p>
          <p class="mw">ענית: ${esc(m.pick)}</p><p class="mr">נכון: ${esc(m.q.a)}</p>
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
    <p class="sub">לומדים תוך כדי תחרות עם עצמך.</p>
    <button class="game" id="g1"><span class="gi gi-match"></span><span><b>התאמה</b><small>חבר כל שאלה לתשובה שלה, מהר ובלי טעויות.</small><em>שיא: ${best("match")} נקודות</em></span></button>
    <button class="game" id="g2"><span class="gi gi-race"></span><span><b>מרוץ נגד השעון</b><small>60 שניות, כמה שיותר תשובות נכונות. טעות עולה 3 שניות.</small><em>שיא: ${best("race")} נקודות</em></span></button>`;
  $("#g1").onclick = () => matchGame();
  $("#g2").onclick = () => raceGame();
}

function matchGame() {
  const N = Math.min(4, Q.length);
  const pairs = shuffle(Q).slice(0, N);
  const tiles = [...pairs.map(p => ({ id: p.id, side: "q", text: p.q })), ...shuffle(pairs).map(p => ({ id: p.id, side: "a", text: p.a }))];
  let sel = null, matched = 0, miss = 0; const t0 = Date.now();
  view.innerHTML = `
    <div class="deckhead"><button class="chip" id="quit">יציאה</button><span id="mt">0 שניות</span><span id="mm">טעויות: 0</span></div>
    <p class="sub">הקש על שאלה ואז על התשובה שלה.</p>
    <div class="mgrid">${tiles.map((t, k) => `<button class="tile ${t.side}" data-k="${k}">${esc(t.text)}</button>`).join("")}</div>`;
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

function raceGame() {
  let left = 60, pts = 0, streak = 0, right = 0, wrong = 0, deck = shuffle(Q), idx = 0, alive = true; const t0 = Date.now();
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
    if (idx >= deck.length) { deck = shuffle(Q); idx = 0; }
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
      <p class="sub">${detail}<br>${pts >= top ? "שיא חדש!" : "השיא שלך: " + top}</p>
      <div class="donebtns"><button class="btn" id="ag">שוב</button><button class="btn ghost" id="gl">לכל המשחקים</button></div>
    </div>`;
  $("#ag").onclick = again; $("#gl").onclick = games;
}

/* ---------- בקרוב ---------- */
function soon(tab) {
  const names = { progress: ["התקדמות", "אחוז שליטה לפי נושא, היסטוריה וציונים."] }[tab];
  view.innerHTML = `<div class="soon"><b>${names[0]}</b>${names[1]}<br>בקרוב.</div>`;
}

boot();
}
