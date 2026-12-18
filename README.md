# AmeEnFlix Server — সহজ নির্দেশনা

এই server চালু হলে admin-রা নিজের ফোন থেকে video ছাড়লেই সবার ফোনে আসবে,
views সব ফোন মিলে একবার করে গুনবে, comment-ও সবার কাছে যাবে।

**গুরুত্বপূর্ণ:** এখনো কোনো server চালু নেই। নিচের ধাপে তুমি নিজে free hosting
account খুলে এই ফাইলগুলো তুললেই server চালু হবে। তোমার hosting password
কাউকে দেবে না, chat-এও পাঠাবে না।

## ধাপ ১ — Free hosting account খোলো (Render)
1. ব্রাউজারে `render.com` খুলে **Get Started** চাপ দাও, নিজের Gmail দিয়ে account খোলো।
2. **New +** → **Web Service** চাপ দাও।
3. এই zip-এর ফাইলগুলো GitHub-এ তুলে সেই repo বেছে নাও, অথবা Render-এর
   **Deploy an existing image / upload** অপশন থাকলে ফাইলগুলো upload করো।
   (GitHub account না থাকলে `github.com`-এ free account খুলে নতুন repository
   বানিয়ে `server.js`, `package.json`, `README.md` ফাইল তিনটা upload করো।)
4. সেটিংস: **Build Command** খালি রাখো, **Start Command**: `node server.js`,
   **Instance Type**: Free বেছে নাও।

## ধাপ ২ — গোপন তথ্য (Environment Variables) বসাও
Render-এর **Environment** অংশে এই তিনটা যোগ করো (নিজের মতো করে লেখো,
কাউকে দেখাবে না):
- `OWNER_EMAIL` = তোমার Gmail (app-এ যেটা দিয়ে owner login করো)
- `OWNER_PASSWORD` = তোমার নিজের বানানো শক্ত password
- `TOKEN_SECRET` = লম্বা এলোমেলো লেখা (যেমন ৪০টা অক্ষর-সংখ্যা মিশিয়ে)

তারপর **Create Web Service / Deploy** চাপ দাও। কয়েক মিনিটে একটা link পাবে,
যেমন `https://ameenflix.onrender.com` — এটাই তোমার server-এর ঠিকানা।

## ধাপ ৩ — App-এ server জুড়ে দাও
1. AmeEnFlix app খোলো, গোপন উপায়ে (Me-তে logo-তে ৫ বার tap) owner login করো।
2. **Server Settings**-এ যাও, server-এর link-টা বসাও।
3. **Test connection** চাপ দাও — "Server connected" এলে ঠিক আছে।
4. **Sync now** চাপ দাও — তোমার video-গুলো server-এ উঠে যাবে।

এরপর admin-দের ফোনেও একই server link বসিয়ে দিলে তারা নিজের ফোন থেকে
video ছাড়লেই সবার কাছে আসবে। Server link না বসালে app আগের মতোই
শুধু এই ফোনে (Local mode) চলবে।

## অন্য free hosting
- **Railway** (`railway.app`): New Project → Deploy from GitHub → একই ফাইল,
  একই তিনটা Environment Variable। Start command: `node server.js`
- **Fly.io** (`fly.io`): `fly launch` দিয়ে deploy, তারপর
  `fly secrets set OWNER_EMAIL=... OWNER_PASSWORD=... TOKEN_SECRET=...`
- **নিজের VPS** থাকলে: Node.js 18+ বসিয়ে `node server.js` চালাও,
  উপরের তিনটা env var দিয়ে।

## মনে রাখো
- Free hosting-এ server কিছুক্ষণ ব্যবহার না হলে ঘুমিয়ে যেতে পারে; প্রথম
  খুলতে একটু সময় লাগতে পারে, এটা স্বাভাবিক।
- তথ্য `data.json` ফাইলে থাকে। Free hosting-এ নতুন deploy দিলে ফাইল মুছে
  যেতে পারে — মাঝে মাঝে app থেকে **Sync now** চাপ দিলে video আবার উঠে যাবে।
  স্থায়ী রাখতে চাইলে পরে paid disk/database নিতে হবে।
- শুধু নিজের বা অনুমতি পাওয়া video-ই ছাড়ো। Phone-এর ভেতরের ফাইল
  (local video) server-এ যাবে না — online link (YouTube/MP4/HLS) লাগবে।
- Premium-এর টাকা app/server নিজে যাচাই করে না; আগের মতোই তুমি টাকা
  দেখে unlock code দেবে।
