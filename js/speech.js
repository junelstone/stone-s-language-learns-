/* Pronunciation with the browser's built-in speech engine (Web Speech API).
 * We pick the most natural-sounding voice the device offers: neural / "Natural" /
 * "Premium" / "Enhanced" / Google / Siri voices are ranked first.
 * If a file exists at audio/<lang>/<id>.mp3 (pre-recorded or neural TTS), it is used instead. */
(function () {
  "use strict";
  var synth = window.speechSynthesis;
  var voices = [];
  var listeners = [];
  var audioCache = {}; // lang -> {id: true/false} whether a recorded file exists
  var manifest = {};   // lang -> Set of ids with recorded audio (from audio/<lang>/index.json)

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

  var QUALITY = [
    [/natural|neural|wavenet|premium|enhanced|siri/i, 50],
    [/google/i, 35],
    [/microsoft .* online/i, 45],
    [/microsoft/i, 10],
    [/compact|espeak|e-speak/i, -40]
  ];
  // Voices known to sound good, by name fragment.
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
    if (!v.localService) s += 5; // online voices are usually the neural ones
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
    if (chosen) {
      for (var i = 0; i < list.length; i++) if (list[i].voiceURI === chosen) return list[i];
    }
    return list[0] || null;
  }

  function speakTTS(text, tag, opts) {
    return new Promise(function (resolve) {
      if (!synth) return resolve(false);
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      var v = pick(tag);
      if (v) u.voice = v;
      u.lang = tag;
      u.rate = (opts && opts.rate) || SRS.state().settings.rate || 0.9;
      u.onend = function () { resolve(true); };
      u.onerror = function () { resolve(false); };
      // Chrome sometimes drops the first utterance before voices load; resume nudges it.
      synth.speak(u);
      if (synth.paused) synth.resume();
    });
  }

  function loadManifest(lang) {
    if (manifest[lang] !== undefined) return Promise.resolve(manifest[lang]);
    return fetch("audio/" + lang + "/index.json")
      .then(function (r) { return r.ok ? r.json() : []; })
      .catch(function () { return []; })
      .then(function (ids) { manifest[lang] = new Set(ids); return manifest[lang]; });
  }

  var current = null;
  function speak(lang, tag, id, text, opts) {
    if (current) { try { current.pause(); } catch (e) {} }
    return loadManifest(lang).then(function (have) {
      if (id && have.has(id)) {
        return new Promise(function (resolve) {
          var a = new Audio("audio/" + lang + "/" + id + ".mp3");
          a.playbackRate = (opts && opts.rate) ? opts.rate / 0.9 : 1;
          current = a;
          a.onended = function () { resolve(true); };
          a.onerror = function () { speakTTS(text, tag, opts).then(resolve); };
          a.play().catch(function () { speakTTS(text, tag, opts).then(resolve); });
        });
      }
      return speakTTS(text, tag, opts);
    });
  }

  window.Speech = {
    supported: !!synth,
    speak: speak,
    voicesFor: voicesFor,
    pick: pick,
    onVoices: function (fn) { listeners.push(fn); },
    hasVoice: function (tag) { return voicesFor(tag).length > 0; },
    isNatural: function (v) { return !!v && score(v, v.lang) - 100 >= 30; }
  };
})();
