"""ממיר docx של שאלות אמריקאיות שבו התשובה הנכונה מסומנת בהדגשה צהובה (highlight) לרשימת שאלות JSON.
שאלה = פסקה שמתחילה במספר ונקודה. האפשרויות הן הפסקאות שאחריה עד השאלה הבאה. בלי להוסיף או לשנות תוכן (פרט לניקוי רווחים ואות מונה בתחילת אפשרות).
שימוש: python3 parse_highlight.py in.docx out.json [שם נושא] [קידומת מזהה]"""
import html, json, re, sys, zipfile
NUM = re.compile(r"^\s*(\d+)\s*[.)]\s*(.*)$")
LET = re.compile(r"^[אבגד]\s*[.)]\s+")
clean = lambda s: re.sub(r"\s+", " ", s.replace("\xa0", " ")).strip()

def paragraphs(path):
    x = zipfile.ZipFile(path).read("word/document.xml").decode("utf8")
    for p in re.findall(r"<w:p[ >].*?</w:p>", x, re.S):
        runs = re.findall(r"<w:r[ >].*?</w:r>", p, re.S)
        text = "".join(html.unescape("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", r, re.S))) for r in runs)
        hl = any(re.search(r"<w:highlight w:val=\"(?!none)", r) and re.search(r"<w:t[^>]*>[^<]*\S", r) for r in runs)
        yield clean(text), hl

def parse(path, topic, prefix):
    qs, cur = [], None
    for t, hl in list(paragraphs(path))[1:]:
        if not t: continue
        m = NUM.match(t)
        if m:
            cur = {"num": int(m.group(1)), "q": clean(m.group(2)), "opts": []}; qs.append(cur); continue
        if cur is None: continue
        if not cur["opts"] and not hl and t.startswith("״"):  # ציטוט שהוא המשך של גוף השאלה
            cur["q"] += " " + t; continue
        cur["opts"].append([LET.sub("", t), hl])
    out = []
    for c in qs:
        right = [o for o in c["opts"] if o[1]]
        assert len(right) == 1 and len(c["opts"]) >= 2, (c["num"], c["q"], len(right), len(c["opts"]))
        pos = [o[1] for o in c["opts"]].index(True)
        out.append({"id": f"{prefix}{c['num']:03d}", "num": c["num"], "topic": topic, "subtopic": "", "q": c["q"], "a": right[0][0],
            "wrong": [o[0] for o in c["opts"] if not o[1]], "exp": "", "hint": "", "level": "", "source": "", "img": "", "pos": pos})
    return out

if __name__ == "__main__":
    qs = parse(sys.argv[1], sys.argv[3] if len(sys.argv) > 3 else "פו״ש", sys.argv[4] if len(sys.argv) > 4 else "f")
    json.dump(qs, open(sys.argv[2], "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(len(qs), "שאלות;", sorted({len(q["wrong"]) for q in qs}), "מספר טעויות")
