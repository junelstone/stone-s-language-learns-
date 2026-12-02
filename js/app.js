/* Stone's Language Learns: views and routing. Plain JavaScript, no build step. */
(function () {
  "use strict";

  var LANGS = {
    zh: { code: "zh", name: "Chinese", native: "中文", flag: "🇨🇳", tts: "zh-CN", roman: "Pinyin", hello: "你好", accent: "#e11d48" },
    ja: { code: "ja", name: "Japanese", native: "日本語", flag: "🇯🇵", tts: "ja-JP", roman: "Rōmaji", hello: "こんにちは", accent: "#db2777" },
    ru: { code: "ru", name: "Russian", native: "Русский", flag: "🇷🇺", tts: "ru-RU", roman: "Translit", hello: "Привет", accent: "#2563eb" }
  };
  var LESSON_SIZE = 20;
  var data = {}; // code -> {meta, words, byId}
  var app = document.getElementById("app");
  var keyHandler = null;

  /* ---------------------------------------------------------- helpers */
  function h(html) { var t = document.createElement("template"); t.innerHTML = html.trim(); return t.content; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
  function settings() { return SRS.state().settings; }
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function render(html) {
    keyHandler = null;
    app.innerHTML = "";
    app.appendChild(typeof html === "string" ? h(html) : html);
    window.scrollTo(0, 0);
    updateStreak();
  }
  function updateStreak() {
    var s = SRS.state();
    document.querySelector("#streak b").textContent = s.streak.last === SRS.today() || isYesterday(s.streak.last) ? s.streak.count : 0;
  }
  function isYesterday(d) {
    var y = new Date(Date.now() - 86400000);
    return d === y.getFullYear() + "-" + String(y.getMonth() + 1).padStart(2, "0") + "-" + String(y.getDate()).padStart(2, "0");
  }
  document.addEventListener("keydown", function (e) {
    if (keyHandler && !/input|select|textarea/i.test(e.target.tagName)) keyHandler(e);
  });

  function loadLang(code) {
    if (data[code]) return Promise.resolve(data[code]);
    return fetch("data/" + code + ".json").then(function (r) { return r.json(); }).then(function (d) {
      d.byId = {};
      d.words.forEach(function (w) { d.byId[w.id] = w; });
      // Japanese: words written with the same kanji but different readings are spoken from the kana.
      if (code === "ja") {
        var cnt = {};
        d.words.forEach(function (w) { cnt[w.w] = (cnt[w.w] || 0) + 1; });
        d.words.forEach(function (w) { w.dup = cnt[w.w] > 1; });
      }
      data[code] = d;
      return d;
    });
  }

  /* What the speech engine should read for a word. */
  function sayText(code, w) {
    var t = w.w.replace(/[～~]/g, "");
    if (code === "ja" && w.k && (w.dup || t.length === 1)) t = w.k.split(/[;；]/)[0].replace(/[～~]/g, "");
    return t.trim();
  }
  function play(code, w, slow) {
    return Speech.speak(code, LANGS[code].tts, w.id, sayText(code, w), slow ? { rate: 0.6 } : null);
  }

  /* Pinyin with tone colours. */
  var TONES = [/[āēīōūǖ]/, /[áéíóúǘ]/, /[ǎěǐǒǔǚ]/, /[àèìòùǜ]/];
  function pinyinHTML(p) {
    return p.split(/(\s+)/).map(function (syl) {
      if (/^\s+$/.test(syl)) return " ";
      var t = 5;
      for (var i = 0; i < 4; i++) if (TONES[i].test(syl)) { t = i + 1; break; }
      return '<span class="tone' + t + '">' + esc(syl) + "</span>";
    }).join("");
  }
  function romanHTML(code, w) {
    return code === "zh" ? pinyinHTML(w.r) : esc(w.r);
  }
  function headword(code, w) {
    if (code === "ru") return esc(w.s || w.w);
    return esc(w.w);
  }
  function subline(code, w) {
    var bits = [];
    if (code === "ja" && w.k) bits.push('<span class="kana">' + esc(w.k) + "</span>");
    if (code === "zh" && w.t) bits.push('<span class="trad" title="Traditional">' + esc(w.t) + "</span>");
    return bits.join(" ");
  }
  function tagline(code, w) {
    var t = [];
    if (w.lv) t.push(w.lv);
    if (w.p && code === "ru") t.push(w.p);
    if (w.pair) t.push("pair: " + w.pair);
    return t.map(function (x) { return '<span class="chip">' + esc(x) + "</span>"; }).join("");
  }

  function progressBar(n, total, big) {
    var m = pct(n.mastered, total), l = pct(n.learning, total);
    return '<div class="bar' + (big ? " bar-big" : "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + n.seen + '" aria-label="' + n.seen + " of " + total + ' words studied">' +
      '<span class="bar-mastered" style="width:' + m + '%"></span><span class="bar-learning" style="width:' + l + '%"></span></div>';
  }

  function voiceWarning(code) {
    if (!Speech.supported) return '<div class="notice">Your browser has no speech engine, so audio is off. Try Chrome, Edge or Safari.</div>';
    if (!Speech.hasVoice(LANGS[code].tts)) {
      return '<div class="notice">No ' + LANGS[code].name + ' voice was found on this device yet. ' +
        'On Windows add it in <b>Settings → Time &amp; language → Speech</b>; on iPhone/Mac in <b>Settings → Accessibility → Spoken Content → Voices</b>; on Android in <b>Text-to-speech settings</b>. ' +
        'Microsoft Edge and Chrome include natural online voices.</div>';
    }
    return "";
  }

  /* ---------------------------------------------------------- views */
  function viewHome() {
    var s = SRS.state();
    var goal = s.settings.dailyGoal, done = s.daily.date === SRS.today() ? s.daily.count : 0;
    var cards = Object.keys(LANGS).map(function (code) {
      var L = LANGS[code];
      var n = SRS.counts(code, 2000);
      return '<a class="lang-card" href="#/' + code + '" style="--accent:' + L.accent + '">' +
        '<div class="lang-top"><span class="flag" aria-hidden="true">' + L.flag + '</span><div><h2>' + L.name + '</h2><p class="native">' + L.native + " · " + L.hello + "</p></div></div>" +
        progressBar(n, 2000) +
        '<div class="lang-meta"><span><b>' + n.seen + "</b> / 2000 words</span>" + (n.due ? '<span class="due">' + n.due + " to review</span>" : "<span>" + n.mastered + " mastered</span>") + "</div></a>";
    }).join("");
    render(
      '<section class="hero"><h1>Learn the 2,000 words that matter most</h1>' +
      "<p>Native-sounding audio, spaced repetition that remembers what you forget, and quick tests to check yourself.</p>" +
      '<div class="goal"><div class="goal-label"><span>Today\'s goal</span><b>' + Math.min(done, goal) + " / " + goal + "</b></div>" +
      '<div class="bar"><span class="bar-mastered" style="width:' + pct(Math.min(done, goal), goal) + '%"></span></div></div></section>' +
      '<section class="lang-grid">' + cards + "</section>" +
      '<section class="tips"><h3>How it works</h3><ol>' +
      "<li><b>Learn</b> 10 new words at a time, in order of how often they are used.</li>" +
      "<li><b>Review</b> when words are due. Words you know come back less often; tricky ones come back sooner.</li>" +
      "<li><b>Test</b> yourself with meaning, reverse, listening and spelling quizzes.</li></ol></section>"
    );
  }

  function viewLang(code) {
    var L = LANGS[code], d = data[code];
    var n = SRS.counts(code, d.words.length);
    var lessons = Math.ceil(d.words.length / LESSON_SIZE), grid = "";
    for (var i = 0; i < lessons; i++) {
      var seen = 0, mast = 0;
      for (var j = i * LESSON_SIZE; j < Math.min((i + 1) * LESSON_SIZE, d.words.length); j++) {
        var st = SRS.status(SRS.card(code, d.words[j].id));
        if (st !== "new") seen++;
        if (st === "mastered") mast++;
      }
      var cls = mast === LESSON_SIZE ? "done" : seen === LESSON_SIZE ? "seen" : seen ? "started" : "";
      grid += '<a class="lesson ' + cls + '" href="#/' + code + "/lesson/" + (i + 1) + '" title="Words ' + (i * LESSON_SIZE + 1) + "–" + ((i + 1) * LESSON_SIZE) + '">' +
        "<span>" + (i + 1) + '</span><i style="height:' + pct(seen, LESSON_SIZE) + '%"></i></a>';
    }
    render(
      '<div class="crumbs"><a href="#/">← All languages</a></div>' +
      '<section class="lang-head" style="--accent:' + L.accent + '"><div class="lang-top"><span class="flag big" aria-hidden="true">' + L.flag + "</span><div><h1>" + L.name + '</h1><p class="native">' + L.native + "</p></div></div>" +
      progressBar(n, d.words.length, true) +
      '<div class="stat-row"><div><b>' + n.seen + '</b><span>studied</span></div><div><b>' + n.learning + '</b><span>learning</span></div><div><b>' + n.mastered + '</b><span>mastered</span></div><div><b>' + n.due + '</b><span>due now</span></div></div></section>' +
      voiceWarning(code) +
      '<section class="actions">' +
      '<a class="action primary" href="#/' + code + '/learn"><span class="ic">✨</span><b>Learn new words</b><small>Next ' + settings().batch + " most frequent</small></a>" +
      '<a class="action' + (n.due ? " attention" : "") + '" href="#/' + code + '/review"><span class="ic">🔁</span><b>Review</b><small>' + (n.due ? n.due + " words due" : "Nothing due right now") + "</small></a>" +
      '<a class="action" href="#/' + code + '/test"><span class="ic">📝</span><b>Take a test</b><small>4 quiz types</small></a>' +
      '<a class="action" href="#/' + code + '/words"><span class="ic">📖</span><b>Word list</b><small>Search all 2,000</small></a></section>' +
      '<section><h3>Lessons <small class="muted">(20 words each, most frequent first)</small></h3><div class="lesson-grid">' + grid + "</div>" +
      '<p class="muted small legend"><i class="lg started"></i> started <i class="lg seen"></i> all studied <i class="lg done"></i> mastered</p></section>' +
      '<p class="muted small">Source: ' + esc(d.meta.source) + "</p>"
    );
  }

  /* ---- Flashcard session (learn new words, lesson words or due reviews) */
  function session(code, ids, mode, title) {
    var d = data[code], L = LANGS[code];
    if (!ids.length) {
      render('<div class="crumbs"><a href="#/' + code + '">← ' + L.name + '</a></div><section class="empty"><div class="big-emoji">🎉</div><h2>' +
        (mode === "review" ? "All caught up!" : "Nothing new here") + "</h2><p>" +
        (mode === "review" ? "No words are due for review. Learn some new words or take a test." : "You have studied every word in this set.") +
        '</p><a class="btn primary" href="#/' + code + '">Back to ' + L.name + "</a></section>");
      return;
    }
    var queue = ids.slice(), i = 0, revealed = false, results = { again: 0, ok: 0 }, total = ids.length;
    var learnedIds = [];

    function show() {
      if (!queue.length) return finish();
      var w = d.byId[queue[0]];
      var isNew = !SRS.card(code, w.id);
      revealed = isNew && mode !== "review"; // new words are shown fully the first time
      var done = Math.min(learnedIds.length, total - 1);
      render(
        '<div class="crumbs"><a href="#/' + code + '">← ' + L.name + "</a><span>" + esc(title) + "</span></div>" +
        '<div class="bar thin"><span class="bar-mastered" style="width:' + pct(done, total) + '%"></span></div>' +
        '<p class="counter">' + (done + 1) + " / " + total + (isNew ? ' <span class="chip new">new word</span>' : "") + "</p>" +
        '<article class="flash' + (revealed ? " revealed" : "") + '" id="flash" style="--accent:' + L.accent + '">' +
        '<div class="flash-word lang-' + code + '">' + headword(code, w) + "</div>" +
        '<div class="flash-sub">' + subline(code, w) + "</div>" +
        '<div class="audio-row"><button class="round" id="say" aria-label="Play pronunciation" title="Play (P)">🔊</button><button class="round small" id="slow" aria-label="Play slowly" title="Slow">🐢</button></div>' +
        '<div class="flash-back">' +
        (settings().showRoman ? '<div class="roman">' + romanHTML(code, w) + "</div>" : "") +
        '<div class="meaning">' + esc(w.m) + "</div>" +
        '<div class="tags">' + tagline(code, w) + "</div></div>" +
        "</article>" +
        '<div class="controls" id="controls"></div>' +
        '<p class="muted small center kbd-hint">Keys: <kbd>Space</kbd> show · <kbd>1</kbd>–<kbd>4</kbd> grade · <kbd>P</kbd> play</p>'
      );
      document.getElementById("say").onclick = function () { play(code, w); };
      document.getElementById("slow").onclick = function () { play(code, w, true); };
      if (settings().autoPlay) play(code, w);
      controls(w, isNew);
      keyHandler = function (e) {
        if (e.key === "p" || e.key === "P") { play(code, w); return; }
        if (!revealed && (e.key === " " || e.key === "Enter")) { e.preventDefault(); reveal(w, isNew); return; }
        if (revealed && "1234".indexOf(e.key) >= 0) { gradeIt(w, Number(e.key) - 1); return; }
        if (revealed && (e.key === " " || e.key === "Enter")) { e.preventDefault(); gradeIt(w, 2); }
      };
    }

    function controls(w, isNew) {
      var c = document.getElementById("controls");
      if (!revealed) {
        c.innerHTML = '<button class="btn primary wide" id="reveal">Show answer</button>';
        document.getElementById("reveal").onclick = function () { reveal(w, isNew); };
        document.getElementById("flash").onclick = function (e) { if (e.target.closest("button")) return; reveal(w, isNew); };
        return;
      }
      if (isNew && mode !== "review") {
        c.innerHTML = '<div class="grade-row two"><button class="btn again" data-g="0">Still learning</button><button class="btn good" data-g="2">Got it</button></div>';
      } else {
        c.innerHTML = '<div class="grade-row"><button class="btn again" data-g="0">Again<small>1</small></button><button class="btn hard" data-g="1">Hard<small>2</small></button>' +
          '<button class="btn good" data-g="2">Good<small>3</small></button><button class="btn easy" data-g="3">Easy<small>4</small></button></div>';
      }
      Array.prototype.forEach.call(c.querySelectorAll("[data-g]"), function (b) {
        b.onclick = function () { gradeIt(w, Number(b.dataset.g)); };
      });
    }

    function reveal(w, isNew) {
      if (revealed) return;
      revealed = true;
      document.getElementById("flash").classList.add("revealed");
      controls(w, isNew);
    }

    function gradeIt(w, g) {
      SRS.grade(code, w.id, g);
      queue.shift();
      if (g === 0) { results.again++; queue.splice(Math.min(queue.length, 3), 0, w.id); } // show again soon
      else { results.ok++; if (learnedIds.indexOf(w.id) < 0) learnedIds.push(w.id); }
      show();
    }

    function finish() {
      var after = mode === "review" || learnedIds.length < 4 ? "" :
        '<a class="btn primary" href="#/' + code + "/test/quick/" + learnedIds.join(",") + '">Quick check on these words</a>';
      render(
        '<section class="empty"><div class="big-emoji">🌟</div><h2>Session complete</h2>' +
        "<p>You went through <b>" + total + "</b> words" + (results.again ? " and practised <b>" + results.again + "</b> tricky ones again" : "") + ". Nice work!</p>" +
        '<div class="btn-row">' + after + '<a class="btn" href="#/' + code + '">Back to ' + L.name + "</a></div></section>"
      );
    }
    show();
  }

  function nextNew(code, n) {
    var out = [], words = data[code].words;
    for (var i = 0; i < words.length && out.length < n; i++) if (!SRS.card(code, words[i].id)) out.push(words[i].id);
    return out;
  }

  /* ---- Tests */
  var QUIZ_TYPES = {
    meaning: { label: "Word → meaning", icon: "🔤", desc: "See the word, choose its meaning." },
    reverse: { label: "Meaning → word", icon: "🔁", desc: "See the meaning, choose the word." },
    listen: { label: "Listening", icon: "🎧", desc: "Hear the word, choose what it means." },
    roman: { label: "Reading", icon: "🗣️", desc: "See the word, choose the right pronunciation." }
  };

  function viewTestSetup(code) {
    var L = LANGS[code], d = data[code];
    var n = SRS.counts(code, d.words.length);
    var lessons = Math.ceil(d.words.length / LESSON_SIZE), opts = "";
    for (var i = 1; i <= lessons; i++) opts += '<option value="L' + i + '">Lesson ' + i + " (words " + ((i - 1) * LESSON_SIZE + 1) + "–" + i * LESSON_SIZE + ")</option>";
    var history = SRS.lang(code).quizzes.slice(-5).reverse().map(function (q) {
      return "<li><span>" + new Date(q.at).toLocaleDateString() + " · " + esc(QUIZ_TYPES[q.type] ? QUIZ_TYPES[q.type].label : q.type) + "</span><b>" + q.correct + "/" + q.total + "</b></li>";
    }).join("");
    render(
      '<div class="crumbs"><a href="#/' + code + '">← ' + L.name + "</a><span>Test</span></div>" +
      "<h1>Test yourself</h1>" +
      '<form id="tf" class="test-form">' +
      '<fieldset><legend>Quiz type</legend><div class="type-grid">' +
      Object.keys(QUIZ_TYPES).map(function (k, idx) {
        var t = QUIZ_TYPES[k];
        return '<label class="type"><input type="radio" name="type" value="' + k + '"' + (idx === 0 ? " checked" : "") + '><span class="ic">' + t.icon + "</span><b>" + t.label + "</b><small>" + t.desc + "</small></label>";
      }).join("") + '<label class="type"><input type="radio" name="type" value="mixed"><span class="ic">🎲</span><b>Mixed</b><small>A bit of everything.</small></label></div></fieldset>' +
      '<div class="form-row"><label>Words<select name="scope">' +
      '<option value="studied"' + (n.seen >= 4 ? " selected" : "") + ">Words I've studied (" + n.seen + ")</option>" +
      '<option value="top100"' + (n.seen < 4 ? " selected" : "") + '>Top 100 words</option><option value="top500">Top 500 words</option><option value="all">All 2,000 words (placement check)</option>' +
      opts + "</select></label>" +
      '<label>Questions<select name="count"><option>10</option><option selected>20</option><option>30</option><option>50</option></select></label></div>' +
      '<button class="btn primary wide" type="submit">Start test</button></form>' +
      (history ? '<section><h3>Recent results</h3><ul class="history">' + history + "</ul></section>" : "")
    );
    document.getElementById("tf").onsubmit = function (e) {
      e.preventDefault();
      var f = new FormData(e.target);
      location.hash = "#/" + code + "/test/" + f.get("type") + "/" + f.get("scope") + "/" + f.get("count");
    };
  }

  function scopeIds(code, scope) {
    var words = data[code].words;
    if (scope === "studied") return words.filter(function (w) { return SRS.card(code, w.id); }).map(function (w) { return w.id; });
    if (scope === "top100") return words.slice(0, 100).map(function (w) { return w.id; });
    if (scope === "top500") return words.slice(0, 500).map(function (w) { return w.id; });
    if (scope === "all") return words.map(function (w) { return w.id; });
    if (/^L\d+$/.test(scope)) { var l = Number(scope.slice(1)) - 1; return words.slice(l * LESSON_SIZE, (l + 1) * LESSON_SIZE).map(function (w) { return w.id; }); }
    return scope.split(",").map(Number).filter(function (id) { return data[code].byId[id]; });
  }

  function distractors(code, w, field, n) {
    var words = data[code].words, idx = w.id - 1, out = [], seen = {};
    seen[w[field]] = true;
    // prefer words of similar frequency so the options are of similar difficulty
    var pool = shuffle(words.slice(Math.max(0, idx - 150), Math.min(words.length, idx + 150)));
    pool = pool.concat(shuffle(words).slice(0, 50));
    for (var i = 0; i < pool.length && out.length < n; i++) {
      var c = pool[i];
      if (seen[c[field]] || c.w === w.w) continue;
      seen[c[field]] = true;
      out.push(c);
    }
    return out;
  }

  function runQuiz(code, type, scope, count) {
    var L = LANGS[code], d = data[code];
    var pool = scopeIds(code, scope);
    if (pool.length < 4) {
      toast("Study at least 4 words first, or test the top 100.");
      pool = scopeIds(code, "top100");
      scope = "top100";
    }
    count = Math.min(Number(count) || 20, pool.length);
    var picks = shuffle(pool).slice(0, count);
    var types = Object.keys(QUIZ_TYPES);
    var qs = picks.map(function (id) {
      var w = d.byId[id];
      var t = type === "mixed" ? types[Math.floor(Math.random() * types.length)] : type;
      if (t === "listen" && !Speech.supported) t = "meaning";
      var field = t === "roman" ? "r" : t === "reverse" ? "w" : "m";
      var opts = shuffle([w].concat(distractors(code, w, field, 3)));
      return { w: w, t: t, opts: opts };
    });
    var i = 0, correct = 0, wrong = [], answered = false;

    function q() {
      if (i >= qs.length) return done();
      answered = false;
      var Q = qs[i], w = Q.w;
      var prompt;
      if (Q.t === "meaning" || Q.t === "roman") {
        prompt = '<div class="q-word lang-' + code + '">' + headword(code, w) + '</div><div class="flash-sub">' + (Q.t === "meaning" ? subline(code, w) : "") + "</div>";
      } else if (Q.t === "reverse") {
        prompt = '<div class="q-meaning">' + esc(w.m) + "</div>";
      } else {
        prompt = '<button class="round huge" id="qsay" aria-label="Play the word">🔊</button><p class="muted">Listen, then pick the meaning</p>';
      }
      var optHTML = Q.opts.map(function (o, k) {
        var label = Q.t === "reverse" ? '<span class="lang-' + code + '">' + headword(code, o) + "</span>" : Q.t === "roman" ? romanHTML(code, o) : esc(o.m);
        return '<button class="opt" data-k="' + k + '"><kbd>' + (k + 1) + "</kbd>" + label + "</button>";
      }).join("");
      render(
        '<div class="crumbs"><a href="#/' + code + '/test">← Test</a><span>' + esc(QUIZ_TYPES[Q.t].label) + "</span></div>" +
        '<div class="bar thin"><span class="bar-mastered" style="width:' + pct(i, qs.length) + '%"></span></div>' +
        '<p class="counter">Question ' + (i + 1) + " / " + qs.length + ' · <span class="score">✓ ' + correct + "</span></p>" +
        '<article class="quiz" style="--accent:' + L.accent + '"><div class="q-prompt">' + prompt + "</div>" +
        '<div class="opts' + (Q.t === "reverse" ? " opts-big" : "") + '">' + optHTML + '</div><div id="feedback" class="feedback"></div></article>'
      );
      var say = document.getElementById("qsay");
      if (say) { say.onclick = function () { play(code, w); }; play(code, w); }
      Array.prototype.forEach.call(document.querySelectorAll(".opt"), function (b) {
        b.onclick = function () { answer(Number(b.dataset.k)); };
      });
      keyHandler = function (e) {
        if (!answered && "1234".indexOf(e.key) >= 0) answer(Number(e.key) - 1);
        else if (answered && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); i++; q(); }
        else if (e.key === "p" || e.key === "P") play(code, w);
      };
    }

    function answer(k) {
      if (answered) return;
      answered = true;
      var Q = qs[i], w = Q.w, ok = Q.opts[k] === w;
      if (ok) correct++; else wrong.push(w);
      // Feed the result into spaced repetition for words already being studied.
      if (SRS.card(code, w.id)) SRS.grade(code, w.id, ok ? 2 : 0);
      var btns = document.querySelectorAll(".opt");
      Array.prototype.forEach.call(btns, function (b, idx) {
        b.disabled = true;
        if (Q.opts[idx] === w) b.classList.add("right");
        else if (idx === k) b.classList.add("wrong");
      });
      var fb = document.getElementById("feedback");
      fb.innerHTML = '<div class="fb ' + (ok ? "ok" : "no") + '"><b>' + (ok ? "Correct!" : "Not quite.") + '</b> <span class="lang-' + code + '">' + headword(code, w) + "</span> · " +
        romanHTML(code, w) + " · " + esc(w.m) + '</div><button class="btn primary wide" id="next">' + (i + 1 < qs.length ? "Next" : "See results") + "</button>";
      document.getElementById("next").onclick = function () { i++; q(); };
      document.getElementById("next").focus();
      play(code, w);
    }

    function done() {
      SRS.recordQuiz(code, { at: Date.now(), type: type, scope: scope, correct: correct, total: qs.length });
      var p = pct(correct, qs.length);
      var msg = p >= 90 ? "Outstanding!" : p >= 75 ? "Great job!" : p >= 50 ? "Good effort, keep going!" : "Keep practising, you'll get there!";
      var wl = wrong.map(function (w) {
        return '<li><button class="round small" data-id="' + w.id + '" aria-label="Play">🔊</button><span class="lang-' + code + '">' + headword(code, w) + "</span><span class='muted'>" + romanHTML(code, w) + "</span><span>" + esc(w.m) + "</span></li>";
      }).join("");
      var notStudied = wrong.filter(function (w) { return !SRS.card(code, w.id); }).map(function (w) { return w.id; });
      render(
        '<section class="empty"><div class="ring" style="--p:' + p + '"><span>' + p + '%</span></div><h2>' + msg + "</h2><p>You got <b>" + correct + "</b> of <b>" + qs.length + "</b> right.</p>" +
        '<div class="btn-row"><a class="btn primary" href="#/' + code + "/test/" + type + "/" + scope + "/" + qs.length + '?again=' + Date.now() + '">Try again</a>' +
        (notStudied.length ? '<a class="btn" href="#/' + code + "/study/" + notStudied.join(",") + '">Study the ones I missed</a>' : "") +
        '<a class="btn" href="#/' + code + '">Back to ' + L.name + "</a></div></section>" +
        (wl ? '<section><h3>Words to practise</h3><ul class="wordlist">' + wl + "</ul></section>" : "")
      );
      Array.prototype.forEach.call(document.querySelectorAll("[data-id]"), function (b) {
        b.onclick = function () { play(code, d.byId[Number(b.dataset.id)]); };
      });
    }
    q();
  }

  /* ---- Word list */
  function viewWords(code) {
    var L = LANGS[code], d = data[code];
    render(
      '<div class="crumbs"><a href="#/' + code + '">← ' + L.name + "</a><span>Word list</span></div>" +
      '<div class="list-tools"><input id="q" type="search" placeholder="Search ' + L.name + ', ' + L.roman.toLowerCase() + ' or English…" aria-label="Search words">' +
      '<select id="f" aria-label="Filter"><option value="">All words</option><option value="new">New</option><option value="learning">Learning</option><option value="mastered">Mastered</option></select></div>' +
      '<p class="muted small" id="cnt"></p><ul class="wordlist" id="wl"></ul><button class="btn wide" id="more" hidden>Show more</button>'
    );
    var limit = 100, input = document.getElementById("q"), filt = document.getElementById("f");
    function norm(s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
    function draw() {
      var q = norm(input.value.trim()), f = filt.value;
      var list = d.words.filter(function (w) {
        if (f && SRS.status(SRS.card(code, w.id)) !== f) return false;
        if (!q) return true;
        return norm(w.w).indexOf(q) >= 0 || norm(w.r).replace(/\s/g, "").indexOf(q.replace(/\s/g, "")) >= 0 || norm(w.m).indexOf(q) >= 0 || (w.k && w.k.indexOf(q) >= 0);
      });
      document.getElementById("cnt").textContent = list.length + " words";
      document.getElementById("wl").innerHTML = list.slice(0, limit).map(function (w) {
        var st = SRS.status(SRS.card(code, w.id));
        return '<li><span class="rank">' + w.id + '</span><button class="round small" data-id="' + w.id + '" aria-label="Play">🔊</button>' +
          '<span class="lang-' + code + ' lw">' + headword(code, w) + (w.k ? ' <small class="kana">' + esc(w.k) + "</small>" : "") + "</span>" +
          '<span class="muted">' + romanHTML(code, w) + "</span><span>" + esc(w.m) + '</span><i class="dot ' + st + '" title="' + st + '"></i></li>';
      }).join("");
      document.getElementById("more").hidden = list.length <= limit;
    }
    input.oninput = function () { limit = 100; draw(); };
    filt.onchange = function () { limit = 100; draw(); };
    document.getElementById("more").onclick = function () { limit += 200; draw(); };
    document.getElementById("wl").onclick = function (e) {
      var b = e.target.closest("[data-id]");
      if (b) play(code, d.byId[Number(b.dataset.id)]);
    };
    draw();
  }

  /* ---- Progress */
  function viewStats() {
    var s = SRS.state();
    var days = [], max = 1;
    for (var i = 27; i >= 0; i--) {
      var dt = new Date(Date.now() - i * 86400000);
      var key = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
      var v = s.log[key] || 0;
      max = Math.max(max, v);
      days.push({ d: dt, v: v });
    }
    var chart = days.map(function (x) {
      return '<span class="col" title="' + x.d.toLocaleDateString() + ": " + x.v + ' reviews"><i style="height:' + Math.max(2, pct(x.v, max)) + '%"></i></span>';
    }).join("");
    var langs = Object.keys(LANGS).map(function (code) {
      var L = LANGS[code], n = SRS.counts(code, 2000), qz = SRS.lang(code).quizzes;
      var avg = qz.length ? pct(qz.reduce(function (a, q) { return a + q.correct; }, 0), qz.reduce(function (a, q) { return a + q.total; }, 0)) : null;
      return '<div class="stat-card" style="--accent:' + L.accent + '"><h3>' + L.flag + " " + L.name + "</h3>" + progressBar(n, 2000) +
        "<p><b>" + n.seen + "</b> studied · <b>" + n.mastered + "</b> mastered · <b>" + n.due + "</b> due</p>" +
        "<p>Tests taken: <b>" + qz.length + "</b>" + (avg !== null ? " · average score <b>" + avg + "%</b>" : "") + "</p></div>";
    }).join("");
    render(
      "<h1>Your progress</h1>" +
      '<div class="stat-row big"><div><b>' + s.streak.count + '</b><span>day streak</span></div><div><b>' + s.xp + '</b><span>XP</span></div><div><b>' +
      Object.keys(s.log).reduce(function (a, k) { return a + s.log[k]; }, 0) + "</b><span>reviews</span></div></div>" +
      '<section><h3>Last 4 weeks</h3><div class="chart">' + chart + "</div></section>" +
      '<section class="stat-grid">' + langs + "</section>" +
      '<p class="muted small">A word counts as <b>mastered</b> once you have recalled it well enough that its next review is 3+ weeks away.</p>'
    );
  }

  /* ---- Settings */
  function viewSettings() {
    var st = settings();
    function voiceSelect(code) {
      var tag = LANGS[code].tts, list = Speech.voicesFor(tag), cur = Speech.pick(tag);
      if (!list.length) return '<p class="muted small">No ' + LANGS[code].name + " voice installed on this device.</p>";
      return '<div class="voice-row"><select data-tag="' + tag + '" aria-label="' + LANGS[code].name + ' voice">' + list.map(function (v) {
        return '<option value="' + esc(v.voiceURI) + '"' + (cur && cur.voiceURI === v.voiceURI ? " selected" : "") + ">" + esc(v.name) + (Speech.isNatural(v) ? " ★" : "") + "</option>";
      }).join("") + '</select><button class="btn small" data-test="' + code + '">▶ Test</button></div>';
    }
    render(
      "<h1>Settings</h1>" +
      '<section class="card"><h3>Voices</h3><p class="muted small">★ marks natural (neural) voices. The best available voice is chosen automatically; you can change it here. Microsoft Edge offers the most natural free voices on desktop.</p>' +
      Object.keys(LANGS).map(function (c) { return '<div class="setting"><label>' + LANGS[c].flag + " " + LANGS[c].name + "</label>" + voiceSelect(c) + "</div>"; }).join("") +
      '<div class="setting"><label for="rate">Speaking speed <b id="rateV">' + st.rate + '×</b></label><input type="range" id="rate" min="0.5" max="1.2" step="0.05" value="' + st.rate + '"></div>' +
      '<div class="setting check"><label><input type="checkbox" id="auto"' + (st.autoPlay ? " checked" : "") + "> Play audio automatically on flashcards</label></div></section>" +
      '<section class="card"><h3>Study</h3>' +
      '<div class="setting"><label for="goal">Daily goal (cards)</label><select id="goal">' + [10, 20, 30, 50, 100].map(function (g) { return "<option" + (g === st.dailyGoal ? " selected" : "") + ">" + g + "</option>"; }).join("") + "</select></div>" +
      '<div class="setting"><label for="batch">New words per session</label><select id="batch">' + [5, 10, 15, 20].map(function (g) { return "<option" + (g === st.batch ? " selected" : "") + ">" + g + "</option>"; }).join("") + "</select></div>" +
      '<div class="setting check"><label><input type="checkbox" id="roman"' + (st.showRoman ? " checked" : "") + "> Show pinyin / rōmaji / transliteration</label></div>" +
      '<div class="setting"><label for="theme">Theme</label><select id="theme"><option value="auto">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></div></section>' +
      '<section class="card"><h3>Your data</h3><p class="muted small">Progress is saved in this browser only. Export a backup to move it to another device.</p>' +
      '<div class="btn-row"><button class="btn" id="exp">⬇ Export progress</button><label class="btn">⬆ Import<input type="file" id="imp" accept="application/json" hidden></label><button class="btn danger" id="reset">Reset all progress</button></div></section>'
    );
    document.getElementById("theme").value = st.theme;
    Array.prototype.forEach.call(document.querySelectorAll("select[data-tag]"), function (sel) {
      sel.onchange = function () { st.voices[sel.dataset.tag] = sel.value; SRS.save(); };
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-test]"), function (b) {
      b.onclick = function () {
        var c = b.dataset.test;
        Speech.speak(c, LANGS[c].tts, null, LANGS[c].hello);
      };
    });
    var rate = document.getElementById("rate");
    rate.oninput = function () { st.rate = Number(rate.value); document.getElementById("rateV").textContent = st.rate + "×"; SRS.save(); };
    document.getElementById("auto").onchange = function (e) { st.autoPlay = e.target.checked; SRS.save(); };
    document.getElementById("roman").onchange = function (e) { st.showRoman = e.target.checked; SRS.save(); };
    document.getElementById("goal").onchange = function (e) { st.dailyGoal = Number(e.target.value); SRS.save(); };
    document.getElementById("batch").onchange = function (e) { st.batch = Number(e.target.value); SRS.save(); };
    document.getElementById("theme").onchange = function (e) { st.theme = e.target.value; SRS.save(); applyTheme(); };
    document.getElementById("exp").onclick = function () {
      var blob = new Blob([SRS.exportJSON()], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "language-progress-" + SRS.today() + ".json";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    document.getElementById("imp").onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      f.text().then(function (t) {
        try { SRS.importJSON(t); toast("Progress imported."); route(); } catch (err) { toast(err.message); }
      });
    };
    var armed = false;
    document.getElementById("reset").onclick = function (e) {
      if (!armed) { armed = true; e.target.textContent = "Click again to confirm"; setTimeout(function () { armed = false; e.target.textContent = "Reset all progress"; }, 4000); return; }
      SRS.reset(); toast("Progress reset."); route();
    };
  }

  function viewAbout() {
    render(
      "<h1>About &amp; credits</h1>" +
      '<section class="card prose"><p>Stone\'s Language Learns teaches the 2,000 most useful words in each language, ordered by how often they appear in real use.</p>' +
      "<h3>Word lists</h3><ul>" +
      '<li><b>Chinese:</b> HSK 1–6 vocabulary from <a href="https://github.com/drkameleon/complete-hsk-vocabulary" target="_blank" rel="noopener">Complete HSK Vocabulary</a> (MIT), ranked by word frequency. Definitions come from CC-CEDICT (CC-BY-SA 4.0).</li>' +
      '<li><b>Japanese:</b> JLPT N5–N3 vocabulary from <a href="https://github.com/jamsinclair/open-anki-jlpt-decks" target="_blank" rel="noopener">open-anki-jlpt-decks</a> (MIT, originally by Jonathan Waller, tanos.co.uk, CC-BY), ordered by level and then by frequency.</li>' +
      '<li><b>Russian:</b> dictionary data from <a href="https://en.openrussian.org" target="_blank" rel="noopener">OpenRussian.org</a> (CC-BY-SA 4.0), ranked by frequency across all inflected forms.</li>' +
      '<li><b>Frequency:</b> OpenSubtitles counts from <a href="https://github.com/hermitdave/FrequencyWords" target="_blank" rel="noopener">hermitdave/FrequencyWords</a> (CC-BY-SA 4.0).</li></ul>' +
      "<h3>Audio</h3><p>Pronunciation uses the most natural voice your device offers (neural voices in Edge, Chrome, Safari, iOS and Android). Recorded audio files placed in <code>audio/&lt;language&gt;/</code> are played automatically instead.</p>" +
      "<h3>Privacy</h3><p>No account and no tracking. Your progress stays in this browser.</p></section>"
    );
  }

  /* ---------------------------------------------------------- router */
  function applyTheme() {
    var t = settings().theme;
    if (t === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
  }

  function route() {
    var parts = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
    var code = parts[0];
    if (!code) return viewHome();
    if (code === "stats") return viewStats();
    if (code === "settings") return viewSettings();
    if (code === "about") return viewAbout();
    if (!LANGS[code]) return viewHome();
    app.innerHTML = '<p class="loading">Loading ' + LANGS[code].name + "…</p>";
    loadLang(code).then(function (d) {
      var sub = parts[1];
      if (!sub) return viewLang(code);
      if (sub === "learn") return session(code, nextNew(code, settings().batch), "learn", "Learn new words");
      if (sub === "review") return session(code, SRS.dueIds(code).slice(0, 50), "review", "Review");
      if (sub === "lesson") {
        var l = Math.max(1, Number(parts[2]) || 1) - 1;
        var ids = d.words.slice(l * LESSON_SIZE, (l + 1) * LESSON_SIZE).map(function (w) { return w.id; });
        var fresh = ids.filter(function (id) { return !SRS.card(code, id); });
        return session(code, fresh.length ? fresh : ids, fresh.length ? "learn" : "practice", "Lesson " + (l + 1));
      }
      if (sub === "study") return session(code, scopeIds(code, parts[2] || ""), "learn", "Study missed words");
      if (sub === "words") return viewWords(code);
      if (sub === "test") {
        if (parts[2] === "quick") return runQuiz(code, "mixed", parts[3] || "studied", 10);
        if (parts[2]) return runQuiz(code, parts[2], parts[3] || "studied", parts[4] || 20);
        return viewTestSetup(code);
      }
      viewLang(code);
    }).catch(function (e) {
      render('<section class="empty"><h2>Could not load the word list</h2><p>' + esc(e.message) + '</p><a class="btn" href="#/">Home</a></section>');
    });
  }

  applyTheme();
  window.addEventListener("hashchange", route);
  Speech.onVoices(function () { if (/settings/.test(location.hash)) viewSettings(); });
  route();

  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
