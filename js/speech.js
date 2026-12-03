/* Pronunciation.
 * 1. Recorded files shipped with the app (audio/<lang>/<id>.mp3), if any.
 * 2. Real human recordings from Wiktionary / Wikimedia Commons (CC BY-SA), looked up on demand
 *    and remembered in this browser.
 * 3. The device's own speech voices (Web Speech API), best natural voice first.
 * Settings decide whether a human recording or the device voice comes first. */
(function () {
  "use strict";
  var synth = window.speechSynthesis;
  var voices = [];
  var listeners = [];
  var manifest = {}; // lang -> Set of ids with shipped audio

  function load() {
    if (!synth) return;
    voices = synth.getVoices() || [];
    listeners.forEach(function (fn) { fn(voices); });
  }
  if (synth) {
    load();
    if (typeof synth.addEventListener === "function") synth.addEventListener("voiceschanged", load);
    else synth.onvoiceschanged = load;
  }

  /* ------------------------------------------------------------ device voices */
  var QUALITY = [
    [/natural|neural|wavenet|premium|enhanced|siri/i, 50],
    [/google/i, 35],
    [/microsoft .* online/i, 45],
    [/microsoft/i, 10],
    [/compact|espeak|e-speak/i, -40]
  ];
  var FAVOURITES = {
    "zh-CN": /xiaoxiao|yunxi|xiaoyi|tingting|lili|yu-shu|google 普通话/i,
    "ja-JP": /nanami|keita|kyoko|otoya|hattori|o-ren|google 日本語/i,
    "ru-RU": /svetlana|dmitry|milena|yuri|katya|google русский/i
  };

  function score(v, tag) {
    var s = 0;
    var vl = (v.lang || "").replace("_", "-").toLowerCase();
    var t = tag.toLowerCase();
    if (vl === t) s += 100;
    else if (vl.split("-")[0] === t.split("-")[0]) s += 60;
    else return -1;
    if (tag === "zh-CN" && /hk|tw|yue|cantonese/i.test(v.lang + v.name)) s -= 30;
    QUALITY.forEach(function (q) { if (q[0].test(v.name)) s += q[1]; });
    if (FAVOURITES[tag] && FAVOURITES[tag].test(v.name)) s += 15;
    if (!v.localService) s += 5;
    return s;
  }

  function voicesFor(tag) {
    return voices
      .map(function (v) { return { v: v, s: score(v, tag) }; })
      .filter(function (x) { return x.s >= 0; })
      .sort(function (a, b) { return b.s - a.s; })
      .map(function (x) { return x.v; });
  }

  function pick(tag) {
    var chosen = (SRS.state().settings.voices || {})[tag];
    var list = voicesFor(tag);
    if (chosen) for (var i = 0; i < list.length; i++) if (list[i].voiceURI === chosen) return list[i];
    return list[0] || null;
  }

  function speakTTS(text, tag, rate) {
    return new Promise(function (resolve) {
      var v = synth && pick(tag);
      if (!v) return resolve(false);
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.voice = v;
      u.lang = tag;
      u.rate = rate;
      var done = false;
      function fin(ok) { if (!done) { done = true; resolve(ok); } }
      u.onend = function () { fin(true); };
      u.onerror = function () { fin(false); };
      synth.speak(u);
      if (synth.paused) synth.resume();
      setTimeout(function () { fin(true); }, 6000);
    });
  }

  /* ------------------------------------------------------------ human recordings */
  var API = "https://en.wiktionary.org/w/api.php?format=json&origin=*&action=query";
  var REC_KEY = "sll.rec.v1";
  var recCache = {};
  try { recCache = JSON.parse(localStorage.getItem(REC_KEY)) || {}; } catch (e) { recCache = {}; }
  function saveRec() { try { localStorage.setItem(REC_KEY, JSON.stringify(recCache)); } catch (e) {} }

  var AUDIO_EXT = /\.(ogg|oga|opus|wav|mp3|flac)$/i;
  var FILE_RULES = {
    zh: { ll: /^File:LL-Q(9192|727694)\b/i, std: /^File:(zh|cmn)-(?!yue|min|nan|hak|wuu)/i },
    ja: { ll: /^File:LL-Q5287\b/i, std: /^File:ja-/i },
    ru: { ll: /^File:LL-Q7737\b/i, std: /^File:ru-/i }
  };

  function plain(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/ou/g, "o").replace(/uu/g, "u").replace(/([aeio])\1/g, "$1").replace(/[^a-zЀ-ӿ]/g, "");
  }

  /* Choose the best recording among a page's files for this word, or null. */
  function choose(lang, w, files) {
    var R = FILE_RULES[lang], best = null, bestScore = -1;
    files.forEach(function (f) {
      if (!AUDIO_EXT.test(f)) return;
      var sc = -1;
      if (R.ll.test(f)) {
        var said = f.replace(/^File:LL-Q\d+(\s*\([^)]*\))?-[^-]*-/, "").replace(AUDIO_EXT, "");
        if (said !== w.w && said !== w.t && said !== w.k) return; // the recording must be of this exact word
        if (lang === "ja" && w.dup) return;       // same kanji, several readings: can't tell which
        sc = 3;
      } else if (R.std.test(f)) {
        var name = f.replace(/^File:([a-z]+-)+/i, "").replace(AUDIO_EXT, "");
        if (lang === "ru") {
          if (name.replace(/ё/g, "е").toLowerCase() !== w.w.replace(/ё/g, "е").toLowerCase()) return;
        } else {
          // Chinese / Japanese files are named by pinyin / romaji, sometimes with a speaker or
          // number around it (Ja-1-ichi, Ja-WaniKaniTofuguMale-ie, Ja-nani-anglonative).
          var readings = w.r.split(/[;；]/).map(plain).filter(Boolean);
          var parts = lang === "ja" ? f.replace(AUDIO_EXT, "").replace(/^File:/, "").split("-").slice(1) : [name];
          var hit = parts.some(function (x) { return x === w.w || x === w.k || readings.indexOf(plain(x)) >= 0; });
          if (!hit) return;
        }
        sc = 2;
      }
      if (sc > bestScore) { bestScore = sc; best = f; }
    });
    return best;
  }

  function credit(file) {
    var m = /^File:LL-Q\d+(?:\s*\([^)]*\))?-([^-]+)-/.exec(file);
    return m ? m[1] : "";
  }

  function fetchJSON(url) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); return r.json(); });
  }

  function titleFor(lang, w) { return w.w.replace(/[～~]/g, ""); }
  function kanaTitle(w) { return w.k ? w.k.split(/[;；]/)[0].trim().replace(/[～~]/g, "") : ""; }
  function keyFor(lang, w) { return lang + ":" + w.w + ":" + (w.r || ""); }

  /* Look up recordings for many words at once (50 per request). Resolves when the cache is filled. */
  var pending = {}; // key -> promise of the batch that is looking it up
  function lookupMany(lang, words) {
    var waits = [];
    var todo = words.filter(function (w) {
      var k = keyFor(lang, w);
      if (k in recCache) return false;
      if (pending[k]) { waits.push(pending[k]); return false; }
      return true;
    });
    var batches = [];
    for (var i = 0; i < todo.length; i += 20) batches.push(todo.slice(i, i + 20));
    return Promise.all(waits.concat(batches.map(function (batch) {
      var titles = {};
      batch.forEach(function (w) {
        titles[titleFor(lang, w)] = true;
        if (w.t) titles[w.t] = true;           // Chinese: traditional page often has the audio
        if (kanaTitle(w)) titles[kanaTitle(w)] = true; // Japanese: the kana page sometimes does
      });
      var url = API + "&prop=images&imlimit=500&redirects=1&titles=" + encodeURIComponent(Object.keys(titles).join("|"));
      var run = fetchJSON(url).then(function (r) {
        var byTitle = {};
        var pages = (r.query && r.query.pages) || {};
        Object.keys(pages).forEach(function (k) {
          byTitle[pages[k].title] = (pages[k].images || []).map(function (im) { return im.title; });
        });
        (r.query && r.query.redirects || []).forEach(function (rd) { byTitle[rd.from] = byTitle[rd.to]; });
        (r.query && r.query.normalized || []).forEach(function (n) { byTitle[n.from] = byTitle[n.to]; });
        var chosen = {};
        batch.forEach(function (w) {
          var files = (byTitle[titleFor(lang, w)] || []).concat(w.t ? byTitle[w.t] || [] : [], kanaTitle(w) ? byTitle[kanaTitle(w)] || [] : []);
          var f = choose(lang, w, files);
          if (f) chosen[keyFor(lang, w)] = f;
          else recCache[keyFor(lang, w)] = 0;
        });
        var fileTitles = Object.keys(chosen).map(function (k) { return chosen[k]; });
        if (!fileTitles.length) return;
        return fetchJSON(API + "&prop=imageinfo&iiprop=url&titles=" + encodeURIComponent(fileTitles.join("|"))).then(function (r2) {
          var urls = {};
          var pages2 = (r2.query && r2.query.pages) || {};
          Object.keys(pages2).forEach(function (k) {
            var p = pages2[k];
            if (p.imageinfo && p.imageinfo[0]) urls[p.title] = p.imageinfo[0].url.split("?")[0];
          });
          (r2.query && r2.query.normalized || []).forEach(function (n) { urls[n.from] = urls[n.to]; });
          Object.keys(chosen).forEach(function (k) {
            var f = chosen[k];
            recCache[k] = urls[f] ? [urls[f], credit(f), f.replace(/^File:/, "")] : 0;
          });
        });
      }).catch(function () { /* offline or blocked: try again next time */ })
        .then(function () { batch.forEach(function (w) { delete pending[keyFor(lang, w)]; }); saveRec(); });
      var p = Promise.resolve().then(function () { return run; });
      batch.forEach(function (w) { pending[keyFor(lang, w)] = p; });
      return p;
    })));
  }

  var oggOK = (function () {
    try { var a = document.createElement("audio"); return !!(a.canPlayType && a.canPlayType('audio/ogg; codecs="vorbis"')); } catch (e) { return false; }
  })();

  function playable(url) {
    // Safari can't play Ogg: Wikimedia serves an MP3 copy of every Ogg/Opus file.
    if (oggOK || !/\.(ogg|oga|opus)$/i.test(url)) return url;
    var m = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(.+\/)([^/]+)$/.exec(url);
    return m ? m[1] + "/transcoded/" + m[2] + m[3] + "/" + m[3] + ".mp3" : url;
  }

  var current = null;
  function playFile(url, rate) {
    return new Promise(function (resolve) {
      if (current) { try { current.pause(); } catch (e) {} }
      var a = new Audio(url);
      current = a;
      a.playbackRate = rate;
      var done = false;
      function fin(ok) { if (!done) { done = true; resolve(ok); } }
      a.onended = function () { fin(true); };
      a.onerror = function () { fin(false); };
      a.play().then(function () { setTimeout(function () { fin(true); }, 4000); }).catch(function () { fin(false); });
    });
  }

  function loadManifest(lang) {
    if (manifest[lang] !== undefined) return Promise.resolve(manifest[lang]);
    return fetch("audio/" + lang + "/index.json")
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (ids) { manifest[lang] = new Set(ids); return manifest[lang]; });
  }

  function recording(lang, w) {
    var k = keyFor(lang, w);
    if (k in recCache) return Promise.resolve(recCache[k] || null);
    return lookupMany(lang, [w]).then(function () { return recCache[k] || null; });
  }

  /* Speak a word. Resolves to {source: "file"|"human"|"voice"|"none", credit, file}. */
  function speak(lang, tag, w, text, opts) {
    var st = SRS.state().settings;
    var slow = opts && opts.slow;
    var rate = slow ? 0.6 : st.rate || 0.9;
    var humanFirst = st.audio !== "voice";
    if (synth) synth.cancel();
    if (current) { try { current.pause(); } catch (e) {} }

    function tryHuman() {
      if (!w) return Promise.resolve(null);
      return recording(lang, w).then(function (rec) {
        if (!rec) return null;
        return playFile(playable(rec[0]), slow ? 0.7 : 1).then(function (ok) {
          return ok ? { source: "human", credit: rec[1], file: rec[2] } : null;
        });
      });
    }
    function tryVoice() {
      return speakTTS(text, tag, rate).then(function (ok) { return ok ? { source: "voice" } : null; });
    }

    return loadManifest(lang).then(function (have) {
      if (w && have.has(w.id)) {
        return playFile("audio/" + lang + "/" + w.id + ".mp3", slow ? 0.7 : 1).then(function (ok) { return ok ? { source: "file" } : null; });
      }
      return null;
    }).then(function (res) {
      if (res) return res;
      var order = humanFirst || !pick(tag) ? [tryHuman, tryVoice] : [tryVoice, tryHuman];
      return order[0]().then(function (r) { return r || order[1](); });
    }).then(function (res) { return res || { source: "none" }; });
  }

  window.Speech = {
    supported: !!synth,
    speak: speak,
    sayText: function (text, tag) { return speakTTS(text, tag, SRS.state().settings.rate || 0.9); },
    prefetch: function (lang, words) { return lookupMany(lang, words); },
    hasRecording: function (lang, w) { var v = recCache[keyFor(lang, w)]; return v === undefined ? undefined : !!v; },
    voicesFor: voicesFor,
    pick: pick,
    onVoices: function (fn) { listeners.push(fn); },
    hasVoice: function (tag) { return voicesFor(tag).length > 0; },
    isNatural: function (v) { return !!v && score(v, v.lang) - 100 >= 30; }
  };
})();
