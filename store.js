// שכבת הנתונים: חשבונות (Supabase Auth), שאלות ותשובות.
// במצב בדיקה או הדגמה (בלי config.js, או בקישור בדיקה) הכול רץ על מסד מקומי בדפדפן בלבד, ושום דבר לא נכתב למסד האמיתי.
window.Store = (() => {
  const CFG = window.KB_CONFIG || {};
  const PREVIEW = /githack|[?&]preview/.test(location.href);
  const ONLINE = !!(CFG.url && CFG.key) && !PREVIEW;
  const KEY = PREVIEW ? "kalbabahad.preview" : "kalbabahad.v3";
  const SKEY = "kalbabahad.session";
  const DAY = 864e5;
  // חזרה חכמה (לייטנר): קופסה 0 = צריך חזרה עכשיו, 1/2/3 = חזרה בעוד 1/3/7 ימים
  const GAP = [0, 1, 3, 7];
  let mem = { user: null, cards: {}, outbox: [], goal: 20 };
  let questions = [], history = [], sess = null, authEvent = null;
  try { const s = localStorage.getItem(KEY); if (s) mem = Object.assign(mem, JSON.parse(s)); } catch (e) {}
  try { sess = JSON.parse(localStorage.getItem(SKEY)); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} };
  const saveSess = () => { try { sess ? localStorage.setItem(SKEY, JSON.stringify(sess)) : localStorage.removeItem(SKEY); } catch (e) {} };
  const fail = (code) => { const e = new Error(code); e.code = code; return e; };

  /* ---------- שרת אמיתי ---------- */
  const CODES = /bad_code_format|code_taken|bad_code|bad_name|bad_role|bad_user|bad_class|bad_question|bad_confirm|forbidden|no_class|no_profile|already_in_class|not_signed_in|too_many/;
  const baseHeaders = tok => ({ apikey: CFG.key, "Content-Type": "application/json", Authorization: `Bearer ${tok || CFG.key}` });

  async function authReq(path, body, { method = "POST", token } = {}) {
    let r;
    try { r = await fetch(`${CFG.url}/auth/v1/${path}`, { method, headers: baseHeaders(token), body: body ? JSON.stringify(body) : undefined }); }
    catch (e) { throw fail("network"); }
    const txt = await r.text(); let d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) {
      const c = (d && (d.error_code || d.code)) + "", m = ((d && (d.msg || d.message || d.error_description)) || "").toLowerCase();
      throw fail(
        /user_already_exists|email_exists/.test(c) || /already registered|already been registered/.test(m) ? "email_taken" :
        /invalid_credentials/.test(c) || /invalid login/.test(m) ? "bad_login" :
        /email_not_confirmed/.test(c) || /not confirmed/.test(m) ? "unconfirmed" :
        /weak_password/.test(c) || /password should/.test(m) ? "weak_password" :
        /rate_limit/.test(c) || r.status === 429 ? "rate" :
        /database error saving new user/.test(m) ? "bad_code" :
        /validation_failed|invalid.*email/.test(c + m) ? "bad_email" : "network");
    }
    return d;
  }
  function setSession(d) {
    sess = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000 };
    saveSess();
  }
  async function freshToken() {
    if (!sess) throw fail("not_signed_in");
    if (sess.expires_at - Date.now() > 60e3) return sess.access_token;
    try { setSession(await authReq("token?grant_type=refresh_token", { refresh_token: sess.refresh_token })); }
    catch (e) { if (e.code === "network" && sess.expires_at > Date.now()) return sess.access_token; sess = null; saveSess(); throw fail("not_signed_in"); }
    return sess.access_token;
  }
  async function remote(fn, args, anon) {
    const tok = anon ? null : await freshToken();
    let r;
    try { r = await fetch(`${CFG.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: baseHeaders(tok), body: JSON.stringify(args || {}) }); }
    catch (e) { throw fail("network"); }
    const txt = await r.text(); let d = null; try { d = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) {
      const m = ((d && (d.message || d.hint)) || "").match(CODES);
      if (r.status === 401) { sess = null; saveSess(); throw fail("not_signed_in"); }
      throw fail(m ? m[0] : r.status === 404 ? "missing" : "network");
    }
    return d;
  }

  /* ---------- מסד מקומי (בדיקה והדגמה) ---------- */
  const MKEY = PREVIEW ? "kalbabahad.mockdb.preview" : "kalbabahad.mockdb";
  let db = null;
  const uid = () => "u" + Math.random().toString(36).slice(2, 10);
  function seed() {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const qs = (window.QUESTIONS || []).map((q, i) => Object.assign({}, q, { id: q.id || "q" + (i + 1), active: true, published: true, sort: i + 1 }));
    const d = { users: [], classes: [], commanders: [], events: [], questions: qs, session: null };
    const A = { id: "cA", name: "פלוגה א׳ (דוגמה)", join_code: "AAA111", created_at: Date.now() - 30 * DAY, active: true };
    const B = { id: "cB", name: "פלוגה ב׳ (דוגמה)", join_code: "BBB222", created_at: Date.now() - 20 * DAY, active: true };
    d.classes.push(A, B);
    const mk = (name, email, role, cls) => { const u = { id: uid(), name, email, pw: "123456", role, class_id: cls, created_at: Date.now() - 25 * DAY, last_seen: Date.now() - rnd() * 3 * DAY }; d.users.push(u); return u; };
    mk("מנהל על לדוגמה", "admin@demo.test", "super", null);
    const cm = mk("מפקד פלוגה א׳", "cmd@demo.test", "commander", null); d.commanders.push({ class_id: "cA", user_id: cm.id });
    const names = ["נועה כהן", "יונתן לוי", "מאיה מזרחי", "איתי ביטון", "שירה פרידמן", "דניאל אברהם", "תמר שפירא", "עידו חדד", "ליאור גולן", "רוני אלון"];
    names.forEach((n, i) => {
      const u = mk(n, `trainee${i + 1}@demo.test`, "trainee", i < 7 ? "cA" : "cB");
      const skill = 0.45 + rnd() * 0.5, days = 3 + Math.floor(rnd() * 12);
      for (let k = 0; k < days; k++) {
        const t0 = Date.now() - (days - k) * DAY * 1.1 + rnd() * 6e5;
        const cnt = 5 + Math.floor(rnd() * 16);
        for (let j = 0; j < cnt && qs.length; j++) {
          const q = qs[Math.floor(rnd() * qs.length)];
          d.events.push({ user_id: u.id, kind: rnd() < .6 ? "card" : "quiz", question_id: q.id, ok: rnd() < skill, ms: 2000 + Math.floor(rnd() * 9000), score: null, meta: {}, created_at: t0 + j * 20000 });
        }
        if (rnd() < .5) { const sc = Math.round((skill * 100 + (rnd() - .5) * 20)); d.events.push({ user_id: u.id, kind: "quiz_done", question_id: null, ok: null, ms: null, score: Math.max(0, Math.min(100, sc)), meta: { right: Math.round(sc / 10), total: 10 }, created_at: t0 + 9e5 }); }
      }
    });
    // חניך שענה על מעט שאלות והצליח בכולן: להדגמת הציון המותאם בהשוואה
    const few = mk("אורי (3 תשובות)", "few@demo.test", "trainee", "cA");
    qs.slice(0, 3).forEach((q, j) => d.events.push({ user_id: few.id, kind: "quiz", question_id: q.id, ok: true, ms: 4000, score: null, meta: {}, created_at: Date.now() - DAY + j * 20000 }));
    return d;
  }
  function loadDb() {
    if (db) return db;
    try { db = JSON.parse(localStorage.getItem(MKEY)); } catch (e) {}
    if (!db || !db.users) db = seed();
    return db;
  }
  const saveDb = () => { try { localStorage.setItem(MKEY, JSON.stringify(db)); } catch (e) {} };
  const iso = t => new Date(t).toISOString();
  const code6 = () => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let c; do { c = ""; for (let i = 0; i < 6; i++) c += a[Math.floor(Math.random() * a.length)]; } while (loadDb().classes.some(x => x.join_code === c)); return c; };

  function mock(fn, a) {
    const D = loadDb(), me = D.session && D.users.find(u => u.id === D.session);
    const need = (...roles) => { if (!me) throw fail("not_signed_in"); if (!roles.includes(me.role)) throw fail("forbidden"); };
    const learner = () => { if (!me) throw fail("not_signed_in"); if (me.role === "trainee" && !me.class_id) throw fail("no_class"); };
    const can = cid => me && cid && (me.role === "super" || (me.role === "commander" && D.commanders.some(c => c.class_id === cid && c.user_id === me.id)));
    const cls = id => D.classes.find(c => c.id === id);
    const out = x => { saveDb(); return x; };
    const cleanName = (n, max) => { n = String(n || "").trim().slice(0, max); if (n.length < 2) throw fail("bad_name"); return n; };
    switch (fn) {
      case "class_lookup": { const c = D.classes.find(c => c.join_code === String(a.p_code || "").trim().toUpperCase() && c.active); return c ? { id: c.id, name: c.name } : null; }
      case "app_me": { if (!me) throw fail("not_signed_in"); me.last_seen = Date.now(); const c = cls(me.class_id);
        return out({ id: me.id, name: me.name, email: me.email, role: me.role, class: c ? { id: c.id, name: c.name } : null }); }
      case "app_set_name": if (!me) throw fail("not_signed_in"); me.name = cleanName(a.p_name, 80); return out(me.name);
      case "app_join_class": { if (!me) throw fail("not_signed_in"); const c = D.classes.find(c => c.join_code === String(a.p_code || "").trim().toUpperCase() && c.active);
        if (!c) throw fail("bad_code"); if (me.role !== "trainee") throw fail("forbidden"); if (me.class_id) throw fail("already_in_class");
        me.class_id = c.id; return out({ id: c.id, name: c.name }); }
      case "app_questions": learner(); return D.questions.filter(q => q.active && q.published).sort((x, y) => x.sort - y.sort);
      case "app_log": { learner(); (a.p_events || []).forEach(e => D.events.push({ user_id: me.id, kind: e.kind, question_id: e.question_id || null, ok: e.ok == null ? null : e.ok, ms: e.ms || null, score: e.score == null ? null : e.score, meta: e.meta || {}, created_at: e.t || Date.now() })); return out(a.p_events.length); }
      case "app_my_history": learner(); return D.events.filter(e => e.user_id === me.id).sort((x, y) => x.created_at - y.created_at).map(e => Object.assign({}, e, { created_at: iso(e.created_at) }));
      case "cmd_classes": need("commander", "super");
        return D.classes.filter(c => c.active && (me.role === "super" || can(c.id))).map(c => ({ id: c.id, name: c.name, join_code: c.join_code, created_at: iso(c.created_at),
          members: D.users.filter(u => u.class_id === c.id && u.role === "trainee").length,
          commanders: D.commanders.filter(k => k.class_id === c.id).map(k => D.users.find(u => u.id === k.user_id)).filter(Boolean).map(u => ({ id: u.id, name: u.name, email: u.email })) }));
      case "cmd_create_class": { need("commander", "super"); const c = { id: "c" + uid(), name: cleanName(a.p_name, 60), join_code: code6(), created_at: Date.now(), active: true };
        D.classes.push(c); D.commanders.push({ class_id: c.id, user_id: me.id }); return out({ id: c.id, name: c.name, join_code: c.join_code }); }
      case "cmd_rename_class": if (!can(a.p_class)) throw fail("forbidden"); cls(a.p_class).name = cleanName(a.p_name, 60); return out(null);
      case "cmd_set_code": { if (me.role !== "super") throw fail("forbidden"); const c = String(a.p_code || "").trim().toUpperCase(); if (!/^[A-Z0-9]{4,12}$/.test(c)) throw fail("bad_code_format");
        if (D.classes.some(x => x.join_code === c && x.id !== a.p_class)) throw fail("code_taken"); cls(a.p_class).join_code = c; return out(c); }
      case "cmd_new_code": if (!can(a.p_class)) throw fail("forbidden"); cls(a.p_class).join_code = code6(); return out(cls(a.p_class).join_code);
      case "cmd_class_data": { if (!can(a.p_class)) throw fail("forbidden");
        const us = D.users.filter(u => u.class_id === a.p_class && u.role === "trainee"), ids = new Set(us.map(u => u.id));
        return { users: us.map(u => ({ id: u.id, name: u.name, email: u.email, created_at: iso(u.created_at), last_seen: iso(u.last_seen) })),
          events: D.events.filter(e => ids.has(e.user_id)).sort((x, y) => x.created_at - y.created_at).map(e => Object.assign({}, e, { created_at: iso(e.created_at) })),
          questions: D.questions.filter(q => q.active && q.published).map(q => ({ id: q.id, num: q.num, topic: q.topic, subtopic: q.subtopic, q: q.q, a: q.a, sort: q.sort })) }; }
      case "cmd_remove_member": { const t = D.users.find(u => u.id === a.p_user); if (!t || t.role !== "trainee") throw fail("bad_user");
        if (!can(t.class_id)) throw fail("forbidden"); t.class_id = null; return out(null); }
      case "adm_people": { need("super"); const q = String(a.p_q || "").trim().toLowerCase();
        return D.users.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)).sort((x, y) => (x.role === "trainee") - (y.role === "trainee") || y.created_at - x.created_at).slice(0, 100)
          .map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role, class_name: (cls(u.class_id) || {}).name || null, created_at: iso(u.created_at) })); }
      case "adm_set_role": { need("super"); const t = D.users.find(u => u.id === a.p_user); if (!t) throw fail("bad_user"); if (t.role === "super") throw fail("forbidden");
        if (a.p_role === "commander") { if (t.class_id && !D.commanders.some(k => k.user_id === t.id && k.class_id === t.class_id)) D.commanders.push({ class_id: t.class_id, user_id: t.id }); t.role = "commander"; t.class_id = null; }
        else if (a.p_role === "trainee") { D.commanders = D.commanders.filter(k => k.user_id !== t.id); t.role = "trainee"; t.class_id = null; } else throw fail("bad_role");
        return out(null); }
      case "adm_add_commander": { need("super"); const t = D.users.find(u => u.id === a.p_user); if (!t || t.role === "trainee") throw fail("bad_user"); if (!cls(a.p_class)) throw fail("bad_class");
        if (!D.commanders.some(k => k.user_id === t.id && k.class_id === a.p_class)) D.commanders.push({ class_id: a.p_class, user_id: t.id }); return out(null); }
      case "adm_remove_commander": need("super"); D.commanders = D.commanders.filter(k => !(k.user_id === a.p_user && k.class_id === a.p_class)); return out(null);
      case "cmd_delete_members": case "cmd_reset_class": {
        if (!can(a.p_class)) throw fail("forbidden");
        const c = cls(a.p_class), t = String(a.p_confirm || "").trim().toLowerCase();
        if (fn === "cmd_reset_class" && (!t || (t !== c.name.trim().toLowerCase() && t !== c.join_code.toLowerCase()))) throw fail("bad_confirm");
        const members = D.users.filter(u => u.class_id === c.id && u.role === "trainee");
        const drop = ids => { D.users = D.users.filter(u => !ids.has(u.id)); D.events = D.events.filter(e => !ids.has(e.user_id)); };
        if (fn === "cmd_delete_members") { const want = new Set(a.p_users || []), ids = new Set(members.filter(u => want.has(u.id)).map(u => u.id)); drop(ids); return out(ids.size); }
        const ids = new Set(members.map(u => u.id));
        if (a.p_action === "reset") { D.events = D.events.filter(e => !ids.has(e.user_id)); return out({ members: ids.size, action: "reset" }); }
        if (a.p_action === "delete") { drop(ids); D.classes = D.classes.filter(x => x.id !== c.id); D.commanders = D.commanders.filter(k => k.class_id !== c.id); return out({ members: ids.size, action: "delete" }); }
        throw fail("bad_user"); }
      case "adm_questions": need("super"); return D.questions.filter(q => q.active).sort((x, y) => x.sort - y.sort);
      case "adm_save_question": { need("super"); const r = a.p_row || {}; const w = Array.isArray(r.wrong) ? r.wrong : [];
        const co = !!r.card_only;
        if (String(r.q || "").trim().length < 2 || !String(r.a || "").trim() || (!co && !w.length)) throw fail("bad_question");
        const f = { topic: String(r.topic || "").trim() || "כללי", subtopic: String(r.subtopic || "").trim(), q: r.q.trim(), a: String(r.a).trim(), wrong: co ? [] : w, card_only: co, exp: String(r.exp || "").trim(), hint: String(r.hint || "").trim(), level: r.level || null, in_cards: co || r.in_cards !== false, card_q: String(r.card_q || "").trim() || null, card_a: String(r.card_a || "").trim() || null };
        if (r.id) { const q = D.questions.find(x => x.id === r.id); if (!q) throw fail("bad_question"); Object.assign(q, f); return out({ id: q.id }); }
        const q = Object.assign({ id: "q-" + uid(), active: true, published: false, sort: Math.max(0, ...D.questions.map(x => x.sort)) + 1 }, f); D.questions.push(q); return out({ id: q.id }); }
      case "adm_set_published": need("super"); (D.questions.find(q => q.id === a.p_id) || {}).published = !!a.p_pub; return out(null);
      case "adm_delete_question": need("super"); (D.questions.find(q => q.id === a.p_id) || {}).active = false; return out(null);
    }
    throw fail("missing");
  }
  const mockAuth = {
    signUp({ name, email, password, code }) {
      const D = loadDb(); email = email.trim().toLowerCase();
      const c = D.classes.find(c => c.join_code === code.trim().toUpperCase() && c.active);
      if (!c) throw fail("bad_code");
      if (D.users.some(u => u.email === email)) throw fail("email_taken");
      const u = { id: uid(), name: name.trim(), email, pw: password, role: "trainee", class_id: c.id, created_at: Date.now(), last_seen: Date.now() };
      D.users.push(u); D.session = u.id; saveDb();
    },
    signIn({ email, password }) {
      const D = loadDb(), u = D.users.find(u => u.email === email.trim().toLowerCase());
      if (!u || u.pw !== password) throw fail("bad_login");
      D.session = u.id; saveDb();
    },
    signOut() { const D = loadDb(); D.session = null; saveDb(); }
  };

  /* ---------- חזרה חכמה ---------- */
  const blank = () => ({ seen: 0, known: 0, unknown: 0, last: 0, box: 0, due: 0 });
  function apply(c, ok, t) {
    c = Object.assign(blank(), c);
    c.seen++; ok ? c.known++ : c.unknown++;
    c.box = ok ? Math.min(3, c.box + 1) : 0;
    c.due = t + GAP[c.box] * DAY; c.last = t;
    return c;
  }
  const norm = e => ({ kind: e.kind, question_id: e.question_id, ok: e.ok, ms: e.ms, score: e.score == null ? null : +e.score,
    meta: e.meta || {}, t: e.t || (typeof e.created_at === "number" ? e.created_at : Date.parse(e.created_at)) });

  const call = (fn, args, anon) => ONLINE ? remote(fn, args, anon) : Promise.resolve().then(() => mock(fn, args || {}));

  let flushing = false;
  async function flush() {
    if (!mem.user || flushing || !mem.outbox.length) return;
    flushing = true;
    const batch = mem.outbox.slice(0, 200);
    try {
      await call("app_log", { p_events: batch });
      mem.outbox = mem.outbox.slice(batch.length); save();
    } catch (e) {
      if (e.code === "not_signed_in") { mem.user = null; save(); location.reload(); }
      else if (e.code === "no_class" || e.code === "no_profile") { mem.outbox = []; save(); }
    } finally { flushing = false; }
    if (mem.outbox.length) setTimeout(flush, 500);
  }
  setInterval(flush, 8000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  window.addEventListener("online", flush);

  function push(ev) {
    mem.outbox.push(ev); history.push(norm(ev));
    save();
  }

  function setUser(u) {
    if (mem.user && mem.user.id !== u.id) { mem.cards = {}; mem.outbox = []; }
    mem.user = u; save(); return u;
  }

  // קישורי אימייל (אימות הרשמה, איפוס סיסמה) חוזרים לאתר עם הפרטים אחרי ה־#
  if (ONLINE && /access_token=|error_code=|error_description=/.test(location.hash)) {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get("access_token")) {
      setSession({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_in: +p.get("expires_in") || 3600 });
      authEvent = { type: p.get("type") === "recovery" ? "recovery" : "signup" };
    } else authEvent = { type: "error", code: p.get("error_code") || "" };
    history_clear();
  }
  function history_clear() { try { window.history.replaceState(null, "", location.pathname + location.search); } catch (e) {} }

  return {
    online: ONLINE,
    preview: PREVIEW,
    mock: !ONLINE,
    rpc: (fn, args) => call(fn, args),
    user: () => mem.user,
    questions: () => questions,
    history: () => history,
    takeAuthEvent() { const e = authEvent; authEvent = null; return e; },
    hasSession: () => ONLINE ? !!sess : !!(loadDb().session),

    // טוען את הפרופיל של מי שמחובר. מחזיר null אם אין חיבור פעיל.
    async restore() {
      if (!this.hasSession()) { mem.user = null; save(); return null; }
      try { return setUser(await call("app_me")); }
      catch (e) { if (e.code === "not_signed_in" || e.code === "no_profile") { mem.user = null; save(); return null; } throw e; }
    },

    async classLookup(code) { return call("class_lookup", { p_code: code }, true); },

    // הרשמה: מחזיר { user } אם נכנסנו מיד, או { confirm: true } אם צריך לאשר אימייל קודם
    async signUp({ name, email, password, code }) {
      email = email.trim();
      if (!ONLINE) { mockAuth.signUp({ name, email, password, code }); return { user: setUser(await call("app_me")) }; }
      if (!(await this.classLookup(code))) throw fail("bad_code");
      const d = await authReq("signup", { email, password, data: { full_name: name.trim(), class_code: code.trim().toUpperCase() } });
      if (d && d.access_token) { setSession(d); return { user: setUser(await call("app_me")) }; }
      if (d && d.user && Array.isArray(d.user.identities) && !d.user.identities.length) throw fail("email_taken");
      if (d && Array.isArray(d.identities) && !d.identities.length) throw fail("email_taken");
      return { confirm: true };
    },
    async signIn({ email, password }) {
      if (!ONLINE) mockAuth.signIn({ email, password });
      else setSession(await authReq("token?grant_type=password", { email: email.trim(), password }));
      try { return setUser(await call("app_me")); }
      catch (e) { if (e.code === "no_profile") throw fail("bad_login"); throw e; }
    },
    async forgot(email) {
      if (!ONLINE) return;
      await authReq(`recover?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { email: email.trim() });
    },
    async setPassword(password) {
      if (!ONLINE) return;
      await authReq("user", { password }, { method: "PUT", token: await freshToken() });
    },
    async setName(name) { const n = await call("app_set_name", { p_name: name }); mem.user = Object.assign({}, mem.user, { name: n }); save(); return n; },
    async joinClass(code) { await call("app_join_class", { p_code: code }); return this.restore(); },

    // טעינת שאלות והיסטוריה מהשרת, ושחזור מצב החזרה החכמה מתוכן
    async load() {
      const [qs, evs] = await Promise.all([call("app_questions"), call("app_my_history")]);
      questions = (qs || []).map(q => Object.assign({}, q, { wrong: Array.isArray(q.wrong) ? q.wrong : [] }));
      history = (evs || []).map(norm).concat(mem.outbox.map(norm));
      const cards = {};
      for (const e of history) if (e.kind === "card" && e.question_id) cards[e.question_id] = apply(cards[e.question_id], e.ok, e.t);
      mem.cards = cards; save();
    },

    async logout() {
      for (let i = 0; i < 5 && mem.outbox.length; i++) { await flush(); if (mem.outbox.length) await new Promise(r => setTimeout(r, 400)); }
      if (!ONLINE) mockAuth.signOut();
      else if (sess) { try { await authReq("logout", null, { token: sess.access_token }); } catch (e) {} sess = null; saveSess(); }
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
