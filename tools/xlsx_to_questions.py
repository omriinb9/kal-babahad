import openpyxl, json, sys
wb = openpyxl.load_workbook(sys.argv[1]); ws = wb["שאלות"]
rows = list(ws.iter_rows(values_only=True))
keys = ["topic","subtopic","q","a","w1","w2","w3","exp","hint","level","source","img"]
out = []
for i, r in enumerate(rows[1:], 1):
    if not r[2]: continue
    d = {k: (v if v is not None else "") for k, v in zip(keys, r)}
    d["id"] = "q%d" % i
    d["wrong"] = [x for x in (d.pop("w1"), d.pop("w2"), d.pop("w3")) if x]
    out.append(d)
js = "// נוצר אוטומטית מקובץ התבנית. שאלות לדוגמה בלבד.\nwindow.QUESTIONS = " + json.dumps(out, ensure_ascii=False, indent=1).replace("<", "\\u003c") + ";\n"
open(sys.argv[2], "w").write(js); print(len(out))
