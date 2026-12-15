// שכבת הנתונים: משתמשים, שאלות ותשובות נשמרים ב-Supabase.
// אם config.js ריק, האפליקציה רצה במצב הדגמה עם שאלות לדוגמה ושמירה בדפדפן בלבד.
window.Store = (() => {
  const CFG = window.KB_CONFIG || {};
  const ONLINE = !!(CFG.url && CFG.key);
  const KEY = "kalbabahad.v2";
  let mem = { user: null, cards: {}, outbox: [] };
  let questions = [];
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
      const m = ((data && (data.message || data.hint)) || "").match(/bad_code|bad_name|bad_pin|wrong_pin|bad_user|bad_admin/);
      const err = new Error(m ? m[0] : "network"); err.code = m ? m[0] : "network"; throw err;
    }
    return data;
  }

  const blank = () => ({ seen: 0, known: 0, unknown: 0, last: 0, streak: 0 });
  function apply(c, ok, t) {
    c = Object.assign(blank(), c);
    c.seen++; ok ? c.known++ : c.unknown++;
    c.streak = ok ? c.streak + 1 : 0; c.last = t;
    return c;
  }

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

  return {
    online: ONLINE,
    user: () => mem.user,
    questions: () => questions,

    // כניסה או הרשמה. מחזיר את המשתמש או זורק שגיאה עם code.
    async join({ code, name, pin, email, force }) {
      if (!ONLINE) {
        mem.user = { id: "demo", token: "", name, email };
      } else {
        const u = await rpc("app_join", { p_code: code, p_name: name, p_pin: pin, p_email: email || "", p_force: !!force });
        mem.user = { id: u.id, token: u.token, name: u.name, email: u.email };
        mem.cards = {}; mem.outbox = [];
      }
      save();
      return mem.user;
    },

    // טעינת שאלות והתקדמות מהשרת אחרי כניסה
    async load() {
      if (!ONLINE) { questions = window.QUESTIONS || []; return; }
      const [qs, evs] = await Promise.all([
        rpc("app_questions", { p_user: mem.user.id, p_token: mem.user.token }),
        rpc("app_my_events", { p_user: mem.user.id, p_token: mem.user.token })
      ]);
      questions = (qs || []).map(q => Object.assign(q, { wrong: Array.isArray(q.wrong) ? q.wrong : [] }));
      const cards = {};
      for (const e of evs || []) if (e.kind === "card" && e.question_id) cards[e.question_id] = apply(cards[e.question_id], e.ok, Date.parse(e.created_at));
      for (const e of mem.outbox) if (e.kind === "card") cards[e.question_id] = apply(cards[e.question_id], e.ok, e.t);
      mem.cards = cards; save();
    },

    async logout() {
      for (let i = 0; i < 5 && ONLINE && mem.outbox.length; i++) { await flush(); if (mem.outbox.length) await new Promise(r => setTimeout(r, 400)); }
      mem = { user: null, cards: {}, outbox: [] }; questions = []; save();
    },
    card: id => mem.cards[id] || blank(),
    isKnown: id => (mem.cards[id] || {}).streak > 0,
    answer(id, ok, ms) {
      const t = Date.now();
      mem.cards[id] = apply(mem.cards[id], ok, t);
      mem.outbox.push({ kind: "card", question_id: id, ok, ms, t });
      if (!ONLINE && mem.outbox.length > 2000) mem.outbox = mem.outbox.slice(-2000);
      save();
      if (mem.outbox.length >= 10) flush();
    },
    log(kind, data) { mem.outbox.push(Object.assign({ kind, t: Date.now() }, data)); save(); flush(); },
    flush
  };
})();
