
const express = require("express");
const path = require("path");
const helmet = require("helmet");

const app = express();

app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ملفات التصميم والصور
app.use(express.static(path.join(__dirname, "public")));

// صفحة تسجيل الدخول
app.get("/auth/login", (req, res) => {
  res.sendFile(path.join(__dirname, "views", "auth", "login.html"));
});

// صفحة إنشاء الحساب
app.get("/auth/register", (req, res) => {
  res.sendFile(path.join(__dirname, "views", "auth", "register.html"));
});

// الصفحة الرئيسية مؤقتًا
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "views", "pages", "index.html"));
});

// اختبار السيرفر
app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

// أي صفحة غير موجودة
app.use((req, res) => {
  res.status(404).send("الصفحة غير موجودة");
});

module.exports = app;
