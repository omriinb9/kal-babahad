"""ממיר קובץ טקסט של שאלות אמריקאיות לקובץ questions.js של האפליקציה.

פורמט הקלט (כל שאלה):
    11. נוסח השאלה?
    א. אפשרות
    ב. אפשרות
    תשובה: ג. האפשרות הנכונה
    ד. אפשרות
    הסבר:
    שורה אחת או יותר של הסבר

כותרת נושא (רשות): שורה שמתחילה ב"נושא:" חלה על כל השאלות שאחריה.
שימוש: python3 parse_questions.py input.txt questions.js
"""
import json, re, sys

Q_RE = re.compile(r"^\s*(\d+)\s*[.)]\s*(.+)$")
OPT_RE = re.compile(r"^\s*(?:(תשובה)\s*[:：]\s*)?([אבגדהו])\s*[.)]\s*(.+)$")
TOPIC_RE = re.compile(r"^\s*נושא\s*[:：]\s*(.+)$")
EXP_RE = re.compile(r"^\s*הסבר\s*[:：]?\s*(.*)$")


def parse(text):
    out, cur, topic, mode = [], None, "כללי", None

    def close():
        if cur and cur["opts"]:
            right = [o for o in cur["opts"] if o[1]]
            if len(right) != 1:
                print(f"אזהרה: בשאלה {cur['num']} נמצאו {len(right)} תשובות מסומנות, דילגתי", file=sys.stderr)
                return
            out.append({
                "id": "n" + cur["num"], "num": int(cur["num"]), "topic": cur["topic"], "subtopic": "",
                "q": cur["q"].strip(), "a": right[0][0],
                "wrong": [o[0] for o in cur["opts"] if not o[1]],
                "exp": "\n".join(cur["exp"]).strip(), "hint": "", "level": "", "source": "", "img": "",
            })

    for line in text.splitlines():
        if not line.strip():
            continue
        m = TOPIC_RE.match(line)
        if m:
            close(); cur = None; topic = m.group(1).strip(); mode = None; continue
        m = Q_RE.match(line)
        if m and (cur is None or mode == "exp" or cur["opts"]):
            close()
            cur = {"num": m.group(1), "q": m.group(2), "opts": [], "exp": [], "topic": topic}
            mode = "q"; continue
        if cur is None:
            continue
        m = EXP_RE.match(line)
        if m and mode != "exp":
            mode = "exp"
            if m.group(1): cur["exp"].append(m.group(1).strip())
            continue
        if mode != "exp":
            m = OPT_RE.match(line)
            if m:
                cur["opts"].append([m.group(3).strip(), bool(m.group(1))]); mode = "opt"; continue
            if mode == "q":
                cur["q"] += " " + line.strip(); continue
            if mode == "opt" and cur["opts"]:
                cur["opts"][-1][0] += " " + line.strip(); continue
        else:
            cur["exp"].append(line.strip())
    close()
    return out


if __name__ == "__main__":
    qs = parse(open(sys.argv[1], encoding="utf-8").read())
    js = "window.QUESTIONS = " + json.dumps(qs, ensure_ascii=False, indent=1).replace("<", "\\u003c") + ";\n"
    open(sys.argv[2], "w", encoding="utf-8").write(js)
    print(f"{len(qs)} שאלות נטענו")
