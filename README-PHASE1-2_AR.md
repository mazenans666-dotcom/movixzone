# MovixZone — Phase 1/2

تم تطوير المشروع الحالي بدون إعادة بنائه من الصفر.

## التشغيل
1. انسخ `.env.example` إلى `.env` وعدّل بيانات MySQL.
2. شغّل MySQL/XAMPP.
3. من مجلد المشروع:
   `npm install`
4. شغّل:
   `npm start`
5. افتح `http://localhost:3000`.

## TMDB
ضع `TMDB_API_KEY` في `.env`. المفتاح يبقى على السيرفر فقط.

## قاعدة البيانات
عند بدء السيرفر يتم إنشاء/تحديث الجداول الأساسية تلقائيًا. توجد أيضًا:
`database/migration_phase1_phase2.sql`

## الميزات
- Server-side search/filter/pagination.
- Coming Soon.
- جلسات دخول محفوظة في MySQL.
- Favorites / My List.
- Continue Watching للـHTML5 video المباشر.
- Profile.
- Link reports + rate limit.
- TMDB enrichment/trailer fields.
- 404.
