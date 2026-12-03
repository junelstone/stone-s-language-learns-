#!/usr/bin/env python3
"""Build the 2,000-word lists in data/*.json from open-licensed sources.

Usage:
    python3 tools/build_data.py SOURCE_DIR

SOURCE_DIR must contain the raw files below (download them with the URLs shown).

Chinese  (MIT)          complete.json
    https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.json
Japanese (MIT, data from tanos.co.uk)   jlpt_n5.csv jlpt_n4.csv jlpt_n3.csv
    https://raw.githubusercontent.com/jamsinclair/open-anki-jlpt-decks/main/src/n5.csv (n4, n3)
Japanese ranking (CC-BY-SA 4.0, OpenSubtitles)  fw_ja.txt
    https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2016/ja/ja_50k.txt
Russian  (CC-BY-SA 4.0, OpenRussian.org)  ru_nouns.csv ru_verbs.csv ru_adjectives.csv ru_others.csv
    https://raw.githubusercontent.com/Badestrand/russian-dictionary/master/nouns.csv (verbs, adjectives, others)
Russian ranking (CC-BY-SA 4.0, OpenSubtitles 2018)  fw_ru.txt
    https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/ru/ru_50k.txt
"""
import csv
import json
import os
import re
import sys
import unicodedata

N = 2000
SRC = sys.argv[1] if len(sys.argv) > 1 else "."
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")


def clean(p):
    p = re.sub(r"\s*--\s*", " ", p)  # "-- honorific form for X --" markers
    return re.sub(r"\s+", " ", p).strip(" ;,")


def short_meaning(parts, limit=3, maxlen=70):
    """Short meaning for cards and quiz options: whole senses only, never cut mid-sense if avoidable."""
    out = []
    for p in parts:
        p = clean(p)
        if not p or p in out:
            continue
        if out and len("; ".join(out + [p])) > maxlen:
            break
        out.append(p)
        if len(out) >= limit:
            break
    s = "; ".join(out)
    if len(s) > maxlen + 30:
        s = s[:maxlen + 30].rsplit(" ", 1)[0].rstrip(",;(") + "…"
    return s


def add_full(word, parts):
    """Full meaning (more senses) shown on the back of the card when it adds something."""
    full = short_meaning(parts, limit=8, maxlen=260)
    if full != word["m"]:
        word["f"] = full
    return word


STARTER = {
    "zh": "你好 谢谢 不客气 对不起 没关系 再见 是 不 我 你 他 她 我们 好 请 名字 叫 什么 哪儿 多少 钱 一 二 三 四 五 六 七 八 九 十 吃 喝 水 茶 朋友 今天 明天 喜欢 中国 人 家 爱",
    "ja": "こんにちは ありがとう すみません さようなら はい いいえ 私 あなた 名前 何 どこ いくら 一 二 三 四 五 六 七 八 九 十 水 食べる 飲む 好き 今日 明日 友達 日本 人 分かる 家 お茶 おはよう",
    "ru": "привет здравствуйте спасибо пожалуйста извините да нет я ты он она мы хорошо как что где сколько звать один два три четыре пять шесть семь восемь девять десять вода есть пить друг сегодня завтра любить понимать человек дом",
}


def split_top(text, seps=";,"):
    """Split on separators that are not inside parentheses."""
    out, depth, cur = [], 0, ""
    for ch in text:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth = max(0, depth - 1)
        if ch in seps and depth == 0:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    out.append(cur)
    return [x.strip() for x in out if x.strip()]


