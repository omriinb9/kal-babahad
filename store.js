// שכבת הנתונים: משתמשים, שאלות ותשובות נשמרים ב-Supabase.
// אם config.js ריק, האפליקציה רצה במצב הדגמה עם שאלות לדוגמה ושמירה בדפדפן בלבד.
window.Store = (() => {
  const CFG = window.KB_CONFIG || {};
  // מצב בדיקה (קישור בדיקה של PR): שאלות מקובץ מקומי, ושום דבר לא נכתב למסד האמיתי
  const PREVIEW = /githack|[?&]preview/.test(location.href);
  const ONLINE = !!(CFG.url && CFG.key) && !PREVIEW;
  const KEY = PREVIEW ? "kalbabahad.preview" : "kalbabahad.v2";
  const DAY = 864e5;
  // חזרה חכמה (לייטנר): קופסה 0 = צריך חזרה עכשיו, 1/2/3 = חזרה בעוד 1/3/7 ימים
  const GAP = [0, 1, 3, 7];
  let mem = { user: null, cards: {}, outbox: [], goal: 20 };
  let questions = [], history = [];
  try { const s = localStorage.getItem(KEY); if (s) mem = Object.assign(mem, JSON.parse(s)); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} };

  async function rpc(fn, args) {
    const r = await fetch(`${CFG.url}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: Object.assign({ apikey: CFG.key, "Content-Type": "application/json" },
        CFG.key.startsWith("sb_") ? {} : { Authorization: `Bearer ${CFG.key}` }),
      body: JSON.stringify(args)
    });
    const txt = await r.text();
    let data = null; try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) {
      const m = ((data && (data.message || data.hint)) || "").match(/bad_code|bad_name|bad_pin|wrong_pin|bad_user|bad_admin|bad_key/);
      const code = m ? m[0] : r.status === 404 ? "missing" : "network";
      const err = new Error(code); err.code = code; throw err;
    }
    return data;
  }

  const blank = () => ({ seen: 0, known: 0, unknown: 0, last: 0, box: 0, due: 0 });
  function apply(c, ok, t) {
    c = Object.assign(blank(), c);
    c.seen++; ok ? c.known++ : c.unknown++;
    c.box = ok ? Math.min(3, c.box + 1) : 0;
    c.due = t + GAP[c.box] * DAY; c.last = t;
    return c;
  }
  const norm = e => ({ kind: e.kind, question_id: e.question_id, ok: e.ok, ms: e.ms, score: e.score == null ? null : +e.score,
    meta: e.meta || {}, t: e.t || Date.parse(e.created_at) });

  let flushing = false;
  async function flush() {
    if (!ONLINE || !mem.user || flushing || !mem.outbox.length) return;
    flushing = true;
    const batch = mem.outbox.slice(0, 200);
    try {
      await rpc("app_log", { p_user: mem.user.id, p_token: mem.user.token, p_events: batch });
      mem.outbox = mem.outbox.slice(batch.length); save();
    } catch (e) {
      if (e.code === "bad_user") { mem.user = null; save(); location.reload(); }
    } finally { flushing = false; }
    if (mem.outbox.length) setTimeout(flush, 500);
  }
  setInterval(flush, 8000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  window.addEventListener("online", flush);

  function push(ev) {
    mem.outbox.push(ev); history.push(norm(ev));
    if (!ONLINE && mem.outbox.length > 3000) mem.outbox = mem.outbox.slice(-3000);
    save();
  }

  return {
    online: ONLINE,
    preview: PREVIEW,
    rpc,
    user: () => mem.user,
    questions: () => questions,
    history: () => history,

    async join({ code, name, pin, email }) {
      if (!ONLINE) {
        mem.user = { id: "demo", token: "", name, email };
      } else {
        const u = await rpc("app_join", { p_code: code, p_name: name, p_pin: pin, p_email: email || "" });
        mem.user = { id: u.id, token: u.token, name: u.name, email: u.email };
        mem.cards = {}; mem.outbox = [];
      }
      save();
      return mem.user;
    },

    // טעינת שאלות והיסטוריה מהשרת, ושחזור מצב החזרה החכמה מתוכה
    async load() {
      if (!ONLINE) {
        questions = window.QUESTIONS || [];
        history = mem.outbox.map(norm);
      } else {
        const a = { p_user: mem.user.id, p_token: mem.user.token };
        const [qs, evs] = await Promise.all([
          rpc("app_questions", a),
          rpc("app_my_history", a).catch(e => e.code === "missing" ? rpc("app_my_events", a) : Promise.reject(e))
        ]);
        questions = (qs || []).map(q => Object.assign(q, { wrong: Array.isArray(q.wrong) ? q.wrong : [] }));
        history = (evs || []).map(norm).concat(mem.outbox.map(norm));
      }
      const cards = {};
      for (const e of history) if (e.kind === "card" && e.question_id) cards[e.question_id] = apply(cards[e.question_id], e.ok, e.t);
      mem.cards = cards; save();
    },

    async logout() {
      for (let i = 0; i < 5 && ONLINE && mem.outbox.length; i++) { await flush(); if (mem.outbox.length) await new Promise(r => setTimeout(r, 400)); }
      mem = { user: null, cards: {}, outbox: [], goal: mem.goal }; questions = []; history = []; save();
    },
    card: id => mem.cards[id] || blank(),
    isKnown: id => (mem.cards[id] || {}).box > 0,
    isDue: id => { const c = mem.cards[id]; return !!c && c.due <= Date.now(); },
    answer(id, ok, ms) {
      const t = Date.now();
      mem.cards[id] = apply(mem.cards[id], ok, t);
      push({ kind: "card", question_id: id, ok, ms, t });
      if (mem.outbox.length >= 10) flush();
    },
    log(kind, data) { push(Object.assign({ kind, t: Date.now() }, data)); flush(); },
    goal: () => mem.goal || 20,
    setGoal(n) { mem.goal = n; save(); },
    flush
  };
})();
