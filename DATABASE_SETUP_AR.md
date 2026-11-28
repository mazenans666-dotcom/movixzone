# ربط المشروع بقاعدة بيانات السيرفر

1. انسخ `.env.example` إلى `.env` أو عدّل `.env` الموجود.
2. ضع بيانات MySQL الخاصة بالسيرفر في `DB_HOST` و`DB_PORT` و`DB_NAME` و`DB_USER` و`DB_PASSWORD`.
3. الملف `database/my_list.sql` موجود داخل المشروع ويتم استيراده تلقائيًا عند أول تشغيل إذا كانت جداول `works` فارغة.
4. بيانات التشغيل محفوظة في `episodes` و`episode_servers`، والبوسترات في `works.poster`.
5. شغّل: `npm install` ثم `npm start`.

لا تضع بيانات MySQL الحقيقية داخل Git أو ترسل ملف `.env` علنًا.