def dump(lang, words, meta):
    for i, w in enumerate(words, 1):
        w["id"] = i
    for w in words:
        add_full(w, w.pop("_f"))
    first = {}
    for w in words:
        first.setdefault(w["w"], w["id"])
    wanted = STARTER[lang].split()
    meta["starter"] = [first[x] for x in wanted if x in first]
    missing = [x for x in wanted if x not in first]
    if missing:
        print(lang, "starter words not in list:", " ".join(missing))
    path = os.path.join(OUT, f"{lang}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "words": words}, f, ensure_ascii=False, separators=(",", ":"))
    print(lang, len(words), "->", path)


# ---------------------------------------------------------------- Chinese
def build_zh():
    data = json.load(open(os.path.join(SRC, "complete.json"), encoding="utf-8"))
    core = re.compile(r"^(new|old|newest)-[1-6]$")
    bad = re.compile(r"^(old |archaic |erhua |)?(variant of|used in|surname|see )", re.I)

    def best_form(e):
        def score(f):
            ms = [m for m in f["meanings"] if not bad.match(m)]
            return (len(ms) > 0, len(ms))
        return max(e["forms"], key=score)

    cands = [e for e in data if any(core.match(l) for l in e["level"])]
    cands.sort(key=lambda e: e["frequency"])
    words, seen = [], set()
    for e in cands:
        if e["simplified"] in seen:
            continue
        f = best_form(e)
        ms = [m for m in f["meanings"] if not bad.match(m)] or f["meanings"]
        if not ms:
            continue
        seen.add(e["simplified"])
        lv = sorted(int(l.split("-")[1]) for l in e["level"] if l.startswith("new-") and core.match(l))
        words.append({
            "w": e["simplified"],
            "t": f["traditional"] if f["traditional"] != e["simplified"] else "",
            "r": f["transcriptions"]["pinyin"],
            "m": short_meaning(ms),
            "_f": ms,
            "p": ",".join(e.get("pos", [])[:2]),
            "lv": f"HSK {lv[0]}" if lv else "",
        })
        if len(words) >= N:
            break
    dump("zh", words, {
        "name": "Chinese (Mandarin)", "native": "中文", "tts": "zh-CN", "romanization": "Pinyin",
        "source": "Complete HSK Vocabulary by drkameleon (MIT), ranked by its frequency field; definitions from CC-CEDICT.",
    })


# ---------------------------------------------------------------- Japanese
H2R = {}
_base = ("あ a い i う u え e お o か ka き ki く ku け ke こ ko さ sa し shi す su せ se そ so "
         "た ta ち chi つ tsu て te と to な na に ni ぬ nu ね ne の no は ha ひ hi ふ fu へ he ほ ho "
         "ま ma み mi む mu め me も mo や ya ゆ yu よ yo ら ra り ri る ru れ re ろ ro わ wa ゐ i ゑ e を o ん n "
         "が ga ぎ gi ぐ gu げ ge ご go ざ za じ ji ず zu ぜ ze ぞ zo だ da ぢ ji づ zu で de ど do "
         "ば ba び bi ぶ bu べ be ぼ bo ぱ pa ぴ pi ぷ pu ぺ pe ぽ po ぁ a ぃ i ぅ u ぇ e ぉ o ゃ ya ゅ yu ょ yo ゎ wa ゔ vu")
_t = _base.split()
for k, v in zip(_t[::2], _t[1::2]):
    H2R[k] = v
YOON = {"ゃ": "a", "ゅ": "u", "ょ": "o"}
SMALL_V = {"ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o"}


def kata2hira(s):
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


def romaji(kana):
    s = kata2hira(kana)
    out, i = [], 0
    while i < len(s):
        c = s[i]
        nx = s[i + 1] if i + 1 < len(s) else ""
        if c == "っ":
            # double the next consonant
            nr = romaji(s[i + 1:i + 3])[:1] if nx else ""
            out.append("t" if nr == "c" else nr)
            i += 1
            continue
        if c == "ー":
            if out:
                out.append(out[-1][-1])
            i += 1
            continue
        if c not in H2R:
            out.append(c)
            i += 1
            continue
        r = H2R[c]
        if nx in YOON and r.endswith("i") and c not in "いぃ":
            stem = r[:-1]
            r = (stem if stem in ("sh", "ch", "j") else stem + "y") + YOON[nx]
            i += 1
        elif nx in SMALL_V and c in "ふゔてでうしじちつ":
            r = {"ふ": "f", "ゔ": "v", "て": "t", "で": "d", "う": "w", "し": "sh", "じ": "j", "ち": "ch", "つ": "ts"}[c] + SMALL_V[nx]
            i += 1
        if r == "n" and nx and (nx in "あいうえおやゆよ"):
            r = "n'"
        out.append(r)
        i += 1
    return "".join(out)


def build_ja():
    freq = {}
    for line in open(os.path.join(SRC, "fw_ja.txt"), encoding="utf-8"):
        parts = line.split()
        if len(parts) == 2:
            freq[parts[0]] = int(parts[1])

    def score(expr, reading):
        if expr in freq:
            return freq[expr]
        stem = re.sub(r"[぀-ゟ]+$", "", expr)  # drop okurigana
        if len(stem) >= 1 and stem != expr and stem in freq and len(stem) > 1:
            return freq[stem] // 2
        if reading in freq and len(reading) > 2:
            return freq[reading] // 3
        return 0

    levels = []
    seen = set()
    for lv in ("n5", "n4", "n3"):
        rows = []
        with open(os.path.join(SRC, f"jlpt_{lv}.csv"), encoding="utf-8") as f:
            for row in csv.DictReader(f):
                expr, reading, meaning = row["expression"].strip(), row["reading"].strip(), row["meaning"].strip()
                if not expr or not reading or "(" in expr or " " in expr or "、" in reading:
                    continue
                key = (expr, reading)
                if key in seen:
                    continue
                seen.add(key)
                rows.append({"expr": expr, "reading": reading, "meaning": meaning, "lv": lv.upper(),
                             "s": score(expr.replace("～", ""), reading.replace("～", ""))})
        rows.sort(key=lambda r: -r["s"])
        levels.append(rows)

    picked = []
    for rows in levels:
        for r in rows:
            if len(picked) >= N:
                break
            picked.append(r)
    words = []
    for r in picked:
        expr, reading = r["expr"], r["reading"]
        words.append({
            "w": expr,
            "k": reading if reading != expr else "",
            "r": romaji(reading.replace("～", "~")),
            "m": short_meaning(split_top(r["meaning"]), limit=3),
            "_f": split_top(r["meaning"]),
            "lv": f"JLPT {r['lv']}",
        })
    dump("ja", words, {
        "name": "Japanese", "native": "日本語", "tts": "ja-JP", "romanization": "Rōmaji",
        "source": "JLPT N5–N3 lists from open-anki-jlpt-decks (MIT, based on tanos.co.uk), ordered by level then by OpenSubtitles frequency (hermitdave/FrequencyWords, CC-BY-SA 4.0).",
    })


# ---------------------------------------------------------------- Russian
RU = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
              ["a", "b", "v", "g", "d", "e", "yo", "zh", "z", "i", "y", "k", "l", "m", "n", "o", "p", "r", "s", "t",
               "u", "f", "kh", "ts", "ch", "sh", "shch", "ʺ", "y", "ʹ", "e", "yu", "ya"]))
