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

  if (!S.online) { view.innerHTML = `<div class="soon"><b>מסך ניהול</b>זמין רק כשהאפליקציה מחוברת לשרת.</div>`; return; }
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
    const per = Object.fromEntries(users.map(u => [u.id, { u, ans: 0, ok: 0, ms: 0, quizzes: [], days: new Set(), box: {} }]));
    const qs2 = Object.fromEntries(qs.map(q => [q.id, { q, n: 0, ok: 0 }]));
    for (const e of ev) {
      const p = per[e.user_id]; if (!p) continue;
      p.days.add(dayKey(e.t));
      if (ANS.includes(e.kind)) {
        p.ans++; if (e.ok) p.ok++;
        p.ms += Math.min(e.ms || 0, 5 * 60e3);
        if (e.question_id && qs2[e.question_id]) { qs2[e.question_id].n++; if (e.ok) qs2[e.question_id].ok++; }
      }
      if (e.kind === "card" && e.question_id) p.box[e.question_id] = e.ok ? Math.min(3, (p.box[e.question_id] || 0) + 1) : 0;
      if (e.kind === "quiz_done" && e.score != null) p.quizzes.push(+e.score);
    }
    const rows = Object.values(per).map(p => ({
      name: p.u.name, email: p.u.email || "", joined: Date.parse(p.u.created_at), last: Date.parse(p.u.last_seen),
      ans: p.ans, acc: pct(p.ok, p.ans), mins: Math.round(p.ms / 60e3), days: p.days.size,
      mastery: qs.length ? Math.round(Object.values(p.box).reduce((a, b) => a + b, 0) / (qs.length * 3) * 100) : 0,
      quizN: p.quizzes.length, quizAvg: p.quizzes.length ? Math.round(p.quizzes.reduce((a, b) => a + b, 0) / p.quizzes.length) : null
    })).sort((a, b) => b.last - a.last);
    const hard = Object.values(qs2).filter(x => x.n >= 3).map(x => ({ q: x.q, n: x.n, acc: pct(x.ok, x.n) })).sort((a, b) => a.acc - b.acc || b.n - a.n);
    const days = [...Array(30)].map((_, i) => { const t = now - (29 - i) * DAY; return { t, k: dayKey(t), n: 0, users: new Set() }; });
    const dk = Object.fromEntries(days.map(x => [x.k, x]));
    for (const e of ev) { const x = dk[dayKey(e.t)]; if (x && ANS.includes(e.kind)) { x.n++; x.users.add(e.user_id); } }
    const answers = ev.filter(e => ANS.includes(e.kind));
    return {
      users, qs, ev, qById, rows, hard, days,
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
      <h2>משתמשים</h2>
      <div class="scroll"><table class="tbl">
        <thead><tr><th>שם</th><th>נראה לאחרונה</th><th>תשובות</th><th>הצלחה</th><th>שליטה</th><th>דקות</th><th>ממוצע מבחנים</th></tr></thead>
        <tbody>${c.rows.map(r => `<tr><td>${esc(r.name)}</td><td>${fmtDT(r.last)}</td><td>${r.ans}</td><td>${r.acc}%</td><td>${r.mastery}%</td><td>${r.mins}</td><td>${r.quizAvg == null ? "–" : r.quizAvg}</td></tr>`).join("") || `<tr><td colspan="7">עוד אין משתמשים.</td></tr>`}</tbody>
      </table></div>
      <h2>השאלות הקשות ביותר</h2>
      ${c.hard.length ? c.hard.slice(0, 10).map(h => `<div class="hard"><p>${esc(h.q.q)}</p><span class="bar"><i style="width:${h.acc}%"></i></span><small>${h.acc}% הצלחה מתוך ${h.n} ניסיונות</small></div>`).join("") : `<p class="sub">יופיעו כאן אחרי שלכל שאלה יהיו לפחות 3 תשובות.</p>`}
      <h2>קוד הקורס</h2>
      <p class="sub">קוד חדש מחליף את הקודם. מי שכבר נכנס ממשיך לעבוד כרגיל.</p>
      <div class="inrow"><input id="ncode" class="field" inputmode="numeric" dir="ltr" placeholder="קוד חדש"><button class="btn" id="setc">שמירה</button></div>`;
    $("#aout").onclick = () => { try { sessionStorage.removeItem(PWK); } catch (e) {} location.hash = S.user() ? "home" : ""; };
    $("#xls").onclick = () => exportXlsx(c);
    $("#setc").onclick = async () => {
      const v = $("#ncode").value.trim(); if (v.length < 4) return toast("קוד של 4 תווים לפחות");
      try { await S.rpc("admin_set_secret", { p_pw: pw, p_key: "access_code", p_val: v }); toast("קוד הקורס עודכן"); $("#ncode").value = ""; }
      catch (e) { toast("השמירה נכשלה"); }
    };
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
