/* Stone's Language Learns: screens and routing. Plain JavaScript, no build step. */
(function () {
  "use strict";

  var LANGS = {
    zh: { code: "zh", native: "中文", flag: "🇨🇳", tts: "zh-CN", roman: "pinyin", hello: "你好", accent: "#e11d48" },
    ja: { code: "ja", native: "日本語", flag: "🇯🇵", tts: "ja-JP", roman: "rōmaji", hello: "こんにちは", accent: "#db2777" },
    ru: { code: "ru", native: "Русский", flag: "🇷🇺", tts: "ru-RU", roman: "translit", hello: "Привет", accent: "#2563eb" }
  };
  function lname(code) { return t("lang_" + code); }
  /* Language name inside a sentence (French writes it in lower case: "en russe"). */
  function lsent(code) { var n = lname(code); return SRS.state().settings.ui === "fr" ? n.toLowerCase() : n; }
  var LESSON_SIZE = 20;
  var data = {};
  var app = document.getElementById("app");
  var keyHandler = null;
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  /* ---------------------------------------------------------- helpers */
  function h(html) { var tp = document.createElement("template"); tp.innerHTML = html.trim(); return tp.content; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function pct(a, b) { return b ? Math.round((a / b) * 100) : 0; }
  function settings() { return SRS.state().settings; }
  function $(id) { return document.getElementById(id); }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  function toast(msg) {
    var el = $("toast");
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 3200);
  }
  function render(html) {
    keyHandler = null;
    app.innerHTML = "";
    app.appendChild(typeof html === "string" ? h(html) : html);
    window.scrollTo(0, 0);
    chrome();
  }
  function dayKey(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  /* Header, footer and other text outside the main view. */
  function chrome() {
    var s = SRS.state();
    var alive = s.streak.last === SRS.today() || s.streak.last === dayKey(new Date(Date.now() - 86400000));
    $("streak").querySelector("b").textContent = alive ? s.streak.count : 0;
    $("nav-progress").textContent = t("progress");
    $("nav-settings").textContent = t("settings");
    $("install-label").textContent = t("install");
    $("footer-text").textContent = t("footer");
    $("footer-about").textContent = t("about");
    document.documentElement.lang = settings().ui;
  }
  document.addEventListener("keydown", function (e) {
    if (keyHandler && !/input|select|textarea/i.test(e.target.tagName)) keyHandler(e);
  });

  function loadLang(code) {
    if (data[code]) return Promise.resolve(data[code]);
    return fetch("data/" + code + ".json").then(function (r) { return r.json(); }).then(function (d) {
      d.byId = {};
      d.words.forEach(function (w) { d.byId[w.id] = w; });
      if (code === "ja") {
        var cnt = {};
        d.words.forEach(function (w) { cnt[w.w] = (cnt[w.w] || 0) + 1; });
        d.words.forEach(function (w) { w.dup = cnt[w.w] > 1; });
      }
      d.starter = (d.meta.starter || []).filter(function (id) { return d.byId[id]; });
      data[code] = d;
      return d;
    });
  }

  function sayText(code, w) {
    var s = w.w.replace(/[～~]/g, "");
    if (code === "ja" && w.k && (w.dup || s.length === 1)) s = w.k.split(/[;；]/)[0].replace(/[～~]/g, "");
    return s.trim();
  }

  /* Play a word and show where the audio came from in the element with id "src" (if present). */
  function play(code, w, slow) {
    var el = $("src");
    if (el && Speech.hasRecording(code, w) === undefined && settings().audio !== "voice") el.innerHTML = '<span class="muted">' + t("src_loading") + "</span>";
    return Speech.speak(code, LANGS[code].tts, w, sayText(code, w), { slow: slow }).then(function (res) {
      var el2 = $("src");
      if (el2 && el2.dataset.id === String(w.id)) el2.innerHTML = sourceHTML(res);
      return res;
    });
  }
  function sourceHTML(res) {
    if (res.source === "human") {
      return '<a class="src human" href="https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(res.file || "") + '" target="_blank" rel="noopener">🎙️ ' +
        esc(t("src_human", { by: res.credit ? " · " + res.credit : "" })) + "</a>";
    }
    if (res.source === "voice") return '<span class="src">🔈 ' + t("src_voice") + "</span>";
    if (res.source === "file") return '<span class="src">🎙️ ' + t("src_file") + "</span>";
    return '<span class="src none">🔇 ' + t("src_none") + ' <a href="#/help/audio">' + t("how_fix") + "</a></span>";
  }

  var TONES = [/[āēīōūǖ]/, /[áéíóúǘ]/, /[ǎěǐǒǔǚ]/, /[àèìòùǜ]/];
  function pinyinHTML(p) {
    return p.split(/(\s+)/).map(function (syl) {
      if (/^\s+$/.test(syl)) return " ";
      var tone = 5;
      for (var i = 0; i < 4; i++) if (TONES[i].test(syl)) { tone = i + 1; break; }
      return '<span class="tone' + tone + '">' + esc(syl) + "</span>";
    }).join("");
  }
  function romanHTML(code, w) { return code === "zh" ? pinyinHTML(w.r) : esc(w.r); }
  function headword(code, w) { return esc(code === "ru" ? (w.s || w.w) : w.w); }
  function subline(code, w) {
    var bits = [];
    if (code === "ja" && w.k) bits.push('<span class="kana">' + esc(w.k) + "</span>");
    if (code === "zh" && w.t) bits.push('<span class="trad" title="Traditional">' + esc(w.t) + "</span>");
    return bits.join(" ");
  }
  function tagline(code, w) {
    var tg = [];
    if (w.lv) tg.push(w.lv);
    if (w.p && code === "ru") tg.push(w.p);
    if (w.pair) tg.push("↔ " + w.pair);
    return tg.map(function (x) { return '<span class="chip">' + esc(x) + "</span>"; }).join("");
  }
  function progressBar(n, total, big) {
    return '<div class="bar' + (big ? " bar-big" : "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + n.seen + '">' +
      '<span class="bar-mastered" style="width:' + pct(n.mastered, total) + '%"></span><span class="bar-learning" style="width:' + pct(n.learning, total) + '%"></span></div>';
  }
  function voiceNotice(code) {
    if (!Speech.supported) return '<div class="notice">' + t("no_speech") + "</div>";
    if (!Speech.hasVoice(LANGS[code].tts)) return '<div class="notice">' + t("no_voice", { lang: lsent(code) }) + "</div>";
    return "";
  }
  function spinner(label) { return '<div class="loading"><span class="spin" aria-hidden="true"></span>' + esc(label) + "</div>"; }

  /* ---------------------------------------------------------- welcome + placement */
  function viewWelcome(step, code) {
    var st = settings();
    if (!step) {
      render(
        '<section class="welcome"><div class="brand-mark big" aria-hidden="true">石</div><h1>' + t("w_title") + "</h1>" +
        '<div class="seg" role="group" aria-label="' + t("w_ui") + '"><button data-ui="en" class="' + (st.ui === "en" ? "on" : "") + '">English</button><button data-ui="fr" class="' + (st.ui === "fr" ? "on" : "") + '">Français</button></div>' +
        "<h3>" + t("w_which") + '</h3><div class="lang-grid">' +
        Object.keys(LANGS).map(function (c) {
          var L = LANGS[c];
          return '<a class="lang-card" href="#/welcome/level/' + c + '" style="--accent:' + L.accent + '"><div class="lang-top"><span class="flag" aria-hidden="true">' + L.flag + "</span><div><h2>" + lname(c) + '</h2><p class="native">' + L.native + " · " + L.hello + "</p></div></div></a>";
        }).join("") + '</div><p><a href="#/" id="skip" class="muted">' + t("w_skip") + "</a></p></section>"
      );
      each("[data-ui]", function (b) { b.onclick = function () { st.ui = b.dataset.ui; SRS.save(); viewWelcome(); }; });
      $("skip").onclick = function () { st.onboarded = true; SRS.save(); };
      return;
    }
    var L = LANGS[code];
    render(
      '<section class="welcome"><span class="flag big" aria-hidden="true">' + L.flag + "</span><h1>" + t("w_level", { lang: lsent(code) }) + "</h1>" +
      '<div class="choice-grid"><button class="choice" data-lv="new"><b>🌱 ' + t("w_new", { lang: lsent(code) }) + "</b><small>" + t("w_new_d") + "</small></button>" +
      '<button class="choice" data-lv="some"><b>🌿 ' + t("w_some") + "</b><small>" + t("w_some_d") + "</small></button></div>" +
      "<h3>" + t("w_goal") + '</h3><div class="seg" id="goal">' + [10, 20, 30, 50].map(function (g) {
        return '<button data-g="' + g + '" class="' + (g === st.dailyGoal ? "on" : "") + '">' + t("w_goal_d", { n: g }) + "</button>";
      }).join("") + "</div></section>"
    );
    each("[data-g]", function (b) {
      b.onclick = function () { st.dailyGoal = Number(b.dataset.g); SRS.save(); each("[data-g]", function (x) { x.classList.toggle("on", x === b); }); };
    });
    each("[data-lv]", function (b) {
      b.onclick = function () {
        st.onboarded = true; SRS.save();
        location.hash = b.dataset.lv === "new" ? "#/" + code + "/starter" : "#/" + code + "/placement";
      };
    });
  }

  /* Placement: 10 bands of 200 words, 3 questions each, easiest first. Stops after two weak bands in a row. */
  function viewPlacement(code) {
    var d = data[code], L = LANGS[code];
    var BANDS = 10, PER = 3, band = 0, k = 0, weak = 0, results = [];
    var qs = [];
    for (var b = 0; b < BANDS; b++) qs.push(shuffle(d.words.slice(b * 200, (b + 1) * 200)).slice(0, PER));
    results = qs.map(function () { return 0; });

    function q() {
      if (band >= BANDS) return finish();
      var w = qs[band][k];
      var opts = shuffle([w].concat(distractors(code, w, "m", 3)));
      var total = BANDS * PER, done = band * PER + k;
      render(
        '<div class="crumbs"><a href="#/' + code + '">← ' + lname(code) + "</a><span>" + t("pl_title") + "</span></div>" +
        '<div class="bar thin"><span class="bar-mastered" style="width:' + pct(done, total) + '%"></span></div>' +
        (done === 0 ? '<p class="muted center small">' + t("pl_intro") + "</p>" : '<p class="counter">' + (done + 1) + " / " + total + "</p>") +
        '<article class="quiz" style="--accent:' + L.accent + '"><div class="q-prompt"><div class="q-word lang-' + code + '">' + headword(code, w) + '</div><div class="flash-sub">' + subline(code, w) + "</div></div>" +
        '<div class="opts">' + opts.map(function (o, i) { return '<button class="opt" data-k="' + i + '"><kbd>' + (i + 1) + "</kbd>" + esc(o.m) + "</button>"; }).join("") + "</div>" +
        '<button class="btn wide ghost" id="dk">' + t("pl_dont_know") + "</button></article>"
      );
      function answer(ok) {
        if (ok) results[band]++;
        k++;
        if (k >= PER) {
          weak = results[band] <= 1 ? weak + 1 : 0;
          band++; k = 0;
          if (weak >= 2) band = BANDS;
        }
        q();
      }
      each(".opt", function (bt) { bt.onclick = function () { answer(opts[Number(bt.dataset.k)] === w); }; });
      $("dk").onclick = function () { answer(false); };
      keyHandler = function (e) { if ("1234".indexOf(e.key) >= 0) answer(opts[Number(e.key) - 1] === w); };
    }

    function finish() {
      // Bands answered well (2 of 3 or better) from the start count as known; one weak band in between is forgiven.
      var known = 0, misses = 0;
      for (var i = 0; i < BANDS; i++) {
        if (results[i] >= 2) known = i + 1;
        else if (++misses > 1) break;
      }
      var ids = d.words.slice(0, known * 200).map(function (w) { return w.id; });
      // Starter words stay in the learning path even if known, unless the learner clearly knows them.
      SRS.markKnown(code, ids);
      render(
        '<section class="empty"><div class="big-emoji">' + (known ? "🎯" : "🌱") + "</div><h2>" + t("pl_title") + "</h2>" +
        (known ? "<p>" + t("pl_result", { n: ids.length }) + '</p><p class="muted">' + t("pl_result_d") + "</p>" : "<p>" + t("pl_none") + "</p>") +
        '<div class="btn-row"><a class="btn primary" href="#/' + code + (known ? "/learn" : "/starter") + '">' + t("pl_start") + "</a>" +
        '<a class="btn" href="#/' + code + '">' + t("back_to", { lang: lname(code) }) + "</a></div></section>"
      );
    }
    q();
  }

  /* ---------------------------------------------------------- home + language */
  function viewHome() {
    var s = SRS.state();
    if (!s.settings.onboarded) { location.hash = "#/welcome"; return; }
    var goal = s.settings.dailyGoal, done = s.daily.date === SRS.today() ? s.daily.count : 0;
    var cards = Object.keys(LANGS).map(function (code) {
      var L = LANGS[code], n = SRS.counts(code, 2000);
      return '<a class="lang-card" href="#/' + code + '" style="--accent:' + L.accent + '">' +
        '<div class="lang-top"><span class="flag" aria-hidden="true">' + L.flag + "</span><div><h2>" + lname(code) + '</h2><p class="native">' + L.native + " · " + L.hello + "</p></div></div>" +
        progressBar(n, 2000) +
        '<div class="lang-meta"><span>' + t("words_of", { n: n.seen }) + "</span>" + (n.due ? '<span class="due">' + t("to_review", { n: n.due }) + "</span>" : "<span>" + t("mastered_n", { n: n.mastered }) + "</span>") + "</div></a>";
    }).join("");
    render(
      '<section class="hero"><h1>' + t("hero_title") + "</h1><p>" + t("hero_sub") + "</p>" +
      '<div class="goal"><div class="goal-label"><span>' + t("today_goal") + "</span><b>" + Math.min(done, goal) + " / " + goal + "</b></div>" +
      '<div class="bar"><span class="bar-mastered" style="width:' + pct(Math.min(done, goal), goal) + '%"></span></div></div></section>' +
      '<section class="lang-grid">' + cards + "</section>" +
      '<section class="tips"><h3>' + t("how_title") + "</h3><ol><li>" + t("how1") + "</li><li>" + t("how2") + "</li><li>" + t("how3") + "</li></ol></section>"
    );
  }

  function viewLang(code) {
    var L = LANGS[code], d = data[code];
    var n = SRS.counts(code, d.words.length);
    function tile(ids, label, href, title) {
      var seen = 0, mast = 0;
      ids.forEach(function (id) { var st = SRS.status(SRS.card(code, id)); if (st !== "new") seen++; if (st === "mastered") mast++; });
      var cls = mast === ids.length ? "done" : seen === ids.length ? "seen" : seen ? "started" : "";
      return '<a class="lesson ' + cls + '" href="' + href + '" title="' + esc(title) + '"><span>' + label + '</span><i style="height:' + pct(seen, ids.length) + '%"></i></a>';
    }
    var grid = d.starter.length ? tile(d.starter, "★", "#/" + code + "/starter", t("starter_title")).replace('class="lesson', 'class="lesson star') : "";
    for (var i = 0; i < Math.ceil(d.words.length / LESSON_SIZE); i++) {
      var ids = d.words.slice(i * LESSON_SIZE, (i + 1) * LESSON_SIZE).map(function (w) { return w.id; });
      grid += tile(ids, i + 1, "#/" + code + "/lesson/" + (i + 1), (i * LESSON_SIZE + 1) + "–" + ((i + 1) * LESSON_SIZE));
    }
    render(
      '<div class="crumbs"><a href="#/">' + t("all_langs") + "</a></div>" +
      '<section class="lang-head" style="--accent:' + L.accent + '"><div class="lang-top"><span class="flag big" aria-hidden="true">' + L.flag + "</span><div><h1>" + lname(code) + '</h1><p class="native">' + L.native + "</p></div></div>" +
      progressBar(n, d.words.length, true) +
      '<div class="stat-row"><div><b>' + n.seen + "</b><span>" + t("studied") + "</span></div><div><b>" + n.learning + "</b><span>" + t("learning") + "</span></div><div><b>" + n.mastered + "</b><span>" + t("mastered") + "</span></div><div><b>" + n.due + "</b><span>" + t("due_now") + "</span></div></div></section>" +
      voiceNotice(code) +
      '<section class="actions">' +
      '<a class="action primary" href="#/' + code + '/learn"><span class="ic">✨</span><b>' + t("learn_new") + "</b><small>" + t("learn_next", { n: settings().batch }) + "</small></a>" +
      '<a class="action' + (n.due ? " attention" : "") + '" href="#/' + code + '/review"><span class="ic">🔁</span><b>' + t("review") + "</b><small>" + (n.due ? t("n_due", { n: n.due }) : t("nothing_due")) + "</small></a>" +
      '<a class="action" href="#/' + code + '/test"><span class="ic">📝</span><b>' + t("take_test") + "</b><small>" + t("test_types") + "</small></a>" +
      '<a class="action" href="#/' + code + '/words"><span class="ic">📖</span><b>' + t("word_list") + "</b><small>" + t("search_all") + "</small></a>" +
      '<a class="action" href="#/' + code + '/placement"><span class="ic">🎯</span><b>' + t("placement") + "</b><small>" + t("placement_sub") + "</small></a></section>" +
      "<section><h3>" + t("lessons") + ' <small class="muted">' + t("lessons_note") + '</small></h3><div class="lesson-grid">' + grid + "</div>" +
      '<p class="muted small legend"><i class="lg started"></i> ' + t("legend_started") + ' <i class="lg seen"></i> ' + t("legend_seen") + ' <i class="lg done"></i> ' + t("legend_done") + "</p></section>" +
      '<p class="muted small">' + t("source") + ": " + esc(d.meta.source) + "</p>"
    );
  }

  /* ---------------------------------------------------------- flashcards */
  function session(code, ids, mode, title) {
    var d = data[code], L = LANGS[code];
    if (!ids.length) {
      render('<div class="crumbs"><a href="#/' + code + '">← ' + lname(code) + '</a></div><section class="empty"><div class="big-emoji">🎉</div><h2>' +
        (mode === "review" ? t("all_caught_up") : t("nothing_new")) + "</h2><p>" + (mode === "review" ? t("caught_up_text") : t("nothing_new_text")) +
        '</p><a class="btn primary" href="#/' + code + '">' + t("back_to", { lang: lname(code) }) + "</a></section>");
      return;
    }
    Speech.prefetch(code, ids.map(function (id) { return d.byId[id]; }));
    var queue = ids.slice(), revealed = false, again = 0, total = ids.length, learned = [];

    function show() {
      if (!queue.length) return finish();
      var w = d.byId[queue[0]];
      var isNew = !SRS.card(code, w.id);
      revealed = isNew && mode !== "review";
      var done = Math.min(learned.length, total - 1);
      render(
        '<div class="crumbs"><a href="#/' + code + '">← ' + lname(code) + "</a><span>" + esc(title) + "</span></div>" +
        '<div class="bar thin"><span class="bar-mastered" style="width:' + pct(done, total) + '%"></span></div>' +
        '<p class="counter">' + (done + 1) + " / " + total + (isNew ? ' <span class="chip new">' + t("new_word") + "</span>" : "") + "</p>" +
        '<article class="flash' + (revealed ? " revealed" : "") + '" id="flash" style="--accent:' + L.accent + '">' +
        '<div class="flash-word lang-' + code + '">' + headword(code, w) + "</div>" +
        '<div class="flash-sub">' + subline(code, w) + "</div>" +
        '<div class="audio-row"><button class="round" id="say" aria-label="' + t("play") + '" title="' + t("play") + ' (P)">🔊</button><button class="round small" id="slow" aria-label="' + t("slow") + '" title="' + t("slow") + '">🐢</button></div>' +
        '<div class="src-line" id="src" data-id="' + w.id + '"></div>' +
        '<div class="flash-back">' +
        (settings().showRoman ? '<div class="roman">' + romanHTML(code, w) + "</div>" : "") +
        '<div class="meaning">' + esc(w.m) + "</div>" +
        (w.f ? '<details class="more"><summary>+</summary>' + esc(w.f) + "</details>" : "") +
        '<div class="tags">' + tagline(code, w) + "</div></div></article>" +
        '<div class="controls" id="controls"></div>' +
        '<p class="muted small center kbd-hint">' + t("keys_hint") + "</p>"
      );
      $("say").onclick = function () { play(code, w); };
      $("slow").onclick = function () { play(code, w, true); };
      if (settings().autoPlay) play(code, w);
      controls(w, isNew);
      keyHandler = function (e) {
        if (e.key === "p" || e.key === "P") { play(code, w); return; }
        if (!revealed && (e.key === " " || e.key === "Enter")) { e.preventDefault(); reveal(w, isNew); return; }
        if (revealed && "1234".indexOf(e.key) >= 0) {
          var g = Number(e.key) - 1;
          if (isNew && mode !== "review") g = g === 0 ? 0 : 2;
          gradeIt(w, g); return;
        }
        if (revealed && (e.key === " " || e.key === "Enter")) { e.preventDefault(); gradeIt(w, 2); }
      };
    }
    function controls(w, isNew) {
      var c = $("controls");
      if (!revealed) {
        c.innerHTML = '<button class="btn primary wide" id="reveal">' + t("show_answer") + "</button>";
        $("reveal").onclick = function () { reveal(w, isNew); };
        $("flash").onclick = function (e) { if (e.target.closest("button,a,details")) return; reveal(w, isNew); };
        return;
      }
      if (isNew && mode !== "review") {
        c.innerHTML = '<div class="grade-row two"><button class="btn again" data-g="0">' + t("still_learning") + '</button><button class="btn good" data-g="2">' + t("got_it") + "</button></div>";
      } else {
        c.innerHTML = '<div class="grade-row"><button class="btn again" data-g="0">' + t("again") + '<small>1</small></button><button class="btn hard" data-g="1">' + t("hard") + "<small>2</small></button>" +
          '<button class="btn good" data-g="2">' + t("good") + '<small>3</small></button><button class="btn easy" data-g="3">' + t("easy") + "<small>4</small></button></div>";
      }
      each("[data-g]", function (b) { b.onclick = function () { gradeIt(w, Number(b.dataset.g)); }; });
    }
    function reveal(w, isNew) {
      if (revealed) return;
      revealed = true;
      $("flash").classList.add("revealed");
      controls(w, isNew);
    }
    function gradeIt(w, g) {
      SRS.grade(code, w.id, g);
      queue.shift();
      if (g === 0) { again++; queue.splice(Math.min(queue.length, 3), 0, w.id); }
      else if (learned.indexOf(w.id) < 0) learned.push(w.id);
      show();
    }
    function finish() {
      var after = mode === "review" || learned.length < 4 ? "" : '<a class="btn primary" href="#/' + code + "/test/quick/" + learned.join(",") + '">' + t("quick_check") + "</a>";
      render(
        '<section class="empty"><div class="big-emoji">🌟</div><h2>' + t("session_done") + "</h2>" +
        "<p>" + t("session_text", { n: total, again: again ? t("session_again", { n: again }) : "" }) + "</p>" +
        '<div class="btn-row">' + after + '<a class="btn" href="#/' + code + '">' + t("back_to", { lang: lname(code) }) + "</a></div></section>"
      );
    }
    show();
  }

  function nextNew(code, n) {
    var d = data[code], out = [];
    d.starter.forEach(function (id) { if (out.length < n && !SRS.card(code, id)) out.push(id); });
    for (var i = 0; i < d.words.length && out.length < n; i++) {
      var id = d.words[i].id;
      if (!SRS.card(code, id) && out.indexOf(id) < 0) out.push(id);
    }
    return out;
  }

  /* ---------------------------------------------------------- tests */
  var QUIZ = ["meaning", "reverse", "listen", "roman", "type", "speak"];
  var QICON = { meaning: "🔤", reverse: "🔁", listen: "🎧", roman: "🗣️", type: "⌨️", speak: "🎤" };

  function viewTestSetup(code) {
    var d = data[code];
    var n = SRS.counts(code, d.words.length), opts = "";
    for (var i = 1; i <= Math.ceil(d.words.length / LESSON_SIZE); i++) opts += '<option value="L' + i + '">' + t("scope_lesson", { n: i, a: (i - 1) * LESSON_SIZE + 1, b: i * LESSON_SIZE }) + "</option>";
    var history = SRS.lang(code).quizzes.slice(-5).reverse().map(function (q) {
      return "<li><span>" + new Date(q.at).toLocaleDateString() + " · " + esc(q.type === "mixed" ? t("mixed") : t("q_" + q.type)) + "</span><b>" + q.correct + "/" + q.total + "</b></li>";
    }).join("");
    var types = QUIZ.filter(function (k) { return k !== "speak" || Recognition; });
    render(
      '<div class="crumbs"><a href="#/' + code + '">← ' + lname(code) + "</a><span>" + t("take_test") + "</span></div><h1>" + t("test_title") + "</h1>" +
      '<form id="tf" class="test-form"><fieldset><legend>' + t("quiz_type") + '</legend><div class="type-grid">' +
      types.map(function (k, idx) {
        return '<label class="type"><input type="radio" name="type" value="' + k + '"' + (idx === 0 ? " checked" : "") + '><span class="ic">' + QICON[k] + "</span><b>" + t("q_" + k) + "</b><small>" + t("q_" + k + "_d") + "</small></label>";
      }).join("") + '<label class="type"><input type="radio" name="type" value="mixed"><span class="ic">🎲</span><b>' + t("mixed") + "</b><small>" + t("mixed_desc") + "</small></label></div></fieldset>" +
      '<div class="form-row"><label>' + t("words") + '<select name="scope">' +
      '<option value="studied"' + (n.seen >= 4 ? " selected" : "") + ">" + t("scope_studied", { n: n.seen }) + "</option>" +
      '<option value="starter">' + t("scope_starter") + "</option>" +
      '<option value="top100"' + (n.seen < 4 ? " selected" : "") + ">" + t("scope_100") + '</option><option value="top500">' + t("scope_500") + '</option><option value="all">' + t("scope_all") + "</option>" +
      opts + "</select></label><label>" + t("questions") + '<select name="count"><option>10</option><option selected>20</option><option>30</option><option>50</option></select></label></div>' +
      '<button class="btn primary wide" type="submit">' + t("start_test") + "</button></form>" +
      (history ? "<section><h3>" + t("recent") + '</h3><ul class="history">' + history + "</ul></section>" : "")
    );
    $("tf").onsubmit = function (e) {
      e.preventDefault();
      var f = new FormData(e.target);
      location.hash = "#/" + code + "/test/" + f.get("type") + "/" + f.get("scope") + "/" + f.get("count");
    };
  }

  function scopeIds(code, scope) {
    var d = data[code], words = d.words, ids = function (a) { return a.map(function (w) { return w.id; }); };
    if (scope === "studied") return ids(words.filter(function (w) { return SRS.card(code, w.id); }));
    if (scope === "starter") return d.starter.slice();
    if (scope === "top100") return ids(words.slice(0, 100));
    if (scope === "top500") return ids(words.slice(0, 500));
    if (scope === "all") return ids(words);
    if (/^L\d+$/.test(scope)) { var l = Number(scope.slice(1)) - 1; return ids(words.slice(l * LESSON_SIZE, (l + 1) * LESSON_SIZE)); }
    return scope.split(",").map(Number).filter(function (id) { return d.byId[id]; });
  }

  function distractors(code, w, field, n) {
    var words = data[code].words, idx = w.id - 1, out = [], seen = {};
    seen[w[field]] = true;
    var pool = shuffle(words.slice(Math.max(0, idx - 150), Math.min(words.length, idx + 150))).concat(shuffle(words).slice(0, 50));
    for (var i = 0; i < pool.length && out.length < n; i++) {
      var c = pool[i];
      if (seen[c[field]] || c.w === w.w) continue;
      seen[c[field]] = true;
      out.push(c);
    }
    return out;
  }

  /* Loose comparison for typed answers: no accents, tones, spaces or apostrophes. */
  function loose(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ё/g, "е")
      .replace(/ou/g, "o").replace(/uu/g, "u").replace(/([aeio])\1/g, "$1").replace(/[\s'’ʹʺ\-~～;,.!?()0-9]/g, "");
  }
  function typedOK(code, w, input) {
    var a = loose(input);
    if (!a) return false;
    var targets = [w.w, w.r, w.t, w.s].concat(w.k ? w.k.split(/[;；]/) : []).concat(w.r.split(/[;；]/));
    return targets.some(function (x) { return x && loose(x) === a; });
  }
  function spokenOK(code, w, said) {
    var clean = function (s) { return String(s || "").toLowerCase().replace(/ё/g, "е").replace(/[\s。、，,.!?！？～~]/g, ""); };
    var s = clean(said);
    var targets = [w.w, w.t].concat(w.k ? w.k.split(/[;；]/) : []).map(clean).filter(Boolean);
    return targets.some(function (x) { return s === x || s.indexOf(x) >= 0; });
  }

  function runQuiz(code, type, scope, count) {
    var d = data[code];
    var pool = scopeIds(code, scope);
    if (pool.length < 4) { toast(t("study_first")); pool = scopeIds(code, "top100"); scope = "top100"; }
    count = Math.min(Number(count) || 20, pool.length);
    var needAudio = (type === "listen" || type === "mixed") && !Speech.hasVoice(LANGS[code].tts);
    if (!needAudio) return startQuiz(code, type, scope, shuffle(pool).slice(0, count), {});
    // No device voice: listening questions need words that have a human recording.
    render(spinner(t("src_loading")));
    var sample = shuffle(pool).slice(0, Math.min(pool.length, Math.max(count * 3, 60)));
    Speech.prefetch(code, sample.map(function (id) { return d.byId[id]; })).then(function () {
      var withAudio = {};
      sample.forEach(function (id) { if (Speech.hasRecording(code, d.byId[id])) withAudio[id] = true; });
      var picks;
      if (type === "listen") {
        picks = Object.keys(withAudio).map(Number).slice(0, count);
        if (picks.length < 4) { toast(t("listen_fallback")); type = "meaning"; picks = sample.slice(0, count); }
      } else picks = sample.slice(0, count);
      startQuiz(code, type, scope, picks, withAudio);
    });
  }

  function startQuiz(code, type, scope, picks, withAudio) {
    var L = LANGS[code], d = data[code];
    var hasVoice = Speech.hasVoice(L.tts);
    var types = ["meaning", "reverse", "listen", "roman", "type"].concat(Recognition ? ["speak"] : []);
    var qs = picks.map(function (id) {
      var w = d.byId[id];
      var tp = type === "mixed" ? types[Math.floor(Math.random() * types.length)] : type;
      if (tp === "listen" && !hasVoice && !withAudio[id]) tp = "meaning";
      if (tp === "speak" && !Recognition) tp = "meaning";
      var field = tp === "roman" ? "r" : tp === "reverse" ? "w" : "m";
      return { w: w, t: tp, opts: shuffle([w].concat(distractors(code, w, field, 3))) };
    });
    Speech.prefetch(code, qs.map(function (q) { return q.w; }));
    var i = 0, correct = 0, wrong = [], answered = false;

    function q() {
      if (i >= qs.length) return done();
      answered = false;
      var Q = qs[i], w = Q.w, prompt, body;
      if (Q.t === "meaning" || Q.t === "roman") prompt = '<div class="q-word lang-' + code + '">' + headword(code, w) + '</div><div class="flash-sub">' + (Q.t === "meaning" ? subline(code, w) : "") + "</div>";
      else if (Q.t === "reverse" || Q.t === "type") prompt = '<div class="q-meaning">' + esc(w.m) + "</div>" + (Q.t === "type" ? '<button class="round small" id="hint" aria-label="' + t("play") + '">🔊</button>' : "");
      else if (Q.t === "listen") prompt = '<button class="round huge" id="qsay" aria-label="' + t("play") + '">🔊</button><p class="muted">' + t("listen_pick") + "</p>";
      else prompt = '<div class="q-word lang-' + code + '">' + headword(code, w) + '</div><div class="roman">' + romanHTML(code, w) + '</div><div class="muted">' + esc(w.m) + '</div><button class="round small" id="hint" aria-label="' + t("play") + '">🔊</button>';

      if (Q.t === "type") {
        body = '<form id="typeform" class="type-answer"><input id="typed" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="' + esc(t("type_placeholder", { roman: L.roman })) + '" lang="' + L.tts + '"><button class="btn primary" type="submit">' + t("check") + "</button></form>";
      } else if (Q.t === "speak") {
        body = '<div class="speak"><button class="round huge mic" id="mic" aria-label="' + t("speak_prompt") + '">🎤</button><p class="muted" id="heard">' + t("speak_prompt") + '</p><button class="btn ghost" id="skipq">' + t("skip") + "</button></div>";
      } else {
        body = '<div class="opts' + (Q.t === "reverse" ? " opts-big" : "") + '">' + Q.opts.map(function (o, k) {
          var label = Q.t === "reverse" ? '<span class="lang-' + code + '">' + headword(code, o) + "</span>" : Q.t === "roman" ? romanHTML(code, o) : esc(o.m);
          return '<button class="opt" data-k="' + k + '"><kbd>' + (k + 1) + "</kbd>" + label + "</button>";
        }).join("") + "</div>";
      }
      render(
        '<div class="crumbs"><a href="#/' + code + '/test">← ' + t("take_test") + "</a><span>" + esc(t("q_" + Q.t)) + "</span></div>" +
        '<div class="bar thin"><span class="bar-mastered" style="width:' + pct(i, qs.length) + '%"></span></div>' +
        '<p class="counter">' + t("question_n", { i: i + 1, n: qs.length }) + ' · <span class="score">✓ ' + correct + "</span></p>" +
        '<article class="quiz" style="--accent:' + L.accent + '"><div class="q-prompt">' + prompt + '<div class="src-line" id="src" data-id="' + w.id + '"></div></div>' +
        body + '<div id="feedback" class="feedback"></div></article>'
      );
      var say = $("qsay");
      if (say) { say.onclick = function () { play(code, w); }; play(code, w); }
      if ($("hint")) $("hint").onclick = function () { play(code, w); };
      each(".opt", function (b) { b.onclick = function () { answer(Q.opts[Number(b.dataset.k)] === w, Number(b.dataset.k)); }; });
      if (Q.t === "type") {
        var inp = $("typed");
        inp.focus();
        $("typeform").onsubmit = function (e) { e.preventDefault(); if (!answered) answer(typedOK(code, w, inp.value)); };
      }
      if (Q.t === "speak") setupSpeak(w);
      keyHandler = function (e) {
        if (!answered && Q.opts && "1234".indexOf(e.key) >= 0 && document.querySelector(".opt")) answer(Q.opts[Number(e.key) - 1] === w, Number(e.key) - 1);
        else if (answered && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); i++; q(); }
        else if (e.key === "p" || e.key === "P") play(code, w);
      };
    }

    function setupSpeak(w) {
      var rec = new Recognition(), heard = $("heard");
      rec.lang = LANGS[code].tts;
      rec.interimResults = false;
      rec.maxAlternatives = 5;
      $("mic").onclick = function () {
        heard.textContent = t("speak_listening");
        $("mic").classList.add("live");
        try { rec.start(); } catch (e) { /* already listening */ }
      };
      rec.onresult = function (e) {
        var alts = Array.prototype.map.call(e.results[0], function (a) { return a.transcript; });
        var ok = alts.some(function (a) { return spokenOK(code, w, a); });
        heard.innerHTML = t("you_said") + ' <b class="lang-' + code + '">' + esc(alts[0]) + "</b>";
        answer(ok);
      };
      rec.onerror = function () { heard.textContent = t("speak_unclear"); };
      rec.onend = function () { var m = $("mic"); if (m) m.classList.remove("live"); };
      $("skipq").onclick = function () { i++; q(); };
    }

    function answer(ok, k) {
      if (answered) return;
      answered = true;
      var Q = qs[i], w = Q.w;
      if (ok) correct++; else wrong.push(w);
      if (SRS.card(code, w.id) && Q.t !== "speak") SRS.grade(code, w.id, ok ? 2 : 0);
      each(".opt", function (b, idx) {
        b.disabled = true;
        if (Q.opts[idx] === w) b.classList.add("right");
        else if (idx === k) b.classList.add("wrong");
      });
      if ($("skipq")) $("skipq").hidden = true;
      if ($("typed")) { $("typed").disabled = true; $("typed").classList.add(ok ? "right" : "wrong"); }
      $("feedback").innerHTML = '<div class="fb ' + (ok ? "ok" : "no") + '"><b>' + (ok ? t("correct") : t("not_quite")) + '</b> <span class="lang-' + code + '">' + headword(code, w) + "</span> · " +
        romanHTML(code, w) + " · " + esc(w.m) + '</div><button class="btn primary wide" id="next">' + (i + 1 < qs.length ? t("next") : t("see_results")) + "</button>";
      $("next").onclick = function () { i++; q(); };
      $("next").focus();
      if (Q.t !== "speak") play(code, w);
    }

    function done() {
      SRS.recordQuiz(code, { at: Date.now(), type: type, scope: scope, correct: correct, total: qs.length });
      var p = pct(correct, qs.length);
      var msg = p >= 90 ? t("r90") : p >= 75 ? t("r75") : p >= 50 ? t("r50") : t("r0");
      var wl = wrong.map(function (w) {
        return '<li><button class="round small" data-id="' + w.id + '" aria-label="' + t("play") + '">🔊</button><span class="lang-' + code + '">' + headword(code, w) + "</span><span class='muted'>" + romanHTML(code, w) + "</span><span>" + esc(w.m) + "</span></li>";
      }).join("");
      var notStudied = wrong.filter(function (w) { return !SRS.card(code, w.id); }).map(function (w) { return w.id; });
      render(
        '<section class="empty"><div class="ring" style="--p:' + p + '"><span>' + p + "%</span></div><h2>" + msg + "</h2><p>" + t("you_got", { c: correct, n: qs.length }) + "</p>" +
        '<div class="btn-row"><a class="btn primary" href="#/' + code + "/test/" + type + "/" + scope + "/" + qs.length + "?again=" + Date.now() + '">' + t("try_again") + "</a>" +
        (notStudied.length ? '<a class="btn" href="#/' + code + "/study/" + notStudied.join(",") + '">' + t("study_missed") + "</a>" : "") +
        '<a class="btn" href="#/' + code + '">' + t("back_to", { lang: lname(code) }) + "</a></div></section>" +
        (wl ? "<section><h3>" + t("to_practise") + '</h3><ul class="wordlist">' + wl + "</ul></section>" : "")
      );
      each("[data-id]", function (b) { b.onclick = function () { play(code, d.byId[Number(b.dataset.id)]); }; });
    }
    q();
  }

  /* ---------------------------------------------------------- word list */
  function viewWords(code) {
    var L = LANGS[code], d = data[code];
    render(
      '<div class="crumbs"><a href="#/' + code + '">← ' + lname(code) + "</a><span>" + t("word_list") + "</span></div>" +
      '<div class="list-tools"><input id="q" type="search" placeholder="' + esc(t("search_ph", { lang: lsent(code), roman: L.roman })) + '" aria-label="' + t("word_list") + '">' +
      '<select id="f" aria-label="Filter"><option value="">' + t("f_all") + '</option><option value="new">' + t("f_new") + '</option><option value="learning">' + t("f_learning") + '</option><option value="mastered">' + t("f_mastered") + "</option></select></div>" +
      '<p class="muted small" id="cnt"></p><ul class="wordlist" id="wl"></ul><button class="btn wide" id="more" hidden>' + t("show_more") + "</button>"
    );
    var limit = 100, input = $("q"), filt = $("f");
    function norm(s) { return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
    function draw() {
      var q = norm(input.value.trim()), f = filt.value;
      var list = d.words.filter(function (w) {
        if (f && SRS.status(SRS.card(code, w.id)) !== f) return false;
        if (!q) return true;
        return norm(w.w).indexOf(q) >= 0 || norm(w.r).replace(/\s/g, "").indexOf(q.replace(/\s/g, "")) >= 0 || norm(w.f || w.m).indexOf(q) >= 0 || (w.k && w.k.indexOf(q) >= 0) || (w.t && w.t.indexOf(q) >= 0);
      });
      $("cnt").textContent = t("n_words", { n: list.length });
      $("wl").innerHTML = list.slice(0, limit).map(function (w) {
        var st = SRS.status(SRS.card(code, w.id));
        return '<li><span class="rank">' + w.id + '</span><button class="round small" data-id="' + w.id + '" aria-label="' + t("play") + '">🔊</button>' +
          '<span class="lang-' + code + ' lw">' + headword(code, w) + (w.k ? ' <small class="kana">' + esc(w.k) + "</small>" : "") + "</span>" +
          '<span class="muted">' + romanHTML(code, w) + '</span><span title="' + esc(w.f || "") + '">' + esc(w.m) + '</span><i class="dot ' + st + '" title="' + t(st === "new" ? "f_new" : st) + '"></i></li>';
      }).join("");
      $("more").hidden = list.length <= limit;
    }
    input.oninput = function () { limit = 100; draw(); };
    filt.onchange = function () { limit = 100; draw(); };
    $("more").onclick = function () { limit += 200; draw(); };
    $("wl").onclick = function (e) { var b = e.target.closest("[data-id]"); if (b) play(code, d.byId[Number(b.dataset.id)]); };
    draw();
  }

  /* ---------------------------------------------------------- progress */
  function viewStats() {
    var s = SRS.state(), days = [], max = 1;
    for (var i = 27; i >= 0; i--) {
      var dt = new Date(Date.now() - i * 86400000), v = s.log[dayKey(dt)] || 0;
      max = Math.max(max, v);
      days.push({ d: dt, v: v });
    }
    var chart = days.map(function (x) { return '<span class="col" title="' + x.d.toLocaleDateString() + ": " + x.v + '"><i style="height:' + Math.max(2, pct(x.v, max)) + '%"></i></span>'; }).join("");
    var langs = Object.keys(LANGS).map(function (code) {
      var L = LANGS[code], n = SRS.counts(code, 2000), qz = SRS.lang(code).quizzes;
      var avg = qz.length ? pct(qz.reduce(function (a, q) { return a + q.correct; }, 0), qz.reduce(function (a, q) { return a + q.total; }, 0)) : null;
      return '<div class="stat-card" style="--accent:' + L.accent + '"><h3>' + L.flag + " " + lname(code) + "</h3>" + progressBar(n, 2000) +
        "<p>" + t("stat_line", { s: n.seen, m: n.mastered, d: n.due }) + "</p><p>" + t("tests_taken", { n: qz.length }) + (avg !== null ? t("avg_score", { n: avg }) : "") + "</p></div>";
    }).join("");
    render(
      "<h1>" + t("your_progress") + "</h1>" +
      '<div class="stat-row big"><div><b>' + s.streak.count + "</b><span>" + t("day_streak") + "</span></div><div><b>" + s.xp + "</b><span>" + t("xp") + "</span></div><div><b>" +
      Object.keys(s.log).reduce(function (a, k) { return a + s.log[k]; }, 0) + "</b><span>" + t("reviews") + "</span></div></div>" +
      "<section><h3>" + t("last4") + '</h3><div class="chart">' + chart + "</div></section>" +
      '<section class="stat-grid">' + langs + '</section><p class="muted small">' + t("mastered_note") + "</p>"
    );
  }

  /* ---------------------------------------------------------- settings */
  function viewSettings() {
    var st = settings();
    function voiceSelect(code) {
      var tag = LANGS[code].tts, list = Speech.voicesFor(tag), cur = Speech.pick(tag);
      if (!list.length) return '<p class="muted small">' + t("s_no_voice", { lang: lsent(code) }) + ' <a href="#/help/audio">' + t("how_fix") + "</a></p>";
      return '<div class="voice-row"><select data-tag="' + tag + '" aria-label="' + lname(code) + '">' + list.map(function (v) {
        return '<option value="' + esc(v.voiceURI) + '"' + (cur && cur.voiceURI === v.voiceURI ? " selected" : "") + ">" + esc(v.name) + (Speech.isNatural(v) ? " ★" : "") + "</option>";
      }).join("") + '</select><button class="btn small" data-test="' + code + '">' + t("test_btn") + "</button></div>";
    }
    render(
      "<h1>" + t("settings") + "</h1>" +
      '<section class="card"><h3>' + t("s_language") + '</h3><div class="setting"><label>' + t("s_ui") + '</label><div class="seg"><button data-ui="en" class="' + (st.ui === "en" ? "on" : "") + '">English</button><button data-ui="fr" class="' + (st.ui === "fr" ? "on" : "") + '">Français</button></div></div></section>' +
      '<section class="card"><h3>' + t("s_audio") + "</h3>" +
      '<div class="setting"><label for="asrc">' + t("s_audio_src") + '</label><select id="asrc"><option value="human">' + t("s_audio_human") + '</option><option value="voice">' + t("s_audio_voice") + "</option></select></div>" +
      '<p class="muted small">' + t("s_voices_note") + "</p>" +
      Object.keys(LANGS).map(function (c) { return '<div class="setting"><label>' + LANGS[c].flag + " " + lname(c) + "</label>" + voiceSelect(c) + "</div>"; }).join("") +
      '<div class="setting"><label for="rate">' + t("s_speed") + ' <b id="rateV">' + st.rate + '×</b></label><input type="range" id="rate" min="0.5" max="1.2" step="0.05" value="' + st.rate + '"></div>' +
      '<div class="setting check"><label><input type="checkbox" id="auto"' + (st.autoPlay ? " checked" : "") + "> " + t("s_auto") + "</label></div></section>" +
      '<section class="card"><h3>' + t("s_study") + "</h3>" +
      '<div class="setting"><label for="goal">' + t("s_goal") + '</label><select id="goal">' + [10, 20, 30, 50, 100].map(function (g) { return "<option" + (g === st.dailyGoal ? " selected" : "") + ">" + g + "</option>"; }).join("") + "</select></div>" +
      '<div class="setting"><label for="batch">' + t("s_batch") + '</label><select id="batch">' + [5, 10, 15, 20].map(function (g) { return "<option" + (g === st.batch ? " selected" : "") + ">" + g + "</option>"; }).join("") + "</select></div>" +
      '<div class="setting check"><label><input type="checkbox" id="roman"' + (st.showRoman ? " checked" : "") + "> " + t("s_roman") + "</label></div>" +
      '<div class="setting"><label for="theme">' + t("s_theme") + '</label><select id="theme"><option value="auto">' + t("th_auto") + '</option><option value="light">' + t("th_light") + '</option><option value="dark">' + t("th_dark") + "</option></select></div>" +
      '<div class="setting"><a href="#/welcome">' + t("restart_welcome") + "</a></div></section>" +
      '<section class="card"><h3>' + t("s_data") + '</h3><p class="muted small">' + t("s_data_note") + "</p>" +
      '<div class="btn-row"><button class="btn" id="exp">' + t("export") + '</button><label class="btn">' + t("import") + '<input type="file" id="imp" accept="application/json" hidden></label><button class="btn danger" id="reset">' + t("reset") + "</button></div></section>"
    );
    $("theme").value = st.theme;
    $("asrc").value = st.audio;
    each("[data-ui]", function (b) { b.onclick = function () { st.ui = b.dataset.ui; SRS.save(); viewSettings(); }; });
    each("select[data-tag]", function (sel) { sel.onchange = function () { st.voices[sel.dataset.tag] = sel.value; SRS.save(); }; });
    each("[data-test]", function (b) { b.onclick = function () { var c = b.dataset.test; Speech.sayText(LANGS[c].hello, LANGS[c].tts); }; });
    var rate = $("rate");
    rate.oninput = function () { st.rate = Number(rate.value); $("rateV").textContent = st.rate + "×"; SRS.save(); };
    $("asrc").onchange = function (e) { st.audio = e.target.value; SRS.save(); };
    $("auto").onchange = function (e) { st.autoPlay = e.target.checked; SRS.save(); };
    $("roman").onchange = function (e) { st.showRoman = e.target.checked; SRS.save(); };
    $("goal").onchange = function (e) { st.dailyGoal = Number(e.target.value); SRS.save(); };
    $("batch").onchange = function (e) { st.batch = Number(e.target.value); SRS.save(); };
    $("theme").onchange = function (e) { st.theme = e.target.value; SRS.save(); applyTheme(); };
    $("exp").onclick = function () {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([SRS.exportJSON()], { type: "application/json" }));
      a.download = "language-progress-" + SRS.today() + ".json";
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    };
    $("imp").onchange = function (e) {
      var f = e.target.files[0];
      if (!f) return;
      f.text().then(function (txt) { try { SRS.importJSON(txt); toast(t("imported")); route(); } catch (err) { toast(err.message); } });
    };
    var armed = false;
    $("reset").onclick = function (e) {
      if (!armed) { armed = true; e.target.textContent = t("reset_confirm"); setTimeout(function () { armed = false; e.target.textContent = t("reset"); }, 4000); return; }
      SRS.reset(); toast(t("reset_done")); route();
    };
  }

  function viewHelpAudio() {
    render('<div class="crumbs"><a href="javascript:history.back()">←</a></div><h1>' + t("help_audio") + '</h1><section class="card prose">' + t("help_audio_body") + "</section>");
  }

  function viewAbout() {
    render(
      "<h1>" + t("about") + "</h1>" +
      '<section class="card prose"><p>Stone\'s Language Learns teaches the 2,000 most useful words in each language, ordered by how often they appear in real use.</p><ul>' +
      '<li><b>Chinese:</b> HSK 1–6 vocabulary from <a href="https://github.com/drkameleon/complete-hsk-vocabulary" target="_blank" rel="noopener">Complete HSK Vocabulary</a> (MIT), ranked by word frequency. Definitions from CC-CEDICT (CC-BY-SA 4.0).</li>' +
      '<li><b>Japanese:</b> JLPT N5–N3 vocabulary from <a href="https://github.com/jamsinclair/open-anki-jlpt-decks" target="_blank" rel="noopener">open-anki-jlpt-decks</a> (MIT, originally by Jonathan Waller, tanos.co.uk, CC-BY), ordered by level then frequency.</li>' +
      '<li><b>Russian:</b> <a href="https://en.openrussian.org" target="_blank" rel="noopener">OpenRussian.org</a> dictionary data (CC-BY-SA 4.0), ranked by frequency across all inflected forms.</li>' +
      '<li><b>Frequency:</b> OpenSubtitles counts from <a href="https://github.com/hermitdave/FrequencyWords" target="_blank" rel="noopener">hermitdave/FrequencyWords</a> (CC-BY-SA 4.0).</li>' +
      '<li><b>Recordings:</b> real human pronunciations from <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a> and <a href="https://lingualibre.org" target="_blank" rel="noopener">Lingua Libre</a> via Wiktionary (CC BY-SA). Each card names the speaker and links to the file.</li></ul>' +
      "<p>No account and no tracking. Your progress stays in this browser.</p></section>"
    );
  }

  /* ---------------------------------------------------------- install button */
  var installEvt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    installEvt = e;
    $("install").hidden = false;
  });
  $("install").onclick = function () {
    if (!installEvt) return;
    installEvt.prompt();
    installEvt.userChoice.then(function () { installEvt = null; $("install").hidden = true; });
  };
  window.addEventListener("appinstalled", function () { $("install").hidden = true; });

  /* ---------------------------------------------------------- router */
  function applyTheme() {
    var th = settings().theme;
    if (th === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", th);
  }

  function route() {
    var parts = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
    var code = parts[0];
    if (!code) return viewHome();
    if (code === "welcome") return viewWelcome(parts[1], parts[2]);
    if (code === "stats") return viewStats();
    if (code === "settings") return viewSettings();
    if (code === "about") return viewAbout();
    if (code === "help") return viewHelpAudio();
    if (!LANGS[code]) return viewHome();
    if (!data[code]) render(spinner(t("loading", { lang: lname(code) })));
    loadLang(code).then(function (d) {
      var sub = parts[1];
      if (!sub) return viewLang(code);
      if (sub === "learn") return session(code, nextNew(code, settings().batch), "learn", t("learn_new"));
      if (sub === "review") return session(code, SRS.dueIds(code).slice(0, 50), "review", t("review"));
      if (sub === "starter") {
        var fresh0 = d.starter.filter(function (id) { return !SRS.card(code, id); });
        return session(code, fresh0.length ? fresh0.slice(0, 20) : d.starter, fresh0.length ? "learn" : "practice", t("starter_title"));
      }
      if (sub === "lesson") {
        var l = Math.max(1, Number(parts[2]) || 1) - 1;
        var ids = d.words.slice(l * LESSON_SIZE, (l + 1) * LESSON_SIZE).map(function (w) { return w.id; });
        var fresh = ids.filter(function (id) { return !SRS.card(code, id); });
        return session(code, fresh.length ? fresh : ids, fresh.length ? "learn" : "practice", t("lesson_n", { n: l + 1 }));
      }
      if (sub === "placement") return viewPlacement(code);
      if (sub === "study") return session(code, scopeIds(code, parts[2] || ""), "learn", t("study_missed"));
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
  Speech.onVoices(function () {
    if (/settings/.test(location.hash)) viewSettings();
    else if (/^#\/(zh|ja|ru)\/?$/.test(location.hash)) route();
  });
  route();

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () {});
})();
