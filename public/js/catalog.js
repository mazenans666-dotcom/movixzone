/*
 * MovixZone curated catalog: well-known, highly rated titles used for the
 * "Popular", "Top rated", "Anime", "Foreign movies" rows and for the hero slider.
 * Images come from TMDB's image CDN (poster w500/w780, backdrop w1280).
 * If an image is ever unavailable the UI shows a styled title card instead of a broken image.
 *
 * Row format:
 *   [key, arabicTitle, englishTitle, year, rating, genres, type, lang, posterPath, backdropPath, overview]
 */
(function () {
  var rows = [
    // ---------- Foreign movies ----------
    ["shawshank", "الخلاص من شاوشانك", "The Shawshank Redemption", "1994", 9.3, "دراما", "movie", "en", "/q6y0Go1tsGEsmtFryDOJo3dEmqu.jpg", "/kXfqcdQKsToO0OUXHcrrNCHDBzO.jpg", "مصرفي بريء يُحكم عليه بالسجن المؤبد، ويصنع داخل الأسوار صداقة وأملًا يغيّران مصيره."],
    ["godfather", "العراب", "The Godfather", "1972", 9.2, "جريمة، دراما", "movie", "en", "/3bhkrj58Vtu7enYsRolD1fZdja1.jpg", "/tmU7GeKVybMWFButWEGl2M4GeiP.jpg", "ملحمة عن عائلة كورليوني ومحاولة الأب تسليم إمبراطوريته لابنه المتردد."],
    ["darkknight", "فارس الظلام", "The Dark Knight", "2008", 9.0, "أكشن، جريمة", "movie", "en", "/qJ2tW6WMUDux911r6m7haRef0WH.jpg", "/nMKdUUepR0i5zn0y1T4CsSB5chy.jpg", "باتمان يواجه الجوكر الذي يغرق مدينة غوثام في الفوضى ويختبر حدود البطل."],
    ["lotr3", "سيد الخواتم: عودة الملك", "The Lord of the Rings: The Return of the King", "2003", 9.0, "مغامرة، فانتازيا", "movie", "en", "/rCzpDGLbOoPwLjy3OAm5NUPOTrC.jpg", "", "المعركة الأخيرة من أجل الأرض الوسطى بينما يقترب فرودو من جبل الهلاك."],
    ["schindler", "قائمة شندلر", "Schindler's List", "1993", 9.0, "دراما، تاريخ", "movie", "en", "/sF1U4EUQS8YHUYjNl3pMGNIQyr0.jpg", "", "قصة حقيقية لرجل أعمال أنقذ مئات اليهود خلال الحرب العالمية الثانية."],
    ["pulpfiction", "بالب فيكشن", "Pulp Fiction", "1994", 8.9, "جريمة، دراما", "movie", "en", "/d5iIlFn5s0ImszYzBPb8JPIfbXD.jpg", "", "حكايات متقاطعة من عالم الجريمة في لوس أنجلوس بأسلوب تارانتينو الفريد."],
    ["forrestgump", "فورست جامب", "Forrest Gump", "1994", 8.8, "دراما، رومانسي", "movie", "en", "/arw2vcBveWOVZr6pxd9XTd1TdQa.jpg", "", "رجل بسيط يعيش أحداثًا تاريخية كبرى ويحمل قلبًا نقيًا في كل مكان."],
    ["inception", "بداية", "Inception", "2010", 8.8, "خيال علمي، أكشن", "movie", "en", "/ljsZTbVsrQSqZgWeep2B1QiDKuh.jpg", "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg", "لص محترف يسرق الأسرار من داخل الأحلام ويُكلَّف بمهمة زرع فكرة في عقل هدف."],
    ["fightclub", "نادي القتال", "Fight Club", "1999", 8.8, "دراما، إثارة", "movie", "en", "/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg", "", "موظف ضجِر يؤسس نادي قتال سري مع رجل غامض فيتحول الأمر إلى ما هو أخطر."],
    ["matrix", "ماتريكس", "The Matrix", "1999", 8.7, "خيال علمي، أكشن", "movie", "en", "/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg", "/fNG7i7RqMErkcqhohV2a6cV1Ehy.jpg", "مبرمج يكتشف أن العالم الذي يعيش فيه محاكاة، وينضم إلى المقاومة."],
    ["interstellar", "إنترستيلر", "Interstellar", "2014", 8.7, "خيال علمي، مغامرة", "movie", "en", "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg", "/xJHokMbljvjADYdit5fK5VQsXEG.jpg", "رحلة عبر ثقب دودي للبحث عن عالم جديد ينقذ البشرية من الفناء."],
    ["seven", "سبعة", "Se7en", "1995", 8.6, "جريمة، غموض", "movie", "en", "/191nKfP0ehp3uIvWqgPbFmI4lv9.jpg", "", "محققان يلاحقان قاتلًا يختار ضحاياه وفق الخطايا السبع."],
    ["parasite", "طفيلي", "Parasite", "2019", 8.5, "دراما، إثارة", "movie", "en", "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", "/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg", "عائلة فقيرة تتسلل إلى حياة عائلة ثرية فتنقلب الأمور رأسًا على عقب."],
    ["gladiator", "المصارع", "Gladiator", "2000", 8.5, "أكشن، دراما", "movie", "en", "/ty8TGRuvJLPUmAR1H1nRIsgwvim.jpg", "", "قائد روماني خائن يتحول إلى مصارع ويسعى للانتقام من الإمبراطور."],
    ["prestige", "المنزلة", "The Prestige", "2006", 8.5, "غموض، دراما", "movie", "en", "/tRNlZbgNCNOpLpbPEz5L8G8A0JN.jpg", "", "ساحران متنافسان في لندن يدفعان ثمنًا باهظًا من أجل خدعة العمر."],
    ["whiplash", "ويبلاش", "Whiplash", "2014", 8.5, "دراما، موسيقى", "movie", "en", "/7fn624j5lj3xTme2SgiLCeuedmO.jpg", "", "عازف طبول شاب يصطدم بمدرّب قاسٍ يدفعه إلى حدود الكمال."],
    ["dune2", "كثيب: الجزء الثاني", "Dune: Part Two", "2024", 8.5, "خيال علمي، مغامرة", "movie", "en", "/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg", "/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg", "بول أتريديس يتحد مع الفريمن في حرب للانتقام وتحديد مصير أراكيس."],
    ["joker", "جوكر", "Joker", "2019", 8.4, "جريمة، دراما", "movie", "en", "/udDclJoHjfjb8Ekgsd4FDteOkCU.jpg", "/f5F4cRhQdUbyVbB5lTNCwUzD6BP.jpg", "كوميديان فاشل يغرق في الجنون حتى يصبح رمزًا للفوضى في غوثام."],
    ["endgame", "المنتقمون: نهاية اللعبة", "Avengers: Endgame", "2019", 8.4, "أكشن، خيال علمي", "movie", "en", "/or06FN3Dka5tukK1e9sl16pB3iy.jpg", "/7RyHsO4yDXtBv1zUU3mTpHeQ0d5.jpg", "الأبطال يجتمعون لمحاولة أخيرة لعكس ما فعله ثانوس بنصف الكون."],
    ["oppenheimer", "أوبنهايمر", "Oppenheimer", "2023", 8.3, "دراما، تاريخ", "movie", "en", "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg", "/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg", "قصة العالم الذي قاد مشروع مانهاتن وصنع أول قنبلة نووية."],
    ["topgun", "توب غن: مافريك", "Top Gun: Maverick", "2022", 8.2, "أكشن، دراما", "movie", "en", "/62HCnUTziyWcpDaBO2i1DX17ljH.jpg", "", "مافريك يعود لتدريب جيل جديد من الطيارين في مهمة شبه مستحيلة."],
    ["spiderman", "سبايدرمان: لا طريق للعودة", "Spider-Man: No Way Home", "2021", 8.2, "أكشن، مغامرة", "movie", "en", "/1g0dhYtq4irTY1GPXvft6k4YLjm.jpg", "/iQFcwSGbZXMkeyKrxbPnwnRo5fl.jpg", "بيتر باركر يطلب مساعدة دكتور سترينج فتنفتح أبواب الأكوان المتعددة."],
    ["batman", "ذا باتمان", "The Batman", "2022", 7.8, "أكشن، جريمة", "movie", "en", "/74xTEgt7R36Fpooo50r9T25onhq.jpg", "/b0PlSFdDwbyK0cf5RxwDpaOJQvQ.jpg", "في سنته الثانية يلاحق باتمان قاتلًا متسلسلًا يكشف فساد غوثام."],
    ["johnwick4", "جون ويك 4", "John Wick: Chapter 4", "2023", 7.7, "أكشن، إثارة", "movie", "en", "/vZloFAK7NmvMGKE7VkF5UHaz0I.jpg", "", "جون ويك يواجه المنظمة العليا في معركة أخيرة حول العالم."],
    ["avatar2", "أفاتار: طريق الماء", "Avatar: The Way of Water", "2022", 7.6, "خيال علمي، مغامرة", "movie", "en", "/t6HIqrRAclMCA60NsSmeqe9RmNV.jpg", "/8rpDcsfLJypbO6vREc0547VKqEv.jpg", "جيك سولي وعائلته يلجؤون إلى قبائل المحيط هربًا من تهديد جديد."],

    // ---------- Animation / cartoon ----------
    ["spirited", "المسافرة (الاختطاف)", "Spirited Away", "2001", 8.6, "أنيميشن، فانتازيا", "cartoon", "en", "/39wmItIWsg5sZMyRUHLkWBcuVCM.jpg", "", "فتاة صغيرة تعلق في عالم الأرواح وعليها إنقاذ والديها."],
    ["lionking", "الأسد الملك", "The Lion King", "1994", 8.5, "أنيميشن، عائلي", "cartoon", "en", "/sKCr78MXSLixwmZ8DyJLrpMsd15.jpg", "", "الأمير سيمبا يهرب من مملكته ثم يعود ليستعيد عرشه."],
    ["spiderverse", "سبايدرمان: عبر الأكوان", "Spider-Man: Across the Spider-Verse", "2023", 8.6, "أنيميشن، أكشن", "cartoon", "en", "/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg", "", "مايلز موراليس يعبر الأكوان ويجد نفسه أمام فريق من العناكب."],
    ["nemo", "البحث عن نيمو", "Finding Nemo", "2003", 8.2, "أنيميشن، عائلي", "cartoon", "en", "/eHuGQ10FUzK1mdOY69wF5pGgEf5.jpg", "", "سمكة مهرّج تعبر المحيط بحثًا عن ابنها الصغير."],
    ["ratatouille", "راتاتوي", "Ratatouille", "2007", 8.1, "أنيميشن، كوميديا", "cartoon", "en", "/t3vaWRPSf6WjDSamIkKDs1iQWna.jpg", "", "فأر موهوب يحلم بأن يصبح طاهيًا في أشهر مطاعم باريس."],
    ["incredibles", "ذا إنكريديبلز", "The Incredibles", "2004", 8.0, "أنيميشن، أكشن", "cartoon", "en", "/2LqaLgk4Z226KkgPJuiOQ58wvrm.jpg", "", "عائلة من الأبطال الخارقين تحاول العيش حياة عادية حتى يعود الخطر."],

    // ---------- Anime ----------
    ["aot", "هجوم العمالقة", "Attack on Titan", "2013", 9.1, "أكشن، دراما", "anime", "ja", "/8zbAoryWbtH0DKdev8abFAjdufy.jpg", "", "البشرية محاصرة خلف الأسوار من العمالقة، وإرين يقسم على إبادتهم."],
    ["fmab", "الكيميائي المعدني: الأخوية", "Fullmetal Alchemist: Brotherhood", "2009", 9.1, "مغامرة، فانتازيا", "anime", "ja", "/5ZFUEOULaVml7pQuXxhpR2SmVUw.jpg", "", "أخوان يبحثان عن حجر الفيلسوف لاستعادة ما فقداه بالكيمياء."],
    ["onepiece", "ون بيس", "One Piece", "1999", 8.9, "مغامرة، أكشن", "anime", "ja", "/fcXdJlbSdUEeMSJFsXKsznGwwok.jpg", "", "لوفي وطاقمه يبحرون في الجراند لاين بحثًا عن الكنز الأعظم."],
    ["demonslayer", "قاتل الشياطين", "Demon Slayer", "2019", 8.7, "أكشن، فانتازيا", "anime", "ja", "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg", "", "تانجيرو يصبح صائد شياطين لإنقاذ أخته التي تحولت إلى شيطانة."],
    ["naruto", "ناروتو شيبودن", "Naruto Shippuden", "2007", 8.7, "أكشن، مغامرة", "anime", "ja", "/zAYRe2bJxpWTVrwwmBc00VFkAf4.jpg", "", "ناروتو يعود أقوى لحماية قريته ومواجهة منظمة أكاتسوكي."],
    ["jjk", "جوجتسو كايسن", "Jujutsu Kaisen", "2020", 8.6, "أكشن، خارق", "anime", "ja", "/hFWP5HkbVEe40hrXgtCeQxoccHE.jpg", "", "طالب يبتلع إصبع لعنة قوية فيدخل عالم السحرة ومحاربة اللعنات."],
    ["spyfamily", "سباي × فاميلي", "Spy x Family", "2022", 8.6, "كوميديا، أكشن", "anime", "ja", "/3r4LYFuXrg3G8fepysr4xSLWnQL.jpg", "", "جاسوس وقاتلة وطفلة تقرأ الأفكار يشكلون عائلة مزيفة بأسرار كثيرة."],
    ["sololeveling", "سولو ليفلنج", "Solo Leveling", "2024", 8.3, "أكشن، فانتازيا", "anime", "ja", "/geCRueV3ElhRTr0xtJuEWJt6dJ1.jpg", "", "أضعف صياد في العالم يحصل على قوة غامضة تجعله يتطور بلا حدود."],

    // ---------- Series ----------
    ["breakingbad", "بريكنج باد", "Breaking Bad", "2008", 9.5, "جريمة، دراما", "series", "en", "/ggFHVNu6YYI5L9pCfOacjizRGt.jpg", "/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg", "مدرس كيمياء مريض بالسرطان يتحول إلى صانع مخدرات لتأمين مستقبل عائلته."],
    ["chernobyl", "تشيرنوبل", "Chernobyl", "2019", 9.3, "دراما، تاريخ", "series", "en", "/hlLXt2tOPT6RRnjiUmoxyG1LTFi.jpg", "", "إعادة سرد دقيقة لكارثة المفاعل النووي عام 1986 وما تبعها."],
    ["got", "صراع العروش", "Game of Thrones", "2011", 9.2, "فانتازيا، دراما", "series", "en", "/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg", "/suopoADq0k8YZr4dQXcU6pToj6s.jpg", "عائلات نبيلة تتصارع على العرش الحديدي بينما يتحرك خطر قديم في الشمال."],
    ["sherlock", "شيرلوك", "Sherlock", "2010", 9.1, "جريمة، غموض", "series", "en", "/7WTsnHkbA0FaG6R9twfFde0I9hl.jpg", "", "شيرلوك هولمز بنسخة حديثة في لندن برفقة الدكتور واتسون."],
    ["bcs", "بيتر كول سول", "Better Call Saul", "2015", 9.0, "جريمة، دراما", "series", "en", "/fC2HDm5t0kHl7mTm7jxMR31b7by.jpg", "", "رحلة المحامي جيمي ماكجيل قبل أن يصبح سول جودمان."],
    ["peaky", "بيكي بلايندرز", "Peaky Blinders", "2013", 8.8, "جريمة، دراما", "series", "en", "/vUUqzWa2LnHIVqkaKVlVGkVcZIW.jpg", "", "عصابة شلبي في برمنغهام بعد الحرب العالمية الأولى وصعودها للقمة."],
    ["stranger", "أشياء غريبة", "Stranger Things", "2016", 8.7, "خيال علمي، رعب", "series", "en", "/49WJfeN0moxb9IPfGn8AIqMGskD.jpg", "/56v2KjBlU4XaOv9rVYEQypROD7P.jpg", "اختفاء طفل في بلدة صغيرة يكشف أسرارًا خارقة وقوى من بُعد آخر."],
    ["dark", "دارك", "Dark", "2017", 8.7, "خيال علمي، غموض", "series", "en", "/apbrbWs8M9lyOpJYU5WXrpFbk1Z.jpg", "", "اختفاء أطفال في بلدة ألمانية يفتح أبواب السفر عبر الزمن."],
    ["moneyheist", "لا كاسا دي بابيل", "Money Heist", "2017", 8.2, "جريمة، إثارة", "series", "en", "/reEMJA1uzscCbkpeRJeTT2bjqUp.jpg", "", "عصابة بقيادة البروفيسور تنفذ أكبر عملية سطو في تاريخ إسبانيا."],
    ["wednesday", "وينزداي", "Wednesday", "2022", 8.1, "كوميديا، غموض", "series", "en", "/9PFonBhy4cQy7Jz20NpMygczOkv.jpg", "", "وينزداي آدامز تلتحق بأكاديمية نيفرمور وتحل لغز جرائم غامضة."]
  ];

  var TMDB = "https://image.tmdb.org/t/p";
  window.MZ_CATALOG = rows.map(function (r) {
    return {
      key: r[0], title: r[2], ar: r[1], en: r[2], year: r[3], rating: r[4], genres: r[5], type: r[6], lang: r[7],
      poster: r[8] ? (/^https?:\/\//i.test(r[8]) ? r[8] : TMDB + "/w500" + r[8]) : "",
      backdrop: r[9] ? (/^https?:\/\//i.test(r[9]) ? r[9] : TMDB + "/w1280" + r[9]) : "",
      overview: r[10], db: false
    };
  });
  // Titles chosen for the compact hero slider (have a backdrop image).
  window.MZ_HERO_KEYS = ["interstellar", "dune2", "darkknight", "breakingbad", "oppenheimer", "endgame"];
})();
