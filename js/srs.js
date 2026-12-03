/* Progress storage and spaced repetition (a simplified SM-2 scheduler).
 * Everything lives in localStorage, so progress stays on this device.
 * Use Settings → Export to move it to another device. */
(function () {
  "use strict";
  var KEY = "sll.v1";
  var DAY = 86400000;
  var MASTERED_DAYS = 21; // a word counts as "mastered" once its review interval reaches 3 weeks

  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function blank() {
    return {
      version: 1,
      settings: {
        rate: 0.9, dailyGoal: 20, autoPlay: true, showRoman: true, theme: "auto", voices: {}, batch: 10,
        audio: "human", // "human": real recordings first, then device voice; "voice": device voice first
        ui: /^fr/i.test(navigator.language || "") ? "fr" : "en",
        onboarded: false
      },
      langs: {},
      streak: { last: "", count: 0 },
      daily: { date: today(), count: 0 },
      xp: 0,
      log: {} // "YYYY-MM-DD" -> number of reviews
    };
  }

  var state;
  try {
    state = JSON.parse(localStorage.getItem(KEY)) || blank();
  } catch (e) {
    state = blank();
  }
  var b = blank();
  state.settings = Object.assign(b.settings, state.settings || {});
  ["langs", "streak", "daily", "log"].forEach(function (k) { if (!state[k]) state[k] = b[k]; });
  if (!state.settings.onboarded && Object.keys(state.langs).length) state.settings.onboarded = true;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
  }

  function lang(code) {
    if (!state.langs[code]) state.langs[code] = { cards: {}, quizzes: [] };
    return state.langs[code];
  }

  function card(code, id) { return lang(code).cards[id] || null; }

  function touchDay() {
    var t = today();
    if (state.daily.date !== t) state.daily = { date: t, count: 0 };
    if (state.streak.last !== t) {
      var y = new Date(Date.now() - DAY);
      var ys = y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0");
      state.streak.count = state.streak.last === ys ? state.streak.count + 1 : 1;
      state.streak.last = t;
    }
    state.daily.count++;
    state.log[t] = (state.log[t] || 0) + 1;
  }

  /* grade: 0 = again, 1 = hard, 2 = good, 3 = easy */
  function grade(code, id, g) {
    var c = lang(code).cards[id] || { reps: 0, ease: 2.5, ivl: 0, due: 0, lapses: 0, first: Date.now() };
    if (g === 0) {
      c.lapses++;
      c.reps = 0;
      c.ivl = 0;
      c.ease = Math.max(1.3, c.ease - 0.2);
      c.due = Date.now() + 60 * 1000; // see it again in this session
    } else {
      c.reps++;
      if (c.reps === 1) c.ivl = g === 3 ? 3 : 1;
      else if (c.reps === 2) c.ivl = g === 1 ? 2 : g === 3 ? 7 : 4;
      else c.ivl = Math.round(c.ivl * (g === 1 ? 1.2 : g === 3 ? c.ease * 1.3 : c.ease));
      c.ease = Math.max(1.3, c.ease + (g === 1 ? -0.15 : g === 3 ? 0.15 : 0));
      c.due = Date.now() + c.ivl * DAY;
    }
    c.last = Date.now();
    lang(code).cards[id] = c;
    state.xp += g === 0 ? 1 : 5;
    touchDay();
    save();
    return c;
  }

  function status(c) {
    if (!c) return "new";
    if (c.ivl >= MASTERED_DAYS) return "mastered";
    return "learning";
  }

  function counts(code, total) {
    var cards = lang(code).cards, n = { learning: 0, mastered: 0, due: 0 };
    var now = Date.now();
    Object.keys(cards).forEach(function (id) {
      var c = cards[id];
      n[status(c)]++;
      if (c.due <= now) n.due++;
    });
    n.seen = n.learning + n.mastered;
    n.new = total - n.seen;
    return n;
  }

  function dueIds(code) {
    var cards = lang(code).cards, now = Date.now();
    return Object.keys(cards)
      .filter(function (id) { return cards[id].due <= now; })
      .sort(function (a, b) { return cards[a].due - cards[b].due; })
      .map(Number);
  }

  /* Words the learner already knows (from the placement test): scheduled for spaced-out reviews. */
  function markKnown(code, ids) {
    var cards = lang(code).cards, now = Date.now();
    ids.forEach(function (id) {
      if (cards[id]) return;
      var ivl = 4 + Math.floor(Math.random() * 17);
      cards[id] = { reps: 2, ease: 2.5, ivl: ivl, due: now + (2 + Math.floor(Math.random() * ivl)) * DAY, lapses: 0, first: now, placed: true };
    });
    save();
  }

  function recordQuiz(code, q) {
    var l = lang(code);
    l.quizzes.push(q);
    if (l.quizzes.length > 200) l.quizzes.shift();
    state.xp += q.correct * 2;
    save();
  }

  window.SRS = {
    state: function () { return state; },
    save: save,
    lang: lang,
    card: card,
    grade: grade,
    status: status,
    counts: counts,
    dueIds: dueIds,
    recordQuiz: recordQuiz,
    markKnown: markKnown,
    today: today,
    exportJSON: function () { return JSON.stringify(state, null, 1); },
    importJSON: function (txt) {
      var s = JSON.parse(txt);
      if (!s || !s.langs || !s.settings) throw new Error("This file is not a progress backup.");
      state = s;
      save();
    },
    reset: function (code) {
      if (code) delete state.langs[code];
      else { var keep = state.settings; state = blank(); state.settings = keep; }
      save();
    }
  };
})();
