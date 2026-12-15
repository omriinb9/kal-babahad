// שכבת שמירת נתונים. כרגע שומרת בדפדפן בלבד; בשלב המשתמשים תעבור גם ל-Supabase.
window.Store = (() => {
  const KEY = "kalbabahad.v1";
  let mem = { user: null, cards: {}, events: [] };
  try { const s = localStorage.getItem(KEY); if (s) mem = Object.assign(mem, JSON.parse(s)); } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} };

  return {
    user: () => mem.user,
    setUser(u) { mem.user = u; save(); },
    logout() { mem.user = null; save(); },
    // מצב כרטיס: seen, known, unknown, last, streak
    card: id => mem.cards[id] || { seen: 0, known: 0, unknown: 0, last: 0, streak: 0 },
    answer(id, ok, ms) {
      const c = Object.assign({}, this.card(id));
      c.seen++; ok ? c.known++ : c.unknown++;
      c.streak = ok ? c.streak + 1 : 0; c.last = Date.now();
      mem.cards[id] = c;
      mem.events.push({ t: Date.now(), kind: "card", id, ok, ms });
      if (mem.events.length > 3000) mem.events = mem.events.slice(-3000);
      save();
    },
    isKnown: id => (mem.cards[id] || {}).streak > 0,
    events: () => mem.events.slice(),
    reset() { mem.cards = {}; mem.events = []; save(); }
  };
})();