RU_VOWELS = "аеёиоуыэюя"


def ru_translit(accented):
    """Latin transliteration with an acute accent on the stressed vowel."""
    out = []
    s = accented.lower()
    for i, c in enumerate(s):
        if c == "'":
            # mark the previous vowel's first latin vowel letter with an acute accent
            for j in range(len(out) - 1, -1, -1):
                seg = out[j]
                m = re.search(r"[aeiouy](?!.*[aeiou])", seg)
                if m and s[i - 1] in RU_VOWELS:
                    k = m.start()
                    out[j] = seg[:k] + unicodedata.normalize("NFC", seg[k] + "́") + seg[k + 1:]
                    break
            continue
        prev = s[i - 1] if i else " "
        if c == "е" and (i == 0 or prev in RU_VOWELS + "ъь -"):
            out.append("ye")
        else:
            out.append(RU.get(c, c))
    return "".join(out)


def ru_stress(accented):
    """Cyrillic with a combining acute accent on the stressed vowel (e.g. челове́к)."""
    return unicodedata.normalize("NFC", accented.replace("'", "́")) if "'" in accented else accented


def build_ru():
    freq = {}
    for line in open(os.path.join(SRC, "fw_ru.txt"), encoding="utf-8"):
        parts = line.split()
        if len(parts) == 2:
            freq[parts[0]] = int(parts[1])

    lemmas = {}  # bare -> info
    form_owner = {}  # form -> set(bare)
    files = [("ru_nouns.csv", "noun"), ("ru_verbs.csv", "verb"), ("ru_adjectives.csv", "adj"), ("ru_others.csv", "other")]
    skip_cols = {"bare", "accented", "translations_en", "translations_de", "gender", "partner", "animate",
                 "indeclinable", "sg_only", "pl_only", "aspect", "comparative", "superlative"}
    for fname, pos in files:
        with open(os.path.join(SRC, fname), encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                bare = (row.get("bare") or "").strip()
                tr = (row.get("translations_en") or "").strip()
                if not bare or not tr or bare in lemmas or not re.fullmatch(r"[а-яё\- ]+", bare):
                    continue
                info = {"bare": bare, "acc": row.get("accented") or bare, "tr": tr, "pos": pos,
                        "g": row.get("gender", ""), "asp": row.get("aspect", ""), "partner": row.get("partner", "")}
                lemmas[bare] = info
                forms = {bare}
                for col, val in row.items():
                    if col in skip_cols or not isinstance(val, str) or not val:
                        continue
                    for v in val.split(","):
                        v = v.replace("'", "").replace("ё", "ё").strip()
                        if v:
                            forms.add(v)
                for fm in forms:
                    form_owner.setdefault(fm, set()).add(bare)

    score = {b: 0 for b in lemmas}
    for fm, owners in form_owner.items():
        c = freq.get(fm, 0) or freq.get(fm.replace("ё", "е"), 0)
        if not c:
            continue
        if fm in owners:  # a lemma's own citation form takes the whole count
            score[fm] += c
        else:
            for o in owners:
                score[o] += c / len(owners)

    ranked = sorted(lemmas.values(), key=lambda x: -score[x["bare"]])
    words = []
    for x in ranked[:N]:
        parts = split_top(x["tr"])
        extra = []
        if x["pos"] == "noun" and x["g"]:
            extra.append({"m": "masc.", "f": "fem.", "n": "neut.", "pl": "pl."}.get(x["g"], x["g"]))
        if x["pos"] == "verb" and x["asp"]:
            extra.append({"imperfective": "impf.", "perfective": "pf.", "both": "impf./pf."}.get(x["asp"], x["asp"]))
        w = {
            "w": x["bare"],
            "s": ru_stress(x["acc"]),
            "r": ru_translit(x["acc"]),
            "m": short_meaning(parts),
            "_f": parts,
            "p": " ".join([x["pos"] if x["pos"] != "other" else ""] + extra).strip(),
        }
        pair = (x["partner"] or "").split(";")[0].split(",")[0].strip()
        if x["pos"] == "verb" and re.fullmatch(r"[а-яё\-]{2,}", pair):
            w["pair"] = pair
        words.append(w)
    dump("ru", words, {
        "name": "Russian", "native": "Русский", "tts": "ru-RU", "romanization": "Transliteration",
        "source": "Dictionary data © OpenRussian.org (CC-BY-SA 4.0), ranked by OpenSubtitles 2018 frequency summed over all inflected forms (hermitdave/FrequencyWords, CC-BY-SA 4.0).",
    })


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    build_zh()
    build_ja()
    build_ru()
