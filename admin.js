// מסך ניהול: נכנסים עם סיסמת מנהל. כל החישובים נעשים כאן מתוך admin_data.
window.KBAdmin = (view, { esc, $, toast, S }) => {
  const PWK = "kb.adminpw";
  let pw = ""; try { pw = sessionStorage.getItem(PWK) || ""; } catch (e) {}
  const DAY = 864e5;
  const fmtD = t => new Date(t).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "2-digit" });
  const fmtDT = t => new Date(t).toLocaleString("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const dayKey = t => { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const ANS = ["card", "quiz", "game"];
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

  if (!S.online && !S.preview) { view.innerHTML = `<div class="soon"><b>מסך ניהול</b>זמין רק כשהאפליקציה מחוברת לשרת.</div>`; return; }
  if (pw) load(); else form();

  function form(msg) {
    view.innerHTML = `
      <h1>כניסת מנהל</h1>
      <p class="sub">נתוני הלימוד של כל המשתמשים, השאלות הקשות וייצוא לאקסל.</p>
      <form id="af" novalidate>
        <label for="apw">סיסמת מנהל</label>
        <input id="apw" class="field" type="password" autocomplete="current-password" dir="ltr">
        <p class="err" id="aer" ${msg ? "" : "hidden"}>${msg ? esc(msg) : ""}</p>
        <button class="btn" id="ago" style="margin-top:14px">כניסה</button>
      </form>
      <p class="sub" style="text-align:center;margin-top:16px"><a href="#home" class="link">חזרה לאפליקציה</a></p>`;
    $("#apw").focus();
    $("#af").addEventListener("submit", e => {
      e.preventDefault(); pw = $("#apw").value; if (!pw) return;
      $("#ago").disabled = true; $("#ago").textContent = "בודק…"; load();
    });
  }

  async function load() {
    if (!view.querySelector("#af")) view.innerHTML = `<p class="loading">טוען נתונים…</p>`;
    let d;
    try { d = await S.rpc("admin_data", { p_pw: pw }); }
    catch (e) {
      try { sessionStorage.removeItem(PWK); } catch (x) {}
      return form(e.code === "bad_admin" ? "סיסמת המנהל שגויה." : "אין חיבור לשרת כרגע.");
    }
    try { sessionStorage.setItem(PWK, pw); } catch (e) {}
    render(d);
  }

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

  function render(d) {
    const c = crunch(d), mx = Math.max(1, ...c.days.map(x => x.n));
    view.innerHTML = `
      <div class="adminhead"><h1>ניהול</h1><button class="chip" id="aout">יציאה</button></div>
      <div class="stats s4">
        <div class="stat"><b>${c.users.length}</b><span>משתמשים</span></div>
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
      <h2>קוד הקורס</h2>
      <p class="sub">קוד חדש מחליף את הקודם. מי שכבר נכנס ממשיך לעבוד כרגיל.</p>
      <div class="inrow"><input id="ncode" class="field" inputmode="numeric" dir="ltr" placeholder="קוד חדש"><button class="btn" id="setc">שמירה</button></div>`;
    adm(c);
    $("#aout").onclick = () => { try { sessionStorage.removeItem(PWK); } catch (e) {} location.hash = S.user() ? "home" : ""; };
    $("#xls").onclick = () => exportXlsx(c);
    $("#setc").onclick = async () => {
      const v = $("#ncode").value.trim(); if (v.length < 4) return toast("קוד של 4 תווים לפחות");
      try { await S.rpc("admin_set_secret", { p_pw: pw, p_key: "access_code", p_val: v }); toast("קוד הקורס עודכן"); $("#ncode").value = ""; }
      catch (e) { toast("השמירה נכשלה"); }
    };
  }

  // ---------- סטטיסטיקה לפי משתתף ושאלה ----------
  const fmtSec = ms => ms == null ? "–" : (ms / 1000).toFixed(1).replace(/\.0$/, "") + " שנ׳";
  const dash = v => v == null ? "–" : v;
  function adm(c) {
    const st = { tab: "users", q: "", key: "last", dir: -1, sel: null };
    const main = $("#adm-main");
    const COLS = [
      ["name", "שם", "", r => r.name], ["ans", "תשובות", "", r => r.ans], ["acc", "הצלחה", "", r => r.ans ? r.acc : null],
      ["quizN", "מבחנים", "", r => r.quizN], ["quizAvg", "ציון ממוצע", "", r => r.quizAvg], ["quizLast", "ציון אחרון", "", r => r.quizLast],
      ["avgMs", "זמן ממוצע", "adm-wide", r => r.avgMs], ["last", "כניסה אחרונה", "", r => r.last]
    ];
    const tabs = () => view.querySelectorAll(".adm-tab").forEach(b => b.setAttribute("aria-selected", b.dataset.t === st.tab));
    view.querySelectorAll(".adm-tab").forEach(b => b.onclick = () => { st.tab = b.dataset.t; st.sel = null; draw(); });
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
    const b = $("#xls"); b.disabled = true; b.textContent = "מכין קובץ…";
    try {
      await lib();
      const names = Object.fromEntries(c.users.map(u => [u.id, u.name]));
      const KIND = { card: "כרטיסייה", quiz: "מבחן", game: "משחק", quiz_done: "סיום מבחן", game_done: "סיום משחק", session: "סיום סבב" };
      const sheets = {
        "משתמשים": c.rows.map(r => ({ "שם": r.name, "אימייל": r.email, "הצטרפות": new Date(r.joined), "נראה לאחרונה": new Date(r.last),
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
      XLSX.writeFile(wb, `kal-babahad-${stamp}.xlsx`);
    } catch (e) { toast("הייצוא נכשל, אולי אין חיבור"); }
    b.disabled = false; b.textContent = "ייצוא לאקסל";
  }
};
