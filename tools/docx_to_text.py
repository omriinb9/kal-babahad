"""מחלץ טקסט מקובץ וורד (docx) לקובץ טקסט, פסקה בכל שורה. שימוש: python3 docx_to_text.py in.docx out.txt"""
import re, sys, zipfile
x = zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode("utf8")
import html
lines = []
for p in re.findall(r"<w:p[ >].*?</w:p>", x, re.S):
    lines.append(html.unescape("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", p, re.S))))
open(sys.argv[2], "w", encoding="utf8").write("\n".join(lines))
print(len(lines), "פסקאות")
