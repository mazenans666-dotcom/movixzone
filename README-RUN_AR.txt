تشغيل المشروع بضغطة واحدة
==========================

1) تأكد أن Node.js LTS مثبت على ويندوز.
2) تأكد أن XAMPP مثبت. الافتراضي C:\xampp.
3) افتح RUN.bat بدبل كليك.

RUN.bat يقوم تلقائيا بـ:
- اكتشاف XAMPP.
- تشغيل Apache وMySQL عبر xampp_start.exe.
- الانتظار حتى يصبح MySQL على 3306 جاهزا.
- تثبيت حزم Node.js أول مرة فقط.
- تشغيل server.js.
- الانتظار حتى يستجيب /api/health.
- فتح http://localhost:3000 في المتصفح.
- server.js نفسه يستورد database/my_list.sql تلقائيا عندما يكون جدول works فارغا.

لو XAMPP عندك في مكان مختلف:
- عدّل XAMPP_PATH داخل RUN.bat
أو
- عرف متغير النظام XAMPP_PATH بمسار XAMPP.

الإيقاف:
- استخدم STOP.bat.

ملاحظة:
- Apache ليس مطلوبا لتشغيل Express، لكن RUN.bat يشغله كما طلبت.
- MySQL مطلوب لأن المشروع متصل بقاعدة MySQL.
