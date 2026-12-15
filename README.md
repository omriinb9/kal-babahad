# קל בבה״ד

אפליקציית לימוד בכרטיסיות, בעברית ומימין לשמאל, בנויה קודם כול לטלפון.

## מבנה
- `index.html`, `styles.css`, `app.js`: האפליקציה עצמה (בלי שלב בנייה).
- `store.js`: שמירת נתונים. כרגע בדפדפן, בהמשך ב־Supabase.
- `questions.js`: מאגר השאלות. כרגע שאלות לדוגמה.
- `tools/parse_questions.py`: ממיר קובץ טקסט של שאלות אמריקאיות (מספור, א־ד, "תשובה:", "הסבר:") ל־`questions.js`.
- `tools/xlsx_to_questions.py`: ממיר את תבנית האקסל ל־`questions.js`.

## הרצה מקומית
פותחים את `index.html` בדפדפן.

## Supabase
1. ב־SQL Editor מריצים את `supabase/setup.sql` (בטוח להריץ שוב).
2. מגדירים קוד קורס וסיסמת מנהל (לא נשמרים בריפו):
   ```sql
   insert into public.app_secrets(k, v) values
     ('access_code', extensions.crypt('קוד-הקורס', extensions.gen_salt('bf'))),
     ('admin_pw',    extensions.crypt('סיסמת-מנהל', extensions.gen_salt('bf')))
   on conflict (k) do update set v = excluded.v;
   ```
3. ממלאים ב־`config.js` את Project URL ואת המפתח הציבורי (anon / publishable).

הטבלאות סגורות לגישה ישירה; האפליקציה ניגשת רק דרך פונקציות שבודקות קוד קורס, אסימון משתמש או סיסמת מנהל.
משתמש מזוהה לפי שם + קוד אישי, כך שההתקדמות נשמרת מכל מכשיר.
