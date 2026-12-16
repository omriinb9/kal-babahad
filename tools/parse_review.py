"""ממיר את טקסט שאלות החזרה (מתוך docx) לרשימת שאלות JSON, בלי להוסיף או לשנות תוכן.
שאלה = שורת שאלה (אפשר עם מספר בהתחלה), אפשרויות א-ה, אחת מהן עם "תשובה:", ואופציונלית "הסבר:" עד שורה ריקה.
שימוש: python3 parse_review.py in.txt out.json [שם נושא]"""
import json, re, sys
OPT = re.compile(r"^\s*(?:(תשובה)\s*[:：]\s*)?([אבגדהו])\s*[.)]\s*(.*)$")
ANS_ONLY = re.compile(r"^\s*תשובה\s*[:：]\s*(.+)$")
EXP = re.compile(r"^\s*הסבר\s*[:：]?\s*(.*)$")
NUM = re.compile(r"^\s*\d+\s*[.)]\s*")
clean = lambda s: re.sub(r"\s+", " ", s.replace("\xa0", " ")).strip()

def parse(lines, topic):
    qs, cur, mode = [], None, None
    def close():
        if cur and cur["opts"]:
            qs.append(cur)
    for raw in lines:
        if not raw.strip():
            if mode == "exp": mode = None
            continue
        if mode == "exp":
            cur["exp"].append(clean(raw)); continue
        m = EXP.match(raw)
        if m and cur and cur["opts"]:
            mode = "exp"
            if m.group(1).strip(): cur["exp"].append(clean(m.group(1)))
            continue
        m = OPT.match(raw)
        if m and cur is not None:
            cur["opts"].append([clean(m.group(3)), bool(m.group(1))]); mode = "opt"; continue
        m = ANS_ONLY.match(raw)  # תשובה בלי אות (השאלה האחרונה בקובץ)
        if m and cur is not None and cur["opts"]:
            cur["opts"].append([clean(m.group(1)), True]); mode = "opt"; continue
        if cur is not None and not cur["opts"]:
            cur["q"] += " " + clean(raw); continue
        close()
        cur = {"q": clean(NUM.sub("", raw)), "opts": [], "exp": []}; mode = "q"
    close()
    out = []
    for i, c in enumerate(qs, 1):
        right = [o for o in c["opts"] if o[1]]
        assert len(right) == 1, (i, c["q"])
        a = right[0][0]
        a = re.sub(r"^[אבגדהו]\s*[.)]\s+", "", a)  # "ד. ב. מכיוון.." בשאלה 43: אות כפולה בקובץ
        pos = [o[1] for o in c["opts"]].index(True)  # מקום התשובה הנכונה בסדר המקורי (האפשרויות נשארות בסדר הקובץ)
        out.append({"id": f"p{i:03d}", "num": i, "topic": topic, "subtopic": "", "q": c["q"], "a": a,
            "wrong": [o[0] for o in c["opts"] if not o[1]], "exp": "\n".join(c["exp"]),
            "hint": "", "level": "", "source": "", "img": "", "pos": pos})
    return out

if __name__ == "__main__":
    qs = parse(open(sys.argv[1], encoding="utf8").read().split("\n")[1:], sys.argv[3] if len(sys.argv) > 3 else "תו״ל")
    json.dump(qs, open(sys.argv[2], "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(len(qs), "שאלות;", sum(1 for q in qs if q["exp"]), "עם הסבר;", sorted({len(q["wrong"]) for q in qs}), "מספר טעויות")
