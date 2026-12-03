/*
 ============================================================================
  ADQ INCOME ZONE — TELEGRAM BOT  (Task Bot + 📱 NUMBER PANEL + 🌐 Language + 👮 Sub Admin)
 ============================================================================
  Render Environment:
    BOT_TOKEN                = BotFather token
    FIREBASE_SERVICE_ACCOUNT = service account JSON (পুরো JSON, এক লাইনে)
    EXPORT_SECRET            = (optional)
    --- Number Panel ---
    VOLTEX_API_KEY           = (V1) Voltex API key
    YESMS_API_KEY            = (V2) YE SMS authkey
    IVAS_API_KEY             = (V3) IVAS Developer API key (sk_live_...)
    IVAS_WEBHOOK_SECRET      = (V3, প্রস্তাবিত) IVAS Webhooks পেজের signing secret
    FORWARD_GROUP_ID         = (optional) OTP group post
    CHANNEL_URL / GET_NUMBER_URL / POLL_INTERVAL / MAX_PENDING = (optional)
    --- Language ---
    GOOGLE_TRANSLATE_KEY     = (optional) Google Cloud Translation API key
 ============================================================================
*/

import http from "http";
import https from "https";
import dns from "dns";
dns.setDefaultResultOrder("ipv4first");
import crypto from "crypto";
import { Telegraf, Markup } from "telegraf";
import admin from "firebase-admin";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import axios from "axios";
import FormData from "form-data";
import { createNumberPanel } from "./number_panel.js";
import { createI18n, LANGS, LANG_CODES, NT } from "./i18n.js";
import { createTools } from "./tools.js";
import { createShop } from "./shop.js";
import { createProof } from "./proof.js";
import { createBinancePay } from "./binancepay.js";

/* ------------------------------------------------------------------ */
/*  KEEP-ALIVE HTTP SERVER (Render + UptimeRobot)                      */
/* ------------------------------------------------------------------ */
const server = http
  .createServer((req, res) => {
    const url = String(req.url || "").split("?")[0];
    if (req.method === "POST" && url === "/ivas-webhook") {
      try { return NP.handleWebhook(req, res); }
      catch { res.writeHead(503); return res.end("starting"); }
    }
    if (req.method === "POST" && url === "/binancepay-webhook") {
      try {
        if (typeof BP !== "undefined" && BP?.handleWebhook) return BP.handleWebhook(req, res);
        res.writeHead(503); return res.end("starting");
      } catch { res.writeHead(503); return res.end("starting"); }
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ADQ Bot is alive ✅");
  })
  .listen(process.env.PORT || 3000);

/* ------------------------------------------------------------------ */
/*  ENV + FIREBASE                                                     */
/* ------------------------------------------------------------------ */
const BOT_TOKEN = (process.env.BOT_TOKEN || "").trim();
if (!BOT_TOKEN) {
  console.error("❌ BOT_TOKEN সেট করা নেই।");
  process.exit(1);
}
if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error("❌ FIREBASE_SERVICE_ACCOUNT সেট করা নেই।");
  process.exit(1);
}
const EXPORT_SECRET = process.env.EXPORT_SECRET || BOT_TOKEN;
// 📦 Storage Chat: copyMessage দিয়ে রিপোর্ট পাঠাতে ব্যবহার হবে (ঐচ্ছিক)
// Telegram group/channel-এর ID দিন (যেমন -1001234567890) অথবা নিজের user ID
// না দিলে সরাসরি sendDocument দিয়ে পাঠানো হবে (লিংক ছাড়াই)
const STORAGE_CHAT_ID = (process.env.STORAGE_CHAT_ID || "").trim();
if (STORAGE_CHAT_ID) {
  console.log(`📦 Storage Chat: ${STORAGE_CHAT_ID} — copyMessage মোড চালু`);
} else {
  console.log("📦 Storage Chat: সেট নেই — সরাসরি sendDocument মোড");
}

let sa;
try {
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"') && raw[1] === "{")) {
    raw = raw.slice(1, -1);
  }
  sa = JSON.parse(raw);
} catch (e) {
  console.error("❌ FIREBASE_SERVICE_ACCOUNT সঠিক JSON নয়:", e.message);
  process.exit(1);
}
if (!sa.private_key || !sa.client_email || !sa.project_id) {
  console.error("❌ Service account JSON অসম্পূর্ণ (private_key / client_email / project_id লাগবে)।");
  process.exit(1);
}
sa.private_key = sa.private_key.replace(/\\n/g, "\n");
admin.initializeApp({
  credential: admin.credential.cert(sa),
  storageBucket: `${sa.project_id}.firebasestorage.app`,
});
const db = admin.firestore();
const { FieldValue, Timestamp } = admin.firestore;

const bot = new Telegraf(BOT_TOKEN, {
  handlerTimeout: Infinity,
  telegram: {
    agent: new https.Agent({
      keepAlive: true,
      maxSockets: 50,
      maxFreeSockets: 10,
      timeout: 120000,
      family: 4,
    }),
  },
});

// 🔁 Telegram API retry — ETIMEDOUT / socket hang up / network error-এ ৪ বার চেষ্টা
const tgRetry = async (fn, label = "tg") => {
  let lastErr;
  for (let i = 1; i <= 4; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const msg = String(e.message || "");
      const isNet = /ETIMEDOUT|socket hang up|ECONNRESET|EPIPE|EFATAL|ENETUNREACH|EAI_AGAIN|timeout/i.test(msg);
      console.error(`[${label}] attempt ${i}/4 failed:`, msg.slice(0, 140));
      if (!isNet || i === 4) throw e;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
  throw lastErr;
};

/* ------------------------------------------------------------------ */
/*  CONSTANTS                                                          */
/* ------------------------------------------------------------------ */
const BTN = {
  task: "📋 Task Submit",
  balance: "💰 Balance",
  withdraw: "💸 Withdraw",
  leaderboard: "🏆 Leaderboard",
  profile: "👤 Profile",
  history: "📜 History",
  refer: "🎁 Refer",
  number: "📱 NUMBER PANEL",
  shop: "🛍 ADQ-SHOP",
  transfer: "🔄 Balance Transfer",
  binance: "🪙 Binance Pay",
  lang: "🌐 Language",
};
const ABTN = {
  stats: "📊 Stats",
  users: "👥 Users",
  files: "📥 All Files",
  wd: "💸 Withdrawals",
  bc: "📢 Broadcast",
  settings: "⚙️ Settings",
  tasks: "🎯 Tasks",
  manage: "👤 User Manage",
  back: "🔙 User Menu",
  panel: "🛠️ Admin Panel",
  otp: "📱 OTP Admin",
  subs: "👮 Sub Admins",
};

// Sub Admin-কে যে যে ফিচারের অনুমতি দেওয়া যায়
const PERMS = {
  stats: "📊 Stats",
  users: "👥 Users",
  files: "📥 All Files",
  process: "🎯 Process Good",
  wd: "💸 Withdrawals",
  bc: "📢 Broadcast",
  settings: "⚙️ Settings",
  tasks: "🎯 Tasks",
  manage: "👤 User Manage",
  otp: "📱 OTP Admin",
  shop: "🛍 Shop",
  storage: "🗄 Storage",
  proof: "📣 Payment Proof",
};

// Telegram button রঙ: "success" = সবুজ, "danger" = লাল, "primary" = নীল
const COLORS = ["primary", "success", "danger"];
const getRandomColor = () => COLORS[Math.floor(Math.random() * COLORS.length)];
const kbBtn = (label) => ({ text: label, style: getRandomColor() });
const ib = (text, data, style) => ({ text, callback_data: data, style: style || getRandomColor() });
const ALL_LABELS = new Set([...Object.values(BTN), ...Object.values(ABTN)]);

const METHODS = { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", binance: "Binance" };
const FILE_EXTS = ["xlsx", "xls", "csv", "txt", "tsv"];
const MAX_FILE = 15 * 1024 * 1024;
const ERR_MSG = "❌ কিছু একটা সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।";
const CLOSED_SHOW_DAYS = 7; // শেষ হওয়া task ইউজারের লিস্টে কতদিন "Closed" দেখাবে

const buildMainMenu = (isStaff) => {
  const rows = [
    [BTN.task, BTN.balance],
    [BTN.withdraw, BTN.leaderboard],
    [BTN.profile, BTN.history],
    [BTN.refer, BTN.number],
    [BTN.shop, BTN.transfer],
    [BTN.binance, BTN.lang],
  ];
  if (isStaff) rows.push([ABTN.panel]);
  return Markup.keyboard(rows.map((row) => row.map(kbBtn))).resize();
};

/* ------------------------------------------------------------------ */
/*  HELPERS                                                            */
/* ------------------------------------------------------------------ */
const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const toDate = (v) => {
  try {
    if (!v) return null;
    if (typeof v.toDate === "function") return v.toDate();
    if (v instanceof Date) return v;
    if (typeof v === "number") return new Date(v);
  } catch {
    /* ignore */
  }
  return null;
};

const fmtDate = (v) => {
  const d = toDate(v);
  if (!d || isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const money = (n) => {
  const r = Math.round((Number(n) || 0) * 1000) / 1000;
  return r.toFixed(3).replace(/\.?0+$/, "");
};
const tk = (n) => `৳${money(n)}`;
const round2 = (n) => Math.round(n * 100) / 100;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bn2en = (s) => String(s).replace(/[০-৯]/g, (d) => "০১২৩৪৫৬৭৮৯".indexOf(d));
const norm = (v) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const extOf = (name) => (String(name || "").split(".").pop() || "").toLowerCase();
const kbx = (kb) => ({ parse_mode: "HTML", reply_markup: kb.reply_markup });
const HDR = "<code>━━━━━━━━━━━━━━━━━━</code>";
const hd = (icon, title) => `${icon} <b>${title}</b>\n${HDR}`;

const genReferCode = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "ADQ";
  for (let i = 0; i < 5; i++) s += chars[crypto.randomInt(chars.length)];
  return s;
};

async function edit(ctx, text, kb) {
  const extra = { parse_mode: "HTML", ...(kb ? { reply_markup: kb.reply_markup } : {}) };
  try {
    await ctx.editMessageText(text, extra);
  } catch (e) {
    const m = e.description || e.message || "";
    if (/not modified/i.test(m)) return;
    console.error("edit failed:", m);
    await ctx.reply(text, extra);
  }
}
// callback হলে edit, নইলে নতুন মেসেজ
const screen = (ctx, text, kb) => (ctx.callbackQuery ? edit(ctx, text, kb) : ctx.reply(text, kbx(kb)));

async function sendLong(ctx, text, extra = {}) {
  const chunks = [];
  let cur = "";
  for (const line of text.split("\n")) {
    if ((cur + line + "\n").length > 3800) {
      chunks.push(cur);
      cur = "";
    }
    cur += line + "\n";
  }
  if (cur.trim()) chunks.push(cur);
  for (let i = 0; i < chunks.length; i++) {
    await ctx.reply(chunks[i], { parse_mode: "HTML", ...(i === chunks.length - 1 ? extra : {}) });
  }
}

async function dm(userId, text) {
  if (!/^\d+$/.test(String(userId))) return false;
  try {
    await bot.telegram.sendMessage(Number(userId) || userId, text, { parse_mode: "HTML" });
    return true;
  } catch (e) {
    console.error(`DM failed (${userId}):`, e.description || e.message);
    return false;
  }
}

async function commitOps(ops, size = 400) {
  for (let i = 0; i < ops.length; i += size) {
    const b = db.batch();
    for (const op of ops.slice(i, i + size)) op(b);
    await b.commit();
  }
}

/* ---- sessions ---- */
const sessRef = (id) => db.collection("telegram_sessions").doc(String(id));
const getSession = async (id) => {
  const s = await sessRef(id).get();
  return s.exists ? s.data() : null;
};
const setSession = (id, data) => sessRef(id).set({ ...data, updatedAt: Timestamp.now() });
const clearSession = (id) => sessRef(id).delete();

/* ---- users + roles ---- */
const userRef = (id) => db.collection("users").doc(String(id));
const getUser = async (id) => {
  const s = await userRef(id).get();
  return s.exists ? { id: s.id, ...s.data() } : null;
};
// can(id, perm): মূল Admin সবকিছু পারে; Sub Admin শুধু যেটার অনুমতি পেয়েছে; perm না দিলে শুধু মূল Admin
async function can(id, perm) {
  const u = await getUser(id);
  if (!u) return false;
  if (u.role === "admin") return true;
  return u.role === "subadmin" && !!perm && u.perms?.[perm] === true;
}
const isOwner = async (id) => (await getUser(id))?.role === "admin";
const isStaff = async (id) => {
  const r = (await getUser(id))?.role;
  return r === "admin" || r === "subadmin";
};
const userKb = async (id) => kbx(buildMainMenu(await isStaff(id)));

// অ্যাডমিন প্যানেল এখন একটাই inline hub — রিপ্লাই কিবোর্ডে শুধু মূল মেনু থাকে
async function adminMenuFor(id) {
  return buildMainMenu(await isStaff(id));
}

async function needUser(ctx) {
  const u = await getUser(ctx.from.id);
  if (!u) {
    await ctx.reply("⚠️ আগে /start দিয়ে অ্যাকাউন্ট তৈরি করুন।");
    return null;
  }
  return u;
}

/* ---- wrappers ---- */
const safe = (fn) => async (ctx, next) => {
  try {
    await fn(ctx, next);
  } catch (e) {
    console.error("handler error:", e);
    try {
      if (ctx.callbackQuery) await ctx.answerCbQuery("❌ সমস্যা হয়েছে").catch(() => {});
      await ctx.reply(ERR_MSG);
    } catch {
      /* ignore */
    }
  }
};

const adminOnly = (fn, perm) =>
  safe(async (ctx, next) => {
    if (!(await can(ctx.from.id, perm))) {
      return ctx.reply("❌ Unknown command.", await userKb(ctx.from.id));
    }
    return fn(ctx, next);
  });

const adminCb = (fn, perm) =>
  safe(async (ctx, next) => {
    if (!(await can(ctx.from.id, perm))) {
      return ctx.answerCbQuery("❌ Unknown command.", { show_alert: true });
    }
    return fn(ctx, next);
  });

const HUB = new Map();
function hubHears(label, handler) {
  bot.hears(label, handler);
  HUB.set(label, handler);
}

const busy = new Set();
function runBg(ctx, fn, lock = true) {
  const key = String(ctx.from.id);
  if (lock && busy.has(key)) {
    return ctx.reply("⏳ আগের কাজ এখনো চলছে, একটু অপেক্ষা করুন।");
  }
  if (lock) busy.add(key);
  fn()
    .catch(async (e) => {
      console.error("background error:", e);
      try {
        await ctx.reply(ERR_MSG);
      } catch {
        /* ignore */
      }
    })
    .finally(() => {
      if (lock) busy.delete(key);
    });
}

/* ---- tasks ---- */
function taskState(t) {
  const now = Date.now();
  const s = toDate(t.startTime);
  const e = toDate(t.endTime);
  if (s && now < s.getTime()) return "upcoming";
  if (e && now > e.getTime()) return "closed";
  return "open";
}
const stateEmoji = { open: "🟢", upcoming: "🟡", closed: "🔴" };
const stateText = { open: "🟢 চলছে (Open)", upcoming: "🟡 এখনো শুরু হয়নি", closed: "🔴 শেষ (Closed)" };

// ইউজারের জন্য: চলমান + আসন্ন + সম্প্রতি শেষ হওয়া (Closed দেখাবে)
async function fetchTasks() {
  const snap = await db.collection("tasks").where("active", "==", true).get();
  const now = Date.now();
  const keep = CLOSED_SHOW_DAYS * 86400000;
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((t) => {
      const e = toDate(t.endTime);
      return !e || now - e.getTime() < keep;
    })
    .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
}
const fetchOpenTasks = async () => (await fetchTasks()).filter((t) => taskState(t) === "open");

const pad2 = (n) => String(n).padStart(2, "0");
function leftText(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  return `${d ? d + "d " : ""}${pad2(h)}:${pad2(m)}:${pad2(x)}`;
}
function taskText(t) {
  const ms = [...(t.milestones || [])].sort((a, b) => a.target - b.target);
  const st = taskState(t);
  const e = toDate(t.endTime), sT = toDate(t.startTime);
  let count = "";
  if (st === "open" && e) count = `\n⏳ বাকি সময়: <b>${leftText(e.getTime() - Date.now())}</b>`;
  else if (st === "upcoming" && sT) count = `\n⏳ শুরু হতে: <b>${leftText(sT.getTime() - Date.now())}</b>`;
  let s = `${hd("📋", esc(t.title))}\n${stateText[st]}${count}\n\n${esc(t.description || "")}\n\n💰 <b>Rate:</b> ৳${money(t.pricePerAccount)}/account\n`;
  if (ms.length) {
    s += `🔥 <b>Milestones:</b>\n${ms.map((m) => `  • ${m.target}+ = ৳${money(m.price)}`).join("\n")}\n`;
  }
  s += `\n⏰ শুরু: ${fmtDate(t.startTime)}\n⏰ শেষ: ${fmtDate(t.endTime)}\n`;
  if (t.rules) s += `\n📜 <b>Rules:</b>\n${esc(t.rules)}`;
  return s.slice(0, 4000);
}
const taskUserKb = (t) => {
  const st = taskState(t);
  return Markup.inlineKeyboard([
    [st === "open" ? ib("Submit File", `sub:${t.id}`, "success") : ib(st === "upcoming" ? "⏳ Not started" : "🔴 Closed", `sub:${t.id}`, "danger")],
    [ib("⬅️ Back", `task_plat:${t.platform || "Other"}`, "danger")],
  ]);
};

/* ---- 🔄 LIVE VIEW: গুরুত্বপূর্ণ মেসেজ নিজে নিজে আপডেট হয় (ব্যালেন্স, কাউন্টডাউন ইত্যাদি) ---- */
const live = new Map();
const LIVE_MAX = 200, LIVE_LIFE = 15 * 60 * 1000;
let liveFlood = 0;
function liveReg(chatId, mid, build, ms = 6000) {
  const mine = [...live.entries()].filter(([, v]) => v.chatId === chatId);
  if (mine.length >= 3) live.delete(mine[0][0]);
  if (live.size >= LIVE_MAX) live.delete(live.keys().next().value);
  live.set(`${chatId}:${mid}`, { chatId, mid, build, ms, last: Date.now(), born: Date.now(), hash: "" });
}
async function liveTick() {
  if (Date.now() < liveFlood || !live.size) return;
  const now = Date.now();
  let n = 0;
  for (const [key, v] of [...live]) {
    if (!live.has(key)) continue;
    if (now - v.born > LIVE_LIFE) { live.delete(key); continue; }
    if (now - v.last < v.ms) continue;
    if (n >= 15) break;
    v.last = now;
    try {
      const out = await v.build();
      if (!out) { live.delete(key); continue; }
      const h = out.text + JSON.stringify(out.kb?.reply_markup || "");
      if (h === v.hash) continue;
      n++;
      await bot.telegram.editMessageText(v.chatId, v.mid, undefined, out.text, {
        parse_mode: "HTML", ...(out.kb ? { reply_markup: out.kb.reply_markup } : {}), link_preview_options: { is_disabled: true },
      });
      v.hash = h;
    } catch (e) {
      const d = String(e.description || e.message || "");
      if (/not modified/i.test(d)) continue;
      const m = d.match(/retry after (\d+)/i);
      if (m) { liveFlood = Date.now() + (parseInt(m[1]) + 1) * 1000; return; }
      if (/message to edit not found|chat not found|can't be edited|blocked|MESSAGE_ID_INVALID/i.test(d)) live.delete(key);
    }
  }
}

const DEFAULT_FIELDS = [
  { key: "uid", label: "UID" },
  { key: "password", label: "Password" },
  { key: "twoFA", label: "2FA" },
];

/* ---- file parsing ---- */
function isSpaceProneField(field) {
  const raw = (String(field?.key || "") + " " + String(field?.label || "")).toLowerCase();
  const compact = raw.replace(/[\s_\-.:]+/g, "");
  if (!/2fast|2face/.test(compact)) {
    if (compact.includes("2fa") || compact.includes("twofa") || compact.includes("twofactor") ||
        compact.includes("2factor") || compact.includes("2step") || compact.includes("twostep") ||
        compact.includes("totp") || compact.includes("authenticator") || compact.includes("otp") ||
        /2f$/.test(compact)) return true;
  }
  return ["token", "cookie", "session", "backupcode"].some((k) => compact.includes(k));
}

function mergeParts(parts, fields, joinChar) {
  const cols = fields.length;
  if (cols < 1 || parts.length <= cols) return parts;
  const prone = [];
  fields.forEach((f, i) => { if (isSpaceProneField(f)) prone.push(i); });
  let target = prone.length ? prone[prone.length - 1] : cols - 1;
  if (target >= cols) target = cols - 1;
  const after = cols - 1 - target;
  if (after === 0) return [...parts.slice(0, target), parts.slice(target).join(joinChar)];
  return [
    ...parts.slice(0, target),
    parts.slice(target, parts.length - after).join(joinChar),
    ...parts.slice(parts.length - after),
  ];
}

function splitLine(line, cols, fields) {
  cols = Math.max(1, cols || 3);
  let delim, type;
  if (line.includes("\t")) { delim = "\t"; type = "strong"; }
  else if (line.includes("|")) { delim = "|"; type = "strong"; }
  else if (line.includes(",")) { delim = ","; type = "strong"; }
  else if (/\s{2,}/.test(line)) { delim = /\s{2,}/; type = "multi"; }
  else { delim = /\s+/; type = "single"; }
  let parts = line.split(delim).map((p) => String(p ?? "").trim());
  if (type === "multi" && parts.length < cols) {
    parts = line.trim().split(/\s+/).map((p) => p.trim());
    type = "single";
  }
  if (parts.length > cols) parts = mergeParts(parts, fields, type === "strong" ? String(delim) : " ");
  return parts;
}

function parseTable(buf, ext) {
  if (ext === "xlsx" || ext === "xls") {
    const wb = XLSX.read(buf, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) return [];
    return XLSX.utils
      .sheet_to_json(ws, { header: 1, defval: "", raw: true })
      .map((r) => r.map((c) => String(c ?? "").trim()));
  }
  const text = buf.toString("utf8").replace(/^\uFEFF/, "");
  if (ext === "csv") {
    const wb = XLSX.read(text, { type: "string", raw: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) return [];
    return XLSX.utils
      .sheet_to_json(ws, { header: 1, defval: "", raw: true })
      .map((r) => r.map((c) => String(c ?? "").trim()));
  }
  return text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean).map((l) => [l]);
}

function extractBadValues(buf, ext) {
  const set = new Set();
  const add = (v) => {
    const n = norm(v);
    if (n) set.add(n);
  };
  if (ext === "xlsx" || ext === "xls") {
    const wb = XLSX.read(buf, { type: "buffer" });
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "", raw: true });
      for (const r of rows) for (const c of r) add(c);
    }
  } else {
    const text = buf.toString("utf8").replace(/^\uFEFF/, "");
    for (const line of text.split(/\r?\n/)) {
      add(line);
      for (const p of line.split(/[\t|,;\s]+/)) add(p);
    }
  }
  return set;
}

async function downloadTg(ctx, fileId) {
  const link = await ctx.telegram.getFileLink(fileId);
  const res = await fetch(link.href);
  if (!res.ok) throw new Error(`download failed ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/* ---- tmpfile.link upload (7 দিন সচল, 100MB পর্যন্ত) ---- */
async function uploadToTfLink(buffer, filename) {
  try {
    const form = new FormData();
    form.append("file", buffer, filename);

    const res = await axios.post("https://tmpfile.link/api/upload", form, {
      headers: {
        ...form.getHeaders(),
        Accept: "application/json",
        "User-Agent": "ADQ-Bot/1.0 (Telegram Bot)",
      },
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      timeout: 120000,
    });

    const link = res.data?.downloadLinkEncoded || res.data?.downloadLink;
    if (link) return { link };
    throw new Error("Upload failed: " + JSON.stringify(res.data));
  } catch (error) {
    console.error("tmpfile.link Upload Error:", error.response?.status, JSON.stringify(error.response?.data) || error.message);
    return null;
  }
}

function rowKeyOf(task, item, cells) {
  if (Array.isArray(task?.dupKeys) && task.dupKeys.length) {
    const v = task.dupKeys.map((k) => norm(item?.[k]));
    return v.some(Boolean) ? v.join("\u00a7") : "";
  }
  const fields = task?.fields?.length ? task.fields : DEFAULT_FIELDS;
  const arr = Array.isArray(cells) && cells.length ? cells : fields.map((f) => item?.[f.key]);
  const vals = arr.map(norm);
  while (vals.length && !vals[vals.length - 1]) vals.pop();
  return vals.some(Boolean) ? vals.join("\u00a7") : "";
}

/* ------------------------------------------------------------------ */
/*  🌐 LANGUAGE                                                        */
/* ------------------------------------------------------------------ */
const I18N = createI18n({ db, labels: ALL_LABELS, langLabel: BTN.lang });

function langKb() {
  const btns = LANGS.map(([code, flag, name]) => ib(`${NT}${flag} ${name}`, `lang:${code}`, code === "bn" || code === "en" ? "success" : "primary"));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  return Markup.inlineKeyboard(rows);
}
const sendLangPicker = (ctx) =>
  ctx.reply(`${NT}🌐 <b>Choose your language · ভাষা বেছে নিন</b>\n\n<i>Menu, buttons & messages will change to your language.</i>`, kbx(langKb()));

async function cmdLanguage(ctx) {
  if (!(await needUser(ctx))) return;
  return sendLangPicker(ctx);
}

bot.action(
  /^lang:([a-z]{2})$/,
  safe(async (ctx) => {
    const code = ctx.match[1];
    if (!LANG_CODES.has(code)) return ctx.answerCbQuery();
    const u = await getUser(ctx.from.id);
    if (!u) return ctx.answerCbQuery("/start", { show_alert: true });
    await userRef(ctx.from.id).update({ lang: code });
    I18N.setLang(ctx.from.id, code);
    await ctx.answerCbQuery("✅").catch(() => {});
    await ctx.deleteMessage().catch(() => {});
    return ctx.reply("✅ ভাষা সেট হয়েছে।\n\n📱 <b>মেইন মেনু</b>", await userKb(ctx.from.id));
  })
);

bot.command("i18ntest", adminOnly(async (ctx) => {
  const r = await I18N.diag();
  return ctx.reply(`🌐 Translate Test\n\nGoogle API Key: ${r.officialKey ? "✅" : "❌ (ফ্রি endpoint)"}\nbn→en: ${r.en || "❌ ব্যর্থ"}\nbn→hi: ${r.hi || "❌ ব্যর্থ"}\n${r.lastErr ? "\nসর্বশেষ error: " + r.lastErr : ""}`);
}));

/* ------------------------------------------------------------------ */
/*  GLOBAL MIDDLEWARE                                                  */
/* ------------------------------------------------------------------ */
const screens = new Map();
const kbMsg = new Map();
const trackMsg = (chatId, mid) => {
  const a = screens.get(chatId) || [];
  a.push(mid);
  if (a.length > 80) a.shift();
  screens.set(chatId, a);
};
async function wipeScreens(ctx) {
  const chatId = ctx.chat.id;
  const ids = screens.get(chatId) || [];
  screens.delete(chatId);
  await Promise.all(ids.map((mid) => ctx.telegram.deleteMessage(chatId, mid).catch(() => {})));
}

// ১) ভাষা: অনুবাদ করা মেনু বাটন চাপলে আসল বাটন হিসেবে চেনা (সবার আগে)
bot.use(I18N.middleware);

// ৩) কোনো বাটনে চাপলে সেই মেসেজের "লাইভ আপডেট" বন্ধ (নইলে Back করার পরও পুরনো টাইমার-পোস্ট ফিরে আসত)
bot.use(async (ctx, next) => {
  const cm = ctx.callbackQuery?.message;
  if (cm?.chat && cm.message_id) live.delete(`${cm.chat.id}:${cm.message_id}`);
  return next();
});

// ২) screen cleaner
bot.use(async (ctx, next) => {
  if (ctx.chat && ctx.chat.type !== "private") return;
  const t = ctx.message?.text;
  const isMenu = !!t && (t.startsWith("/") || ALL_LABELS.has(t));
  if (isMenu) {
    try {
      await clearSession(ctx.from.id);
    } catch (e) {
      console.error("clearSession:", e.message);
    }
  }
  if (ctx.chat && ctx.from && !ctx.message?.document) {
    try {
      if (isMenu) {
        await wipeScreens(ctx);
        await ctx.deleteMessage().catch(() => {});
      } else if (t) {
        trackMsg(ctx.chat.id, ctx.message.message_id);
      }
      const origReply = ctx.reply.bind(ctx);
      ctx.reply = async (text, extra) => {
        const m = await origReply(text, extra);
        const chatId = ctx.chat.id;
        if (extra?.reply_markup?.keyboard) {
          const prev = kbMsg.get(chatId);
          kbMsg.set(chatId, m.message_id);
          if (prev) ctx.telegram.deleteMessage(chatId, prev).catch(() => {});
        } else {
          trackMsg(chatId, m.message_id);
        }
        return m;
      };
    } catch (e) {
      console.error("cleaner:", e.message);
    }
  }
  return next();
});

/* ------------------------------------------------------------------ */
/*  /start, /menu                                                      */
/* ------------------------------------------------------------------ */
async function cmdStart(ctx) {
  const f = ctx.from;
  let u = await getUser(f.id);
  const payload = String(ctx.startPayload || (ctx.message?.text || "").trim().split(/\s+/)[1] || "").trim();

  if (!u) {
    let code = genReferCode();
    for (let i = 0; i < 5; i++) {
      const dup = await db.collection("users").where("myReferCode", "==", code).limit(1).get();
      if (dup.empty) break;
      code = genReferCode();
    }

    let referrerId = null;
    if (payload) {
      if (/^ref_\d+$/i.test(payload)) {
        const rid = payload.slice(4);
        if (rid !== String(f.id) && (await userRef(rid).get()).exists) referrerId = rid;
      } else {
        const refSnap = await db.collection("users").where("myReferCode", "==", payload.toUpperCase()).limit(1).get();
        if (!refSnap.empty) {
          referrerId = refSnap.docs[0].id;
          if (referrerId === String(f.id)) referrerId = null;
        }
      }
    }

    const now = Timestamp.now();
    const doc = {
      username: f.first_name || f.username || "User",
      telegramId: f.id,
      telegramUsername: f.username || null,
      email: null,
      role: "user",
      authProvider: "telegram",
      balance: 0,
      otpBalance: 0,
      otpCount: 0,
      totalGood: 0,
      totalBad: 0,
      totalPending: 0,
      myReferCode: code,
      referredBy: referrerId,
      referCount: 0,
      totalReferEarning: 0,
      wallets: {},
      customBadge: null,
      customBadgeColor: null,
      createdAt: now,
      telegramLinkedAt: now,
    };

    try {
      await userRef(f.id).create(doc);

      if (referrerId) {
        await userRef(referrerId).update({ referCount: FieldValue.increment(1) }).catch(() => {});
        await dm(referrerId, `🎉 <b>নতুন রেফার!</b>\n\nআপনার লিংক দিয়ে <b>${esc(doc.username)}</b> বটে জয়েন করেছে।`);
      }

      await ctx.reply(
        `${hd("🎉", "স্বাগতম ADQ Income Zone-এ!")}\n👤 নাম: <b>${esc(doc.username)}</b>\n🆔 UID: <code>${f.id}</code>\n🎁 Refer Code: <code>${code}</code>\n\n<blockquote>✅ অ্যাকাউন্ট তৈরি হয়েছে!\n📋 "Task Submit" থেকে আয় শুরু করুন।\n📱 OTP থেকে আয় করতে "NUMBER PANEL" ব্যবহার করুন।</blockquote>`,
        await userKb(f.id)
      );
      return sendLangPicker(ctx); // নতুন ইউজার প্রথমেই ভাষা বেছে নিতে পারবে (পরে 🌐 Language বাটনেও পাবে)
    } catch (e) {
      if (e.code !== 6) throw e;
      u = await getUser(f.id);
    }
  }
  const note = payload
    ? "ℹ️ আপনার অ্যাকাউন্ট আগে থেকেই আছে, তাই এই রেফার লিংকে কাউন্ট হয়নি (শুধু একদম নতুন ইউজার কাউন্ট হয়)।\n\n"
    : "";
  return ctx.reply(
    `${note}${hd("👋", `স্বাগতম ${esc(u.username)}!`)}\n💰 Balance: <b>${tk(u.balance)}</b>\n📱 OTP Balance: <b>${tk(u.otpBalance)}</b>\n\n🟢 Good: <b>${u.totalGood || 0}</b>   🔴 Bad: <b>${u.totalBad || 0}</b>   🟡 Pending: <b>${u.totalPending || 0}</b>`,
    await userKb(f.id)
  );
}

async function cmdMenu(ctx) {
  return ctx.reply("📱 <b>মেইন মেনু</b>", await userKb(ctx.from.id));
}

/* ------------------------------------------------------------------ */
/*  USER FEATURES                                                      */
/* ------------------------------------------------------------------ */
const platformsKb = (tasks) => {
  const platforms = [...new Set(tasks.map((t) => t.platform || "Other"))];
  return Markup.inlineKeyboard(platforms.map((p) => [ib(`📱 ${p}`, `task_plat:${p}`)]));
};
const TASK_LIST_HEAD = `${hd("📋", "Available Services")}\nকোন সার্ভিসের টাস্ক দেখতে চান? নিচের বাটন থেকে সিলেক্ট করুন:`;

async function cmdTasks(ctx) {
  if (!(await needUser(ctx))) return;
  const tasks = await fetchTasks();
  if (!tasks.length) return ctx.reply("📭 এখন কোনো task নেই।");
  return ctx.reply(TASK_LIST_HEAD, kbx(platformsKb(tasks)));
}

function tkd(n) { return TOOLS.tkd(n); }
const balanceText = (u) =>
  `${hd("💰", "ব্যালেন্স")}\n💰 Task Balance: <b>${tkd(u.balance)}</b>\n📱 OTP Balance: <b>${tkd(u.otpBalance)}</b> (OTP: ${u.otpCount || 0})\n🛍 Shop Balance: <b>${tkd(u.shopBalance)}</b>\n\n🟢 Good: ${u.totalGood || 0}\n🔴 Bad: ${u.totalBad || 0}\n🟡 Pending: ${u.totalPending || 0}\n\n${TOOLS.rateLine()}\n<i>🔄 এই মেসেজ নিজে নিজে আপডেট হয়</i>\n\n💡 <i>Task / OTP / Shop ব্যালেন্সের মধ্যে টাকা সরাতে নিচের <b>Balance Transfer</b> বাটন চাপুন।</i>`;
const balanceKb = () => Markup.inlineKeyboard([[ib("🔄 Balance Transfer", "sh_tr", "primary")]]);
async function cmdBalance(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  const m = await ctx.reply(balanceText(u), { parse_mode: "HTML", reply_markup: balanceKb().reply_markup });
  const uid = ctx.from.id;
  liveReg(ctx.chat.id, m.message_id, async () => ({ text: balanceText(await getUser(uid)), kb: balanceKb() }), 8000);
  return m;
}

async function getReferCommission() {
  const s = await db.collection("settings").doc("referral_config").get();
  return s.exists ? Number(s.data().commissionRate ?? 0) || 0 : 0;
}

// 🪙 USDT rate getter — TOOLS.rate() থেকে সরাসরি
function getUsdtRate() {
  try {
    const r = TOOLS?.rate?.();
    if (typeof r === "number" && r > 0) return r;
  } catch (e) {
    console.error("getUsdtRate error:", e.message);
  }
  return 130; // fallback
}

async function getWdConfig() {
  const [s, pm, lm, bc] = await Promise.all([
    db.collection("settings").doc("withdraw_config").get(),
    db.collection("settings").doc("payment_methods").get(),
    db.collection("settings").doc("withdraw_limits").get(),
    db.collection("settings").doc("binance_config").get(),
  ]);
  const d = s.exists ? s.data() : {};
  const methods = { bkash: true, nagad: true, rocket: true, binance: true, ...(pm.exists ? pm.data() : {}) };
  const anyMethod = Object.keys(METHODS).some((m) => methods[m] !== false);
  const masterOn = d.withdrawEnabled !== false;
  const gmin = Number(d.minWithdraw ?? 100), gmax = Number(d.maxWithdraw ?? 50000);
  const lim = lm.exists ? lm.data() : {};
  const limits = {};
  for (const m of Object.keys(METHODS)) {
    const mn = Number(lim[m]?.min), mx = Number(lim[m]?.max);
    limits[m] = { min: mn > 0 ? mn : gmin, max: mx > 0 ? mx : gmax };
  }
  // 🪙 Binance USDT config (settings/binance_config)
  const bd = bc.exists ? bc.data() : {};
  const binanceUsdt = {
    minUsdt: Number(bd.minUsdt ?? 10),
    maxUsdt: Number(bd.maxUsdt ?? 1000),
  };
  const usdtRate = getUsdtRate();
  // binance-এর min/max BDT = USDT × rate (auto-computed, admin BDT সেট করে না)
  limits.binance = {
    min: Math.round(binanceUsdt.minUsdt * usdtRate),
    max: Math.round(binanceUsdt.maxUsdt * usdtRate),
  };
  return {
    minWithdraw: Number(d.minWithdraw ?? 100),
    maxWithdraw: Number(d.maxWithdraw ?? 50000),
    masterOn,
    anyMethod,
    withdrawEnabled: masterOn && anyMethod,
    methods,
    limits,
    binanceUsdt,
    usdtRate,
  };
}

function normAccount(method, raw) {
  const n = String(raw || "").replace(/[\s-]/g, "");
  if (method === "binance") return n.length >= 4 ? n : null;
  const m = n.match(/^(?:\+?88)?(01[3-9]\d{8})$/);
  return m ? m[1] : null;
}
const accountPrompt = (method) =>
  method === "binance" ? "Binance ID / Wallet লিখুন (কমপক্ষে ৪ অক্ষর):" : `${METHODS[method]} নম্বর লিখুন (01XXXXXXXXX):`;

async function cmdWithdraw(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  const cfg = await getWdConfig();
  if (!cfg.withdrawEnabled) return ctx.reply("🔴 এখন withdraw বন্ধ।");
  const bal = Number(u.balance) || 0;
  const on = Object.keys(METHODS).filter((m) => cfg.methods[m] !== false);
  if (!on.length) return ctx.reply("🔴 এখন কোনো payment method চালু নেই।");
  const minAny = Math.min(...on.map((m) => cfg.limits[m].min));
  if (bal < minAny) {
    return ctx.reply(`🔴 Minimum ${tk(minAny)} দরকার। আছে ${tk(bal)}।\n\n<i>OTP Balance তুলতে NUMBER PANEL → OTP Withdraw ব্যবহার করুন।</i>`, { parse_mode: "HTML" });
  }
  const rows = on.map((m) => {
    const n = u.wallets?.[m]?.number;
    return [ib(n ? `${NT}${METHODS[m]} — ${n}` : `${METHODS[m]} — নম্বর সেট করুন`, `wd_pick:${m}`, "primary")];
  });
  rows.push([ib("Cancel", "wd_no", "danger")]);
  return ctx.reply(
    `${hd("💸", "Withdraw (Task Balance)")}\n💰 Balance: <b>${tk(bal)}</b>\n📉 Min – Max:\n${on.map((m) => `💳 ${METHODS[m]}: ${tk(cfg.limits[m].min)} – ${tk(cfg.limits[m].max)}`).join("\n")}\n\nকোন method-এ তুলবেন? নম্বর সেট না থাকলে এখানেই সেট করতে পারবেন।\n<i>OTP Balance তুলতে NUMBER PANEL → OTP Withdraw ব্যবহার করুন।</i>`,
    kbx(Markup.inlineKeyboard(rows))
  );
}

async function cmdLeaderboard(ctx) {
  const snap = await db.collection("users").orderBy("totalGood", "desc").limit(40).get();
  const rows = snap.docs.map((d) => d.data()).filter((u) => u.role !== "admin" && u.role !== "subadmin").slice(0, 20);
  if (!rows.length) return ctx.reply("📭 এখনো কেউ নেই।");
  const medals = ["🥇", "🥈", "🥉"];
  const lines = rows.map(
    (u, i) => `${medals[i] || `${i + 1}.`} ${esc(u.username)} — 🟢 ${u.totalGood || 0}`
  );
  return ctx.reply(`${hd("🏆", "Top 20")}\n${lines.join("\n")}\n\n<i>OTP Leaderboard: NUMBER PANEL → Leaderboard</i>`, { parse_mode: "HTML" });
}

const profileText = (u) => {
  let s = `${hd("👤", "প্রোফাইল")}\n👤 নাম: <b>${esc(u.username)}</b>\n🆔 UID: <code>${u.telegramId ?? u.id}</code>\n\n💰 Task Balance: <b>${tkd(u.balance)}</b>\n📱 OTP Balance: <b>${tkd(u.otpBalance)}</b> (OTP: ${u.otpCount || 0})\n🛍 Shop Balance: <b>${tkd(u.shopBalance)}</b>\n🟢 Good: ${u.totalGood || 0}   🔴 Bad: ${u.totalBad || 0}\n\n🎁 Refer Code: <code>${esc(u.myReferCode)}</code>\n📅 জয়েন: ${fmtDate(u.createdAt)}`;
  if (u.customBadge) s += `\n🎖️ Badge: ${esc(u.customBadge)}`;
  return s;
};
async function cmdProfile(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  const m = await ctx.reply(profileText(u), { parse_mode: "HTML" });
  const uid = ctx.from.id;
  liveReg(ctx.chat.id, m.message_id, async () => ({ text: profileText(await getUser(uid)) }), 10000);
  return m;
}

async function cmdHistory(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  return ctx.reply(
    `${hd("📜", "History")}\n✅ TOTAL GOOD = ${u.totalGood || 0}\n❌ TOTAL BAD = ${u.totalBad || 0}\n⏳ TOTAL PENDING = ${u.totalPending || 0}\n\n📱 TOTAL OTP = ${u.otpCount || 0}\n<i>OTP হিস্ট্রি: NUMBER PANEL → History</i>`,
    { parse_mode: "HTML" }
  );
}

async function cmdRefer(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  const rate = await getReferCommission();
  const otpCfg = await db.collection("settings").doc("otp_config").get();
  const otpComm = Number(u.customReferComm) || Number(otpCfg.exists ? otpCfg.data().referComm : 0.1) || 0;
  const botName = ctx.botInfo?.username || bot.botInfo?.username || (await ctx.telegram.getMe()).username;
  const link = `https://t.me/${botName}?start=${u.myReferCode}`;

  return ctx.reply(
    `${hd("🎁", "Refer &amp; Earn")}\n🔗 <b>Refer Link:</b>\n<code>${link}</code>\n\n👥 Total Refer: <b>${u.referCount || 0}</b> জন\n📈 Task Commission Rate: <b>${rate}%</b>\n💰 Total Task Commission: ${tk(u.totalReferEarning)}\n📱 OTP Commission: <b>৳${otpComm}</b> প্রতি OTP-তে\n💰 Total OTP Commission: ${tk(u.otpReferEarning)}\n\n<blockquote>বন্ধুকে আপনার লিংক দিন — সে Good Account দিলে বা OTP নিলে আপনি কমিশন পাবেন!</blockquote>`,
    { parse_mode: "HTML", disable_web_page_preview: true }
  );
}

async function cmdWallet(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  const lines = Object.entries(u.wallets || {})
    .filter(([m, w]) => METHODS[m] && w?.number)
    .map(([m, w]) => `${METHODS[m]}: <code>${esc(w.number)}</code>`);
  if (!lines.length) {
    return ctx.reply("💳 কোনো wallet নেই।\n\n/setwallet bkash 01XXXXXXXXX");
  }
  return ctx.reply(`${hd("💳", "আপনার Wallets")}\n${lines.join("\n")}\n\n🔄 আপডেট: /setwallet &lt;method&gt; &lt;number&gt;`, {
    parse_mode: "HTML",
  });
}

async function cmdHelp(ctx) {
  return ctx.reply(
    `${hd("❓", "সাহায্য")}\n🚀 /start — অ্যাকাউন্ট তৈরি\n📱 /menu — মেইন মেনু\n📋 /tasks — টাস্ক লিস্ট\n💰 /balance — ব্যালেন্স\n💸 /withdraw — টাকা তোলা\n📜 /history — হিস্টোরি\n🏆 /leaderboard — টপ\n👤 /profile — প্রোফাইল\n🎁 /refer — রেফার\n📱 /number — Number Panel (OTP থেকে আয়)\n🔄 /transfer — ব্যালেন্স ট্রান্সফার\n🌐 /language — ভাষা পরিবর্তন`,
    { parse_mode: "HTML" }
  );
}

async function cmdSetWallet(ctx) {
  const u = await needUser(ctx);
  if (!u) return;
  const parts = ctx.message.text.trim().split(/\s+/);
  const method = (parts[1] || "").toLowerCase();
  const number = (parts[2] || "").replace(/[\s-]/g, "");
  if (!METHODS[method] || !number) {
    return ctx.reply("⚠️ ব্যবহার: /setwallet bkash 01XXXXXXXXX\n\nMethod: bkash, nagad, rocket, binance");
  }
  const ok =
    method === "binance" ? number.length >= 4 : /^(?:\+?88)?01[3-9]\d{8}$/.test(number);
  if (!ok) {
    return ctx.reply(
      method === "binance" ? "🔴 Binance ID কমপক্ষে ৪ অক্ষরের হতে হবে।" : "🔴 সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।"
    );
  }
  await userRef(ctx.from.id).update({ [`wallets.${method}.number`]: number });
  return ctx.reply(`🟢 ${method.toUpperCase()} saved: ${number}`);
}

/* ------------------------------------------------------------------ */
/*  📱 NUMBER PANEL (number_panel.js)                                  */
/* ------------------------------------------------------------------ */
const TOOLS = createTools({
  bot, db, Markup, ib, edit, screen, esc, tk, can, adminCb, Timestamp, commitOps, hd, NT, setSession, clearSession, round2,
});
const PROOF = createProof({
  bot, db, Markup, ib, screen, esc, round2, adminCb, can, setSession, clearSession, safe, rate: TOOLS.rate, bn2en, METHODS, hd,
});
const SHOP = createShop({
  bot, db, FieldValue, Timestamp, Markup, ib, kbx, edit, screen, esc, tk, tkd, usdt: TOOLS.usdt, rate: TOOLS.rate, round2, bn2en,
  userRef, getUser, needUser, can, adminCb, setSession, clearSession, getSession, safe, hd, fmtDate, commitOps, dm,
  ExcelJS, XLSX, downloadTg, extOf, proof: PROOF,
});
const NP = createNumberPanel({
  bot, db, FieldValue, Timestamp, Markup, ib, kbx, edit, esc, tk, tkd, round2, bn2en, METHODS,
  userRef, getUser, needUser, isAdmin: (id) => can(id, "otp"), getWdConfig, normAccount, accountPrompt,
  setSession, clearSession, getSession, safe,
  adminOnly: (fn) => adminOnly(fn, "otp"),
  adminCb: (fn) => adminCb(fn, "otp"),
  adminLabel: ABTN.otp, commitOps, dm,
});

// 🪙 Binance Pay (manual mode by default, auto mode পরে)
const BP = createBinancePay({
  bot, db, Markup, ib, edit, screen, esc, tk, tkd, can, adminCb, adminOnly,
  Timestamp, hd, NT, setSession, clearSession, getSession, safe, round2,
  userRef, getUser, needUser, dm, getWdConfig,
});

const USER_ROUTES = [
  ["start", null, cmdStart],
  ["menu", null, cmdMenu],
  ["tasks", BTN.task, cmdTasks],
  ["balance", BTN.balance, cmdBalance],
  ["withdraw", BTN.withdraw, cmdWithdraw],
  ["leaderboard", BTN.leaderboard, cmdLeaderboard],
  ["profile", BTN.profile, cmdProfile],
  ["history", BTN.history, cmdHistory],
  ["refer", BTN.refer, cmdRefer],
  ["number", BTN.number, (ctx) => NP.open(ctx)],
  ["shop", BTN.shop, (ctx) => SHOP.open(ctx)],
  ["transfer", BTN.transfer, (ctx) => SHOP.openTransfer(ctx)],
  ["binance", BTN.binance, (ctx) => BP.openHub(ctx)],
  ["language", BTN.lang, cmdLanguage],
  ["wallet", null, cmdWallet],
  ["help", null, cmdHelp],
];
for (const [cmd, label, fn] of USER_ROUTES) {
  bot.command(cmd, safe(fn));
  if (label) bot.hears(label, safe(fn));
}
bot.command("setwallet", safe(cmdSetWallet));

// 🪙 Binance Pay text input (UID, deposit amount)
bot.on("text", async (ctx, next) => {
  try {
    const s = await getSession(ctx.from.id);
    if (s && BP?.handleText) {
      const handled = await BP.handleText(ctx, s, ctx.message.text);
      if (handled) return;
    }
  } catch (e) {
    console.error("BP text hook:", e.message);
  }
  return next();
});

/* ------------------------------------------------------------------ */
/*  TASK CALLBACKS (ইউজার) — শেষ হওয়া task "Closed" দেখায়              */
/* ------------------------------------------------------------------ */
bot.action(
  /^task_plat:(.+)$/,
  safe(async (ctx) => {
    await ctx.answerCbQuery();
    const platform = ctx.match[1];
    const tasks = await fetchTasks();
    const platTasks = tasks.filter((t) => (t.platform || "Other") === platform);

    if (!platTasks.length) {
      return edit(ctx, "📭 এই সার্ভিসে এখন কোনো task নেই।", Markup.inlineKeyboard([[ib("⬅️ Back", "tasks:back", "danger")]]));
    }

    const rows = platTasks.slice(0, 50).map((t) => {
      const st = taskState(t);
      const tag = st === "closed" ? " · Closed" : st === "upcoming" ? " · Soon" : "";
      return [ib(`${stateEmoji[st]} ${String(t.title || "").slice(0, 22)} — ৳${money(t.pricePerAccount)}${tag}`, `task:${t.id}`, st === "open" ? "success" : st === "closed" ? "danger" : "primary")];
    });
    rows.push([ib("⬅️ Back", "tasks:back", "danger")]);
    return edit(ctx, `${hd("📋", `${esc(platform)} Tasks`)}\nনিচের বাটন থেকে টাস্ক সিলেক্ট করুন:`, Markup.inlineKeyboard(rows));
  })
);

bot.action(
  /^task:(.+)$/,
  safe(async (ctx) => {
    await ctx.answerCbQuery();
    const snap = await db.collection("tasks").doc(ctx.match[1]).get();
    if (!snap.exists) return ctx.reply("❌ টাস্কটি পাওয়া যায়নি।");
    const t = { id: snap.id, ...snap.data() };
    await edit(ctx, taskText(t), taskUserKb(t));
    const mid = ctx.callbackQuery?.message?.message_id;
    if (mid) {
      const tid = t.id;
      liveReg(ctx.chat.id, mid, async () => {
        const s2 = await db.collection("tasks").doc(tid).get();
        if (!s2.exists) return null;
        const t2 = { id: s2.id, ...s2.data() };
        return { text: taskText(t2), kb: taskUserKb(t2) };
      }, 5000);
    }
  })
);

bot.action(
  "tasks:back",
  safe(async (ctx) => {
    await ctx.answerCbQuery();
    const tasks = await fetchTasks();
    if (!tasks.length) return edit(ctx, "📭 এখন কোনো task নেই।");
    return edit(ctx, TASK_LIST_HEAD, platformsKb(tasks));
  })
);

bot.action(
  /^sub:(.+)$/,
  safe(async (ctx) => {
    const snap = await db.collection("tasks").doc(ctx.match[1]).get();
    if (!snap.exists) return ctx.answerCbQuery("❌ টাস্কটি পাওয়া যায়নি।", { show_alert: true });
    const t = { id: snap.id, ...snap.data() };
    const st = taskState(t);
    if (st === "upcoming") return ctx.answerCbQuery("এখনো শুরু হয়নি।", { show_alert: true });
    if (st === "closed" || t.active === false) {
      return ctx.answerCbQuery("টাস্ক শেষ হয়েছে।", { show_alert: true });
    }
    if (!(await getUser(ctx.from.id))) {
      return ctx.answerCbQuery("আগে /start দিন।", { show_alert: true });
    }
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "submit_file", taskId: t.id });
    const fields = t.fields?.length ? t.fields : DEFAULT_FIELDS;
    const fmt = fields.map((f) => f.label || f.key).join(" | ");
    return ctx.reply(
      `${hd("📤", "Submit File")}\n📋 Task: <b>${esc(t.title)}</b>\n💰 Rate: ৳${money(t.pricePerAccount)}/account\n\n📊 Format:\n<code>${esc(fmt)}</code>\n\n📎 Excel (.xlsx/.xls), CSV, বা TXT file পাঠান।\nপ্রতি রো = ১ অ্যাকাউন্ট\n\n❌ বাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  })
);

/* ---- file submission ---- */
async function submitFile(ctx, session) {
  const doc = ctx.message.document;
  const filename = doc.file_name || "file.txt";
  const ext = extOf(filename);
  if (!FILE_EXTS.includes(ext)) {
    return ctx.reply("❌ শুধু .xlsx, .xls, .csv, .txt বা .tsv ফাইল দিন।");
  }
  if ((doc.file_size || 0) > 19 * 1024 * 1024) {
    return ctx.reply("❌ ফাইল ১৯MB-এর বেশি হতে পারবে না। দয়া করে ছোট ফাইলে ভাগ করে পাঠান।");
  }

  const user = await getUser(ctx.from.id);
  if (!user) return ctx.reply("⚠️ আগে /start দিয়ে অ্যাকাউন্ট তৈরি করুন।");

  const tSnap = await db.collection("tasks").doc(session.taskId).get();
  if (!tSnap.exists) {
    await clearSession(ctx.from.id);
    return ctx.reply("❌ টাস্কটি পাওয়া যায়নি।");
  }
  const task = { id: tSnap.id, ...tSnap.data() };
  const st = taskState(task);
  if (st !== "open" || task.active === false) {
    await clearSession(ctx.from.id);
    return ctx.reply(st === "upcoming" ? "⏳ টাস্ক এখনো শুরু হয়নি।" : "🔴 টাস্ক শেষ হয়েছে।");
  }

  const progressMsg = await ctx.reply("⏳ ফাইল প্রসেস হচ্ছে... 0%");
  let progressInterval = null;

  try {
    const buf = await downloadTg(ctx, doc.file_id);

    let progress = 30;
    await ctx.telegram.editMessageText(ctx.chat.id, progressMsg.message_id, undefined, `⏳ ডাটা পড়া হচ্ছে... ${progress}%`);

    progressInterval = setInterval(async () => {
      progress += 20;
      if (progress > 90) progress = 90;
      try {
        await ctx.telegram.editMessageText(ctx.chat.id, progressMsg.message_id, undefined, `⏳ ডাটাবেসে সেভ হচ্ছে... ${progress}%`);
      } catch (e) { /* ignore */ }
    }, 2000);

    let rows = parseTable(buf, ext);
    if (rows.length && String(rows[0][0] || "").toLowerCase().includes("uid")) {
      rows = rows.slice(1);
    }

    const fields = task.fields?.length ? task.fields : DEFAULT_FIELDS;
    const parsed = [];
    let invalid = 0;
    let blank = 0;

    for (let ri = 0; ri < rows.length; ri++) {
      const rawRow = rows[ri];
      const cells0 = rawRow.map((c) => String(c ?? "").trim());
      const nonEmpty = cells0.filter(Boolean);

      if (!nonEmpty.length) {
        blank++;
        continue;
      }

      let cells = cells0;
      if (nonEmpty.length === 1 && fields.length > 1) {
        cells = splitLine(nonEmpty[0], fields.length, fields);
      }
      cells = cells.map((c) => String(c ?? "").trim());

      const item = {};
      fields.forEach((f, i) => { item[f.key] = cells[i] ?? ""; });

      const uid = item.uid || item[fields[0].key] || cells[0] || "";
      if (!uid) {
        invalid++;
        continue;
      }

      while (cells.length && !cells[cells.length - 1]) cells.pop();

      parsed.push({
        item,
        uid,
        password: item.password ?? cells[1] ?? "",
        twoFA: item.twoFA ?? item["2fa_key"] ?? cells[2] ?? "",
        allCells: cells.slice(0, 50).map((c) => c.slice(0, 500)),
      });
    }

    if (!parsed.length) {
      clearInterval(progressInterval);
      return ctx.reply("❌ ফাইলে কোনো valid রো পাওয়া যায়নি।");
    }

    const exQ = db.collection("submissions").where("taskId", "==", task.id);
    const existing = Array.isArray(task.dupKeys) && task.dupKeys.length ? await exQ.get() : await exQ.select("allCells").get();
    const seen = new Set();
    existing.docs.forEach((d) => {
      const x = d.data();
      const k = rowKeyOf(task, x, x.allCells);
      if (k) seen.add(k);
    });
    const fresh = [];
    let dupCount = 0;
    for (const r of parsed) {
      const k = rowKeyOf(task, r.item, r.allCells);
      if (k && seen.has(k)) { dupCount++; continue; }
      if (k) seen.add(k);
      fresh.push(r);
    }
    const okCount = fresh.length;
    if (!okCount) {
      clearInterval(progressInterval);
      await clearSession(ctx.from.id);
      return ctx.reply(`⚠️ সব রো Duplicate!\n\n📄 ফাইল: ${esc(filename)}\n🔴 Duplicate বাদ: ${dupCount}`, await userKb(ctx.from.id));
    }

    const now = Timestamp.now();
    const fileRef = db.collection("submitted_files").doc();
    const ops = [];
    ops.push((b) => b.set(fileRef, {
      userId: String(ctx.from.id), username: user.username, taskId: task.id,
      taskTitle: task.title || "", taskPlatform: task.platform || "", filename,
      storagePath: doc.file_id, rowCount: parsed.length, okCount, dupCount,
      status: "pending", uploadedAt: now, processedAt: null,
    }));

    for (const r of fresh) {
      const ref = db.collection("submissions").doc();
      ops.push((b) => b.set(ref, {
        ...r.item, uid: r.uid, password: r.password, twoFA: r.twoFA, allCells: r.allCells,
        taskId: task.id, taskTitle: task.title || "", taskPlatform: task.platform || "",
        userId: String(ctx.from.id), username: user.username, fileId: fileRef.id,
        source: "telegram_file", status: "pending", price: Number(task.pricePerAccount) || 0,
        earned: 0, submittedAt: now, checkedAt: null, processedBy: null,
      }));
    }
    ops.push((b) => b.update(userRef(ctx.from.id), { totalPending: FieldValue.increment(okCount) }));
    await commitOps(ops);
    await clearSession(ctx.from.id);

    clearInterval(progressInterval);
    await ctx.telegram.editMessageText(ctx.chat.id, progressMsg.message_id, undefined, `✅ ফাইল সফলভাবে সাবমিট হয়েছে! 100%`);

    let msg = `${hd("✅", "File Submit সম্পন্ন!")}\n📋 Task: <b>${esc(task.title)}</b>\n📄 ফাইল: ${esc(filename)}\n\n🟢 Submit হয়েছে: <b>${okCount}</b>\n🔴 Duplicate বাদ: ${dupCount}`;
    if (blank) msg += `\n⚪ ফাঁকা রো বাদ: ${blank}`;
    if (invalid) msg += `\n⚠️ UID নেই (বাদ): ${invalid}`;
    msg += "\n\n🟡 Admin রেজাল্ট প্রসেস করবেন।";
    return ctx.reply(msg, { parse_mode: "HTML", ...(await userKb(ctx.from.id)) });
  } catch (err) {
    console.error("Submit error:", err);
    try {
      await ctx.telegram.editMessageText(ctx.chat.id, progressMsg.message_id, undefined, "❌ ফাইল সাবমিট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।");
    } catch (e) {
      await ctx.reply("❌ ফাইল সাবমিট করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।");
    }
  } finally {
    if (progressInterval) clearInterval(progressInterval);
  }
}

/* ------------------------------------------------------------------ */
/*  WITHDRAW CALLBACKS (Task Balance)                                  */
/* ------------------------------------------------------------------ */
const wdAmountText = (method, account, cfg, bal) => {
  if (method === "binance") {
    const r = cfg.usdtRate || getUsdtRate();
    const minU = cfg.binanceUsdt.minUsdt;
    const maxU = cfg.binanceUsdt.maxUsdt;
    const minBdt = Math.round(minU * r);
    const maxBdt = Math.round(maxU * r);
    return `${hd("💳", "Binance (USDT)")}\n📱 <code>${esc(account)}</code>\n\n` +
      `💰 Balance: <b>${tk(bal)}</b>\n` +
      `💱 Rate: <b>1 USDT = ৳${money(r)}</b>\n\n` +
      `📉 Min: <b>${minU} USDT</b> (≈ ${tk(minBdt)})\n` +
      `📈 Max: <b>${maxU} USDT</b> (≈ ${tk(maxBdt)})\n\n` +
      `কত <b>৳ BDT</b> তুলবেন? (শুধু সংখ্যা)\n` +
      `<i>💡 ৳${money(minBdt)} লিখলে ≈ ${minU} USDT — minimum</i>`;
  }
  return `${hd("💳", METHODS[method])}\n📱 <code>${esc(account)}</code>\n\n💰 Balance: <b>${tk(bal)}</b>\n📉 Min: ${tk(cfg.limits[method].min)}  📈 Max: ${tk(cfg.limits[method].max)}\n\nকত টাকা তুলবেন? (শুধু সংখ্যা):`;
};
const wdAmountKb = (method) =>
  Markup.inlineKeyboard([[ib("✏️ নম্বর বদলান", `wd_chg:${method}`), ib("Cancel", "wd_no", "danger")]]);

bot.action(
  /^wd_pick:(.+)$/,
  safe(async (ctx) => {
    const method = ctx.match[1];
    if (!METHODS[method]) return ctx.answerCbQuery("❌ method সঠিক নয়।", { show_alert: true });
    const [u, cfg] = await Promise.all([getUser(ctx.from.id), getWdConfig()]);
    if (!u) return ctx.answerCbQuery("আগে /start দিন।", { show_alert: true });
    if (!cfg.withdrawEnabled) return ctx.answerCbQuery("🔴 এখন withdraw বন্ধ।", { show_alert: true });
    if (cfg.methods[method] === false) return ctx.answerCbQuery("🔴 এই method এখন বন্ধ।", { show_alert: true });
    if ((Number(u.balance) || 0) < cfg.limits[method].min) {
      if (method === "binance") {
        const r = cfg.usdtRate || getUsdtRate();
        return ctx.answerCbQuery(
          `🔴 Binance Minimum: ${cfg.binanceUsdt.minUsdt} USDT (≈ ${tk(cfg.limits.binance.min)})\nআপনার আছে: ${tk(u.balance)}`,
          { show_alert: true }
        );
      }
      return ctx.answerCbQuery(`🔴 ${METHODS[method]}-এ Minimum ${tk(cfg.limits[method].min)} লাগবে। আছে ${tk(u.balance)}।`, { show_alert: true });
    }
    await ctx.answerCbQuery();
    const account = u.wallets?.[method]?.number;
    if (account) {
      await setSession(ctx.from.id, { action: "wd_amount", method, account });
      return edit(ctx, wdAmountText(method, account, cfg, Number(u.balance) || 0), wdAmountKb(method));
    }
    await setSession(ctx.from.id, { action: "wd_account", method });
    return edit(ctx, `${hd("💳", METHODS[method])}\n${accountPrompt(method)}`, Markup.inlineKeyboard([[ib("Cancel", "wd_no", "danger")]]));
  })
);

bot.action(
  /^wd_chg:(.+)$/,
  safe(async (ctx) => {
    const method = ctx.match[1];
    if (!METHODS[method]) return ctx.answerCbQuery("❌ method সঠিক নয়।", { show_alert: true });
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "wd_account", method });
    return edit(ctx, `${hd("✏️", METHODS[method])}\nনতুন নম্বর\n\n${accountPrompt(method)}`, Markup.inlineKeyboard([[ib("Cancel", "wd_no", "danger")]]));
  })
);

bot.action(
  "wd_ok",
  safe(async (ctx) => {
    const s = await getSession(ctx.from.id);
    if (!s || s.action !== "wd_confirm") {
      return ctx.answerCbQuery("⚠️ সেশন শেষ। আবার /withdraw দিন।", { show_alert: true });
    }
    await ctx.answerCbQuery();
    const { amount, method, account } = s;
    const cfg = await getWdConfig();
    if (!cfg.withdrawEnabled) return edit(ctx, "🔴 এখন withdraw বন্ধ।");
    if (cfg.methods[method] === false) return edit(ctx, "🔴 এই method দিয়ে এখন withdraw বন্ধ।");

    // 🪙 Binance USDT validation
    let usdtAmount = null;
    if (method === "binance") {
      const r = cfg.usdtRate || getUsdtRate();
      usdtAmount = amount / r;
      const minU = cfg.binanceUsdt.minUsdt;
      const maxU = cfg.binanceUsdt.maxUsdt;
      if (usdtAmount < minU) {
        return edit(
          ctx,
          `🔴 <b>Minimum ${minU} USDT</b> লাগবে।\n\n` +
          `আপনি দিয়েছেন ৳${money(amount)} ≈ <b>${usdtAmount.toFixed(2)} USDT</b>\n` +
          `Min ${minU} USDT = ৳${money(minU * r)}\n\n` +
          `আবার /withdraw দিন।`,
          Markup.inlineKeyboard([[ib("⬅️ Back", "wd_no", "danger")]])
        );
      }
      if (usdtAmount > maxU) {
        return edit(
          ctx,
          `🔴 <b>Maximum ${maxU} USDT</b> পারবেন।\n\n` +
          `আপনি দিয়েছেন ৳${money(amount)} ≈ <b>${usdtAmount.toFixed(2)} USDT</b>\n` +
          `Max ${maxU} USDT = ৳${money(maxU * r)}\n\n` +
          `আবার /withdraw দিন।`,
          Markup.inlineKeyboard([[ib("⬅️ Back", "wd_no", "danger")]])
        );
      }
    }

    await clearSession(ctx.from.id);
    const uref = userRef(ctx.from.id);
    const wref = db.collection("withdrawals").doc(`${ctx.from.id}_${Date.now()}`);
    try {
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(uref);
        if (!snap.exists) throw new Error("NO_USER");
        const u = snap.data();
        if ((Number(u.balance) || 0) < amount) throw new Error("LOW_BALANCE");
        tx.update(uref, { balance: round2((Number(u.balance) || 0) - amount) });
        const wdDoc = {
          userId: String(ctx.from.id),
          username: u.username,
          email: u.email || "",
          method,
          methodName: METHODS[method],
          amount,
          accountNum: account,
          balanceType: "task",
          status: "pending",
          requestedAt: Timestamp.now(),
          source: "telegram",
        };
        // 🪙 Binance-এ USDT amount ও rate সেভ (admin দেখতে পারবে)
        if (method === "binance" && usdtAmount !== null) {
          wdDoc.usdtAmount = Math.round(usdtAmount * 100) / 100;
          wdDoc.usdtRate = cfg.usdtRate || getUsdtRate();
        }
        tx.set(wref, wdDoc);
      });
    } catch (e) {
      if (e.message === "LOW_BALANCE") return edit(ctx, "🔴 যথেষ্ট balance নেই।");
      throw e;
    }

    let msg = `${hd("✅", "Withdraw Submitted")}\n💰 ${tk(amount)}\n`;
    if (method === "binance" && usdtAmount !== null) {
      msg += `🪙 <b>${usdtAmount.toFixed(2)} USDT</b> (1 USDT = ৳${money(cfg.usdtRate || getUsdtRate())})\n`;
    }
    msg += `💳 ${method.toUpperCase()}\n📱 <code>${esc(account)}</code>\n\n🟡 Admin approve করার অপেক্ষায়।`;
    return edit(ctx, msg);
  })
);

bot.action(
  "wd_no",
  safe(async (ctx) => {
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    return edit(ctx, "🔴 Withdraw বাতিল হয়েছে।");
  })
);

/* ------------------------------------------------------------------ */
/*  ADMIN PANEL (মূল Admin + Sub Admin)                                */
/* ------------------------------------------------------------------ */
const HUB_KEYS = { stats: ABTN.stats, users: ABTN.users, files: ABTN.files, wd: ABTN.wd, bc: ABTN.bc, settings: ABTN.settings, tasks: ABTN.tasks, manage: ABTN.manage, subs: ABTN.subs };
const HUB_ITEMS = [
  ["stats", "📊 Stats", "ap:stats", "success"], ["users", "👥 Users", "ap:users", "primary"],
  ["files", "📥 All Files", "ap:files", "danger"], ["wd", "💸 Withdrawals", "ap:wd", "success"],
  ["tasks", "🎯 Tasks", "ap:tasks", "primary"], ["manage", "👤 User Manage", "ap:manage", "primary"],
  ["bc", "📢 Broadcast", "ap:bc", "danger"], ["settings", "⚙️ Settings", "ap:settings", "primary"],
  ["otp", "📱 OTP Admin", "npa_home", "success"], ["shop", "🛍 Shop", "sha_home", "success"],
  ["shop", "💳 Shop Deposits", "sha_deps", "primary"], ["settings", "💱 USDT Rate", "ur_home", "primary"],
  ["proof", "📣 Payment Proof", "pf_home", "success"], ["storage", "🗄 Storage", "st_home", "danger"], ["owner", "👮 Sub Admins", "ap:subs", "primary"],
];
async function hubView(id) {
  const u = await getUser(id);
  const owner = u?.role === "admin";
  const sub = u?.role === "subadmin";
  const ok = (perm) => owner || (sub && perm !== "owner" && u.perms?.[perm] === true);
  const btns = HUB_ITEMS.filter(([perm]) => ok(perm)).map(([, label, cb, st]) => ib(label, cb, st));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  const counts = { wd: 0, dep: 0 };
  try {
    counts.wd = (await db.collection("withdrawals").where("status", "==", "pending").count().get()).data().count;
    counts.dep = (await db.collection("shop_deposits").where("status", "==", "pending").count().get()).data().count;
  } catch { /* ignore */ }
  return {
    text: `${hd("🛠️", owner ? "Admin Panel" : "Sub Admin Panel")}\n🟡 Pending Withdraw: <b>${counts.wd}</b>   💳 Shop Deposit: <b>${counts.dep}</b>\n\n<i>সব ফিচার একসাথে নিচে। ${owner ? "" : "আপনার অনুমতি অনুযায়ী বাটন দেখানো হচ্ছে।"}</i>`,
    kb: Markup.inlineKeyboard(rows.length ? rows : [[ib("🔒 কোনো অনুমতি নেই", "sh_noop", "danger")]]),
  };
}
const openAdminPanel = async (ctx) => {
  if (!(await isStaff(ctx.from.id))) return ctx.reply("❌ Unknown command.", await userKb(ctx.from.id));
  const v = await hubView(ctx.from.id);
  return screen(ctx, v.text, v.kb);
};
bot.command("adqincomezone", safe(openAdminPanel));
bot.hears(ABTN.panel, safe(openAdminPanel));
bot.action("ap_hub", safe(async (ctx) => { await ctx.answerCbQuery().catch(() => {}); return openAdminPanel(ctx); }));
bot.action(/^ap:([a-z]+)$/, safe(async (ctx) => {
  const h = HUB.get(HUB_KEYS[ctx.match[1]]);
  if (!h) return ctx.answerCbQuery();
  await ctx.answerCbQuery().catch(() => {});
  return h(ctx);
}));

bot.hears(
  ABTN.back,
  safe(async (ctx) => ctx.reply("📱 <b>মেইন মেনু</b>", await userKb(ctx.from.id)))
);

/* ---- Stats ---- */
hubHears(
  ABTN.stats,
  adminOnly(async (ctx) => {
    const [tasks, usersCnt, subsCnt, wdCnt, balSnap] = await Promise.all([
      fetchOpenTasks(),
      db.collection("users").count().get(),
      db.collection("submissions").where("status", "==", "pending").count().get(),
      db.collection("withdrawals").where("status", "==", "pending").count().get(),
      db.collection("users").select("balance", "otpBalance").get(),
    ]);
    const total = balSnap.docs.reduce((s, d) => s + (Number(d.get("balance")) || 0), 0);
    const otpTotal = balSnap.docs.reduce((s, d) => s + (Number(d.get("otpBalance")) || 0), 0);
    return ctx.reply(
      `${hd("📊", "Admin Stats")}\n🎯 Active Tasks: <b>${tasks.length}</b>\n👥 Users: <b>${usersCnt.data().count}</b>\n🟡 Pending Subs: <b>${subsCnt.data().count}</b>\n🟡 Pending Withdrawals: <b>${wdCnt.data().count}</b>\n\n💰 Total Task Balance: ${tk(total)}\n📱 Total OTP Balance: ${tk(otpTotal)}`,
      { parse_mode: "HTML" }
    );
  }, "stats")
);

/* ---- Users ---- */
hubHears(
  ABTN.users,
  adminOnly(async (ctx) => {
    const snap = await db.collection("users").orderBy("totalGood", "desc").limit(20).get();
    if (snap.empty) return ctx.reply("📭 কোনো user নেই।");
    const lines = snap.docs.map((d, i) => {
      const u = d.data();
      return `${i + 1}. ${esc(u.username)} — 🟢 ${u.totalGood || 0} • ${tk(u.balance)} • 📱 ${tk(u.otpBalance)}`;
    });
    return sendLong(ctx, `${hd("👥", "Top 20 Users")}\n${lines.join("\n")}`);
  }, "users")
);

const totalsBlock = (submit, good, bad, earn) =>
  `📝 TOTAL SUBMIT = ${submit}\n✅ TOTAL GOOD = ${good}\n❌ TOTAL BAD = ${bad}\n💸 TOTAL EARN = ${tk(earn)}`;
const dateRange = (files) => {
  const t = files.map((f) => toDate(f.uploadedAt)?.getTime()).filter(Boolean).sort((x, y) => x - y);
  if (!t.length) return "—";
  const x = fmtDate(new Date(t[0]));
  const y = fmtDate(new Date(t[t.length - 1]));
  return x === y ? x : `${x} → ${y}`;
};
const stampForFile = () =>
  new Date().toLocaleString("sv-SE", { timeZone: "Asia/Dhaka" }).replace(" ", "_").replace(/:/g, "").slice(0, 15);
const slugOf = (t) => String(t || "task").replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "") || "task";
function subValues(sub, fields) {
  return fields.map((f, idx) => {
    let v = sub[f.key];
    if ((v === undefined || v === null || v === "") && Array.isArray(sub.allCells)) v = sub.allCells[idx];
    return v === undefined || v === null ? "" : String(v);
  });
}

async function pendingFilesByTask() {
  const snap = await db.collection("submitted_files").where("status", "==", "pending").get();
  const groups = new Map();
  for (const d of snap.docs) {
    const f = { id: d.id, ...d.data() };
    if (!groups.has(f.taskId)) groups.set(f.taskId, { taskId: f.taskId, title: f.taskTitle, files: [] });
    groups.get(f.taskId).files.push(f);
  }
  return { total: snap.size, groups: [...groups.values()] };
}

/* ---- All Files ---- */
hubHears(
  ABTN.files,
  adminOnly(async (ctx) => {
    const { total, groups } = await pendingFilesByTask();
    if (!total) return ctx.reply("📭 কোনো pending file নেই।");
    let allRows = 0;
    let list = "";
    for (const g of groups) {
      const rows = g.files.reduce((x, f) => x + (Number(f.rowCount) || 0), 0);
      allRows += rows;
      const users = new Set(g.files.map((f) => f.userId)).size;
      list += `\n📋 <b>${esc(g.title)}</b>\n   👥 ${users} জন • 📄 ${g.files.length} ফাইল • ${rows} submissions\n   📅 ${dateRange(g.files)}\n`;
    }
    const msg = `${hd("📥", "All Pending Files")}\nমোট ${total}টি ফাইল (${groups.length}টা task)\n\n${totalsBlock(allRows, 0, 0, 0)}\n${HDR}${list}`;
    const kb = Markup.inlineKeyboard(
      groups.slice(0, 50).map((g) => [
        ib(`${NT}${String(g.title || "").slice(0, 24)} (${g.files.length}) · ${fmtDate(g.files[0].uploadedAt).slice(0, 6)}`, `af_task:${g.taskId}`, "danger"),
      ])
    );
    return ctx.reply(msg.slice(0, 4000), kbx(kb));
  }, "files")
);

bot.action(
  /^af_task:(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const taskId = ctx.match[1];
    const snap = await db
      .collection("submitted_files")
      .where("taskId", "==", taskId)
      .where("status", "==", "pending")
      .get();
    if (snap.empty) return edit(ctx, "📭 কোনো pending file নেই।");
    const files = snap.docs
      .map((d) => d.data())
      .sort((a, b) => (toDate(a.uploadedAt)?.getTime() || 0) - (toDate(b.uploadedAt)?.getTime() || 0));

    const byUser = new Map();
    for (const f of files) {
      const key = String(f.userId);
      if (!byUser.has(key)) byUser.set(key, { username: f.username, count: 0, rows: 0, last: f.uploadedAt });
      const e = byUser.get(key);
      e.count++;
      e.rows += Number(f.rowCount) || 0;
      if ((toDate(f.uploadedAt)?.getTime() || 0) >= (toDate(e.last)?.getTime() || 0)) e.last = f.uploadedAt;
    }
    const usersList = [...byUser.values()];
    const shown = usersList.slice(0, 30);
    const allRows = files.reduce((x, f) => x + (Number(f.rowCount) || 0), 0);

    let msg = `${hd("📥", esc(files[0].taskTitle))}\n📅 ${dateRange(files)}\n\n${totalsBlock(allRows, 0, 0, 0)}\n${HDR}\n`;
    shown.forEach((u, i) => {
      msg += `\n${i + 1}. 👤 <b>${esc(u.username)}</b>\n   📄 ${u.count} ফাইল • 📊 ${u.rows} rows\n   🕐 ${fmtDate(u.last)}\n`;
    });
    if (usersList.length > shown.length) msg += `\n… আরও ${usersList.length - shown.length} জন ইউজার`;
    const kbRows = [[ib("📥 Download File", `af_dl:${taskId}`, "success")]];
    if (await can(ctx.from.id, "process")) kbRows.push([ib("🎯 Process Good", `pb_start:${taskId}`, "danger")]);
    const kb = Markup.inlineKeyboard(kbRows);
    return edit(ctx, msg.slice(0, 4000), kb);
  }, "files")
);

bot.action(
  /^af_dl:(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery("⏳ Excel তৈরি হচ্ছে...");
    const taskId = ctx.match[1];
    const adminChatId = ctx.chat.id;
    try {
      const [tSnap, snap] = await Promise.all([
        db.collection("tasks").doc(taskId).get(),
        db.collection("submissions").where("taskId", "==", taskId).where("status", "==", "pending").get(),
      ]);
      if (snap.empty) return ctx.reply("📭 কোনো pending submission নেই।");

      const task = tSnap.exists ? tSnap.data() : {};
      const fields = task.fields?.length ? task.fields : DEFAULT_FIELDS;
      const subs = snap.docs
        .map((d) => d.data())
        .sort((a, b) => (toDate(a.submittedAt)?.getTime() || 0) - (toDate(b.submittedAt)?.getTime() || 0));

      // 🎯 স্মার্ট চাংক: ৪৫ MB পর্যন্ত একটাই ফাইলে (Telegram ৫০ MB লিমিটের নিরাপদ নিচে)
      const TARGET_PART_BYTES = 45 * 1024 * 1024;  // ৪৫ MB
      const MIN_ROWS_PER_PART = 1;
      const MAX_ROWS_PER_PART = 200000;

      const n = fields.length;
      const newSheet = () => {
        const wb = new ExcelJS.Workbook();
        wb.creator = "ADQ Income Zone";
        const ws = wb.addWorksheet("Pending");
        const hr = ws.addRow(["#", ...fields.map((f) => f.label || f.key), "User", "User ID", "Submitted At"]);
        hr.font = { bold: true, color: { argb: "FFFFFFFF" } };
        hr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4338CA" } };
        for (let c = 1; c <= n + 4; c++) ws.getColumn(c).width = c === 1 ? 6 : c <= n + 1 ? 26 : 22;
        ws.views = [{ state: "frozen", ySplit: 1 }];
        return { wb, ws };
      };

      const estimateRowBytes = (values) => {
        let t = 0;
        for (const v of values) t += 12 + String(v ?? "").length * 1.5;
        return t;
      };

      let { wb, ws } = newSheet();
      let chunkIndex = 1;
      let rowsInChunk = 0;
      let bytesInChunk = 0;
      let totalRowsSent = 0;

      await tgRetry(() => ctx.reply("⏳ ফাইল তৈরি হচ্ছে (৪ MB অটো-চাংক)..."), "af_dl-start");

      const flushChunk = async (isLast) => {
        if (rowsInChunk === 0) return;
        const buf = Buffer.from(await wb.xlsx.writeBuffer());
        const actualMB = (buf.length / (1024 * 1024)).toFixed(2);
        const fileName = `${slugOf(task.title)}_ALL_PENDING_Part${chunkIndex}_${stampForFile()}.xlsx`;
        const caption =
          `📥 <b>All Pending — Part ${chunkIndex}</b>\n\n📋 Task: ${esc(task.title)}\n📊 Rows: ${rowsInChunk}\n📦 Size: ${actualMB} MB\n\n<i>এই task-এর pending submission।</i>`;

        let sent = false;

        // 🥇 চেষ্টা ১: Storage Chat-এ আপলোড + copyMessage (প্রতিটা ধাপে ৪ বার retry)
        if (STORAGE_CHAT_ID) {
          try {
            const stored = await tgRetry(
              () =>
                bot.telegram.sendDocument(
                  STORAGE_CHAT_ID,
                  { source: buf, filename: fileName },
                  {
                    caption: `📦 <b>All Files Archive</b> (${actualMB} MB, ${rowsInChunk} rows)\n👤 Admin: ${esc(ctx.from.username || ctx.from.id)}`,
                    parse_mode: "HTML",
                  }
                ),
              `af_dl-storage-${chunkIndex}`
            );
            await tgRetry(
              () =>
                bot.telegram.copyMessage(adminChatId, STORAGE_CHAT_ID, stored.message_id, {
                  caption,
                  parse_mode: "HTML",
                }),
              `af_dl-copy-${chunkIndex}`
            );
            sent = true;
          } catch (storageErr) {
            console.error(`af_dl Storage+copy failed (${actualMB}MB), fallback to direct:`, storageErr.message);
          }
        }

        // 🥈 চেষ্টা ২: সরাসরি sendDocument — adaptive fallback
        if (!sent) {
          // 🧠 Adaptive: ৪৫MB ফেল → অর্ধেক → আবার অর্ধেক → min ৩০০ রো
          const startSub = subs.length - rowsInChunk; // absolute start
          let tryRows = rowsInChunk;

          while (tryRows >= 300 && !sent) {
            try {
              let sendBuf, sendName, sendMB;
              if (tryRows === rowsInChunk) {
                sendBuf = buf;
                sendName = fileName;
                sendMB = actualMB;
              } else {
                // নতুন করে ছোট sheet বানাও (শুধু tryRows রো)
                const tiny = newSheet();
                const slice = subs.slice(startSub, startSub + tryRows);
                slice.forEach((sb, idx) => {
                  tiny.ws.addRow([
                    startSub + idx + 1,
                    ...subValues(sb, fields),
                    sb.username || "",
                    String(sb.userId || ""),
                    fmtDate(sb.submittedAt),
                  ]);
                });
                sendBuf = Buffer.from(await tiny.wb.xlsx.writeBuffer());
                sendMB = (sendBuf.length / (1024 * 1024)).toFixed(2);
                sendName = `${slugOf(task.title)}_ALL_PENDING_Part${chunkIndex}_${tryRows}rows_${stampForFile()}.xlsx`;
                console.log(`[af_dl] Retrying with ${tryRows} rows (${sendMB} MB) after fail at ${actualMB} MB`);
              }

              await tgRetry(
                () =>
                  bot.telegram.sendDocument(
                    adminChatId,
                    { source: sendBuf, filename: sendName },
                    {
                      caption:
                        `📥 <b>All Pending — Part ${chunkIndex}</b>\n📋 ${esc(task.title)}\n📊 Rows: ${tryRows}\n📦 ${sendMB} MB` +
                        (tryRows < rowsInChunk ? `\n<i>(⚠️ ${actualMB}MB আপলোড ফেল → ${sendMB}MB-এ ভাগ)</i>` : ""),
                      parse_mode: "HTML",
                    }
                  ),
                `af_dl-adaptive-${chunkIndex}-${tryRows}`
              );

              sent = true;
              rowsInChunk -= tryRows; // বাকি রো পরের loop-এ যাবে
              console.log(`[af_dl] Success: ${tryRows} rows @ ${sendMB} MB`);
            } catch (e) {
              console.error(`[af_dl] ${tryRows} rows (${tryRows === rowsInChunk ? actualMB : "smaller"}) failed:`, e.message);
              if (tryRows <= 300) break;
              tryRows = Math.floor(tryRows / 2); // অর্ধেক করো
              await sleep(3000);
            }
          }
        }

        if (sent) {
          totalRowsSent += rowsInChunk;
        } else {
          await tgRetry(
            () =>
              ctx.reply(
                `⚠️ Part ${chunkIndex} পাঠাতে সমস্যা (${actualMB} MB, ${rowsInChunk} rows)।\n\nফাইল: ${fileName}`
              ),
            `af_dl-warn-${chunkIndex}`
          ).catch(() => {});
        }

        chunkIndex++;
        rowsInChunk = 0;
        bytesInChunk = 0;
        if (!isLast) {
          ({ wb, ws } = newSheet());
          await sleep(1500);
        }
      };

      for (let i = 0; i < subs.length; i++) {
        const sub = subs[i];
        const rowValues = [
          i + 1,
          ...subValues(sub, fields),
          sub.username || "",
          String(sub.userId || ""),
          fmtDate(sub.submittedAt),
        ];
        ws.addRow(rowValues);
        rowsInChunk++;
        bytesInChunk += estimateRowBytes(rowValues);

        const hitSize = bytesInChunk >= TARGET_PART_BYTES && rowsInChunk >= MIN_ROWS_PER_PART;
        const hitMax = rowsInChunk >= MAX_ROWS_PER_PART;
        const isLast = i === subs.length - 1;

        if (hitSize || hitMax || isLast) {
          await flushChunk(isLast);
        }
      }

      await ctx.reply(
        `✅ <b>All Files সম্পন্ন!</b>\n\n📦 মোট ${chunkIndex - 1}টি part\n📊 মোট ${totalRowsSent} rows\n\n<i>সব ফাইল উপরে আপনার ইনবক্সে পাঠানো হয়েছে + Storage Group-এ আর্কাইভ আছে।</i>`,
        { parse_mode: "HTML", reply_markup: (await adminMenuFor(ctx.from.id)).reply_markup }
      );
    } catch (e) {
      console.error("af_dl failed:", e);
      return ctx.reply(`⚠️ ফাইল বানানো/পাঠানো যায়নি: ${e.message}`);
    }
  }, "files")
);

/* ---- Process Good ---- */

bot.action(
  /^pb_start:(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "pb_wait_file", taskId: ctx.match[1] });
    return edit(
      ctx,
      `${hd("🎯", "Process Good File")}\n📤 এখন good file পাঠান।\n\n📋 ফরম্যাট: এক কলামে good UID (প্রতি লাইনে একটি)\nঅথবা Excel/CSV যেখানে প্রথম কলামে UID আছে।\n\n🟢 শুধু এই ফাইলের account Good হয়ে balance পাবে।\n🔴 বাকি সব pending account Bad হবে।`
    );
  }, "process")
);

async function buildUserReport(task, fields, g, items, options = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ADQ Income Zone";
  wb.created = new Date();
  const ws = wb.addWorksheet("Report");
  ws.addRow(["#", ...fields.map((f) => f.label || f.key), "Status", "Earned (৳)"]);
  const hr = ws.getRow(1);
  hr.font = { bold: true, color: { argb: "FFFFFFFF" } };
  hr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4338CA" } };
  hr.alignment = { horizontal: "center", vertical: "middle" };
  const ordered = [...items.filter((x) => x.good), ...items.filter((x) => !x.good)];
  const startIdx = Number.isFinite(options.startIdx) ? options.startIdx : 0;
  const endIdx = Number.isFinite(options.endIdx) ? options.endIdx : ordered.length;
  const slice = ordered.slice(startIdx, endIdx);
  slice.forEach(({ s: sub, good }, i) => {
    const vals = subValues(sub, fields);
    const row = ws.addRow([startIdx + i + 1, ...vals, good ? "GOOD" : "BAD", good ? g.price : 0]);

    let lastDataCol = 2;
    for (let j = 0; j < vals.length; j++) {
      if (String(vals[j] ?? "").trim() !== "") lastDataCol = j + 2;
    }
    for (let c = 2; c <= lastDataCol; c++) {
      row.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: good ? "FFBBF7D0" : "FFFECACA" } };
    }
    row.getCell(2 + fields.length).font = { bold: true, color: { argb: good ? "FF047857" : "FFB91C1C" } };
  });
  ws.addRow([]);
  const isFullReport = startIdx === 0 && endIdx === ordered.length;
  [
    ["TOTAL SUBMIT", isFullReport ? g.good + g.bad : slice.length],
    ["TOTAL GOOD", g.good],
    ["TOTAL BAD", g.bad],
    ["TOTAL EARN", g.earned],
  ].forEach((r) => {
    ws.addRow(r).font = { bold: true };
  });
  for (let c = 1; c <= fields.length + 3; c++) ws.getColumn(c).width = c === 1 ? 6 : c <= fields.length + 1 ? 26 : 14;
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// 🚀 Auto-send: 45 MB পর্যন্ত এক ফাইলে, তার বেশি হলে auto-chunk
async function sendUserReportAuto(task, fields, g, items, userChatId, baseName, userCaption, archiveCaption) {
  const SOFT_LIMIT = 45 * 1024 * 1024; // ৪৫ MB (Telegram ৫০ MB লিমিটের নিরাপদ নিচে)

  // প্রথমে পুরোটা বানাও
  const fullBuf = await buildUserReport(task, fields, g, items);
  const totalRows = items.length;
  const actualMB = (fullBuf.length / (1024 * 1024)).toFixed(2);

  // ✅ ৪৫ MB এর নিচে → এক ফাইলেই যাবে (৮০০ KB, ২ MB, ৫ MB, ২০ MB — সব)
  if (fullBuf.length <= SOFT_LIMIT) {
    const sendOne = async (buf, fname, cap) => {
      if (STORAGE_CHAT_ID) {
        const stored = await tgRetry(
          () =>
            bot.telegram.sendDocument(
              STORAGE_CHAT_ID,
              { source: buf, filename: fname },
              { caption: archiveCaption || cap, parse_mode: "HTML" }
            ),
          `pb-storage-${g.userId}`
        );
        await tgRetry(
          () =>
            bot.telegram.copyMessage(userChatId, STORAGE_CHAT_ID, stored.message_id, {
              caption: cap,
              parse_mode: "HTML",
            }),
          `pb-copy-${g.userId}`
        );
      } else {
        await tgRetry(
          () =>
            bot.telegram.sendDocument(
              userChatId,
              { source: buf, filename: fname },
              { caption: cap, parse_mode: "HTML" }
            ),
          `pb-direct-${g.userId}`
        );
      }
    };
    await sendOne(fullBuf, baseName, `${userCaption}\n\n📦 <b>${totalRows} rows</b> · ${actualMB} MB`);
    return { parts: 1, totalRows };
  }

  // 🟡 ৪৫ MB এর বেশি → auto-chunk
  console.log(`[pb-${g.userId}] Report ${actualMB}MB > 45MB, chunking...`);
  const ordered = [...items.filter((x) => x.good), ...items.filter((x) => !x.good)];
  const total = ordered.length;
  const approxRowsPerChunk = Math.max(1000, Math.floor((total * SOFT_LIMIT) / fullBuf.length));

  let partNum = 1;
  for (let start = 0; start < total; start += approxRowsPerChunk) {
    const end = Math.min(start + approxRowsPerChunk, total);
    const chunkBuf = await buildUserReport(task, fields, g, items, { startIdx: start, endIdx: end });
    const chunkMB = (chunkBuf.length / (1024 * 1024)).toFixed(2);
    const chunkName = baseName.replace(/\.xlsx$/, `_Part${partNum}.xlsx`);
    const chunkCap =
      `📊 <b>আপনার রেজাল্ট রিপোর্ট — Part ${partNum}</b>\n\n` +
      `📋 Task: ${esc(task.title)}\n` +
      `📊 Rows: ${end - start} of ${total}\n` +
      `📦 Size: ${chunkMB} MB\n\n` +
      `${totalsBlock(g.good + g.bad, g.good, g.bad, g.earned)}\n\n` +
      `<i>বাকি অংশ পরের ফাইলে যাবে।</i>`;

    try {
      if (STORAGE_CHAT_ID) {
        const stored = await tgRetry(
          () =>
            bot.telegram.sendDocument(
              STORAGE_CHAT_ID,
              { source: chunkBuf, filename: chunkName },
              { caption: archiveCaption || chunkCap, parse_mode: "HTML" }
            ),
          `pb-chunk-storage-${g.userId}-${partNum}`
        );
        await tgRetry(
          () =>
            bot.telegram.copyMessage(userChatId, STORAGE_CHAT_ID, stored.message_id, {
              caption: chunkCap,
              parse_mode: "HTML",
            }),
          `pb-chunk-copy-${g.userId}-${partNum}`
        );
      } else {
        await tgRetry(
          () =>
            bot.telegram.sendDocument(
              userChatId,
              { source: chunkBuf, filename: chunkName },
              { caption: chunkCap, parse_mode: "HTML" }
            ),
          `pb-chunk-direct-${g.userId}-${partNum}`
        );
      }
    } catch (e) {
      console.error(`[pb-${g.userId}] Part ${partNum} failed:`, e.message);
      throw e;
    }
    partNum++;
    await sleep(1000);
  }
  return { parts: partNum - 1, totalRows: total };
}

async function processBad(ctx, session) {
  const adminId = ctx.from.id;
  if (!(await can(adminId, "process"))) return ctx.reply("❌ Unknown command.");
  const doc = ctx.message.document;
  const ext = extOf(doc.file_name);
  if (!FILE_EXTS.includes(ext)) return ctx.reply("❌ শুধু .xlsx, .xls, .csv, .txt বা .tsv ফাইল দিন।");
  if ((doc.file_size || 0) > 19 * 1024 * 1024) return ctx.reply("❌ ফাইল ১৯MB-এর বেশি হতে পারবে না।");

  const waitMsg = await ctx.reply("⏳ Good file প্রসেস হচ্ছে...");
  const taskId = session.taskId;
  const buf = await downloadTg(ctx, doc.file_id);
  const goodSet = extractBadValues(buf, ext);
  if (!goodSet.size) return ctx.reply("❌ ফাইলে কোনো ডাটা পাওয়া যায়নি।");

  const tSnap = await db.collection("tasks").doc(taskId).get();
  if (!tSnap.exists) {
    await clearSession(adminId);
    return ctx.reply("❌ টাস্কটি পাওয়া যায়নি।");
  }
  const task = tSnap.data();
  const subsSnap = await db.collection("submissions").where("taskId", "==", taskId).where("status", "==", "pending").get();
  if (subsSnap.empty) {
    await clearSession(adminId);
    return ctx.reply("📭 এই task-এ কোনো pending submission নেই।");
  }

  const groups = new Map();
  const verdict = new Map();
  const userItems = new Map();
  for (const d of subsSnap.docs) {
    const s = d.data();
    const tf = task.fields?.length ? task.fields : DEFAULT_FIELDS;
    let vals = tf.map((f) => s[f.key]);
    if (!vals.some((v) => norm(v))) {
      vals = Array.isArray(s.allCells) && s.allCells.length ? s.allCells : [s.uid, s.password, s.twoFA];
    }
    const cells = vals.map(norm).filter(Boolean);
    const isGood = cells.some((c) => goodSet.has(c));
    const bad = !isGood;
    verdict.set(d.id, bad ? "bad" : "good");
    const uid = String(s.userId);
    if (!groups.has(uid)) groups.set(uid, { userId: uid, username: s.username, good: 0, bad: 0, earned: 0, price: 0, referredBy: null });
    groups.get(uid)[bad ? "bad" : "good"]++;
    if (!userItems.has(uid)) userItems.set(uid, []);
    userItems.get(uid).push({ s, good: !bad });
  }

  if (![...verdict.values()].some((v) => v === "good")) {
    return ctx.reply("⚠️ Good file-এর কোনো account এই task-এর pending submission-এর সাথে মেলেনি।\nফাইল ভুল হতে পারে — কিছুই প্রসেস হয়নি।");
  }
  await clearSession(adminId);

  const normal = Number(task.pricePerAccount) || 0;
  const milestones = [...(task.milestones || [])].sort((a, b) => a.target - b.target);
  for (const g of groups.values()) {
    let price = normal;
    for (const m of milestones) if (g.good >= m.target) price = Number(m.price) || price;
    g.price = price;
    g.earned = round2(g.good * price);
  }

  const gl = [...groups.values()];
  const existingUsers = new Set();
  for (let i = 0; i < gl.length; i += 100) {
    const snaps = await db.getAll(...gl.slice(i, i + 100).map((g) => userRef(g.userId)));
    snaps.forEach((s) => {
      if (s.exists) {
        existingUsers.add(s.id);
        const g = groups.get(s.id);
        if (g) {
          if (s.get("username")) g.username = s.get("username");
          g.referredBy = s.get("referredBy") || null;
        }
      }
    });
  }

  const rate = await getReferCommission();
  const commMap = new Map();
  if (rate > 0) {
    for (const g of gl) {
      if (!existingUsers.has(g.userId) || !(g.earned > 0) || !g.referredBy) continue;
      const rid = String(g.referredBy);
      if (rid === g.userId) continue;
      const comm = round2(g.earned * (rate / 100));
      if (comm <= 0) continue;
      if (!commMap.has(rid)) commMap.set(rid, { total: 0, items: [] });
      const e = commMap.get(rid);
      e.total = round2(e.total + comm);
      e.items.push({ name: g.username, comm });
    }
    const rids = [...commMap.keys()];
    for (let i = 0; i < rids.length; i += 100) {
      const chunk = rids.slice(i, i + 100);
      const snaps = await db.getAll(...chunk.map((id) => userRef(id)));
      snaps.forEach((s) => {
        if (!s.exists) commMap.delete(s.id);
      });
    }
  }

  const now = Timestamp.now();
  const ops = [];
  for (const d of subsSnap.docs) {
    const s = d.data();
    const v = verdict.get(d.id);
    const price = groups.get(String(s.userId)).price;
    ops.push((b) => b.update(d.ref, { status: v, earned: v === "good" ? price : 0, checkedAt: now, processedBy: adminId }));
  }

  for (const g of gl) {
    if (!existingUsers.has(g.userId)) continue;
    ops.push((b) => b.update(userRef(g.userId), {
      balance: FieldValue.increment(g.earned),
      totalGood: FieldValue.increment(g.good),
      totalBad: FieldValue.increment(g.bad),
      totalPending: FieldValue.increment(-(g.good + g.bad)),
    }));
  }
  for (const [rid, e] of commMap) {
    ops.push((b) => b.update(userRef(rid), {
      balance: FieldValue.increment(e.total),
      totalReferEarning: FieldValue.increment(e.total),
    }));
  }

  const filesSnap = await db.collection("submitted_files").where("taskId", "==", taskId).where("status", "==", "pending").get();
  filesSnap.docs.forEach((d) => ops.push((b) => b.update(d.ref, { status: "processed", processedAt: now })));

  const totalGood = gl.reduce((s, g) => s + g.good, 0);
  const totalBad = gl.reduce((s, g) => s + g.bad, 0);
  const totalPayout = round2(gl.reduce((s, g) => s + g.earned, 0));

  ops.push((b) => b.set(db.collection("reports").doc(), {
    taskId, taskTitle: task.title || "", platform: task.platform || "", pricePerAccount: normal,
    goodCount: totalGood, badCount: totalBad, totalPayout, totalEarned: totalPayout, pendingCount: 0,
    date: new Date().toISOString(), publishedAt: now,
    perUser: gl.map((g) => ({ userId: g.userId, username: g.username, good: g.good, bad: g.bad, earned: g.earned })),
  }));

  await commitOps(ops);
  ctx.telegram.deleteMessage(ctx.chat.id, waitMsg.message_id).catch(() => {});

  for (const [rid, e] of commMap) {
    const names = e.items.map((x) => esc(x.name)).slice(0, 5).join(", ");
    await dm(rid, `🎉 <b>Refer Commission!</b>\n\nআপনার রেফার করা ইউজার (${names}) Good Account দিয়েছে।\n💰 আপনি পেয়েছেন: <b>${tk(e.total)}</b> (${rate}%)`);
  }

  const lines = gl.map((g) => `👤 ${esc(g.username)}: 🟢${g.good} 🔴${g.bad} — ${tk(g.earned)}`);
  const commTotal = round2([...commMap.values()].reduce((s, e) => s + e.total, 0));
  const report = `${hd("✅", "Processing Complete!")}\n📋 Task: <b>${esc(task.title)}</b>\n📅 ${fmtDate(now)}\n\n📊 <b>Summary:</b>\n🟢 Good: ${totalGood}\n🔴 Bad: ${totalBad}\n📦 Total: ${totalGood + totalBad}\n💰 Payout: ${tk(totalPayout)}${commTotal > 0 ? `\n🎁 Refer Commission: ${tk(commTotal)}` : ""}\n\n👥 <b>Per User:</b>\n${lines.join("\n")}`;
  await sendLong(ctx, report, { reply_markup: (await adminMenuFor(adminId)).reply_markup });

  const fieldsList = task.fields?.length ? task.fields : DEFAULT_FIELDS;
  const stamp = fmtDate(new Date());
  const dateStr = stampForFile();

  await ctx.reply(
    STORAGE_CHAT_ID
      ? "⏳ ইউজারদের রিপোর্ট ফাইল Storage-এ আপলোড করে copyMessage দিয়ে পাঠানো হচ্ছে..."
      : "⏳ ইউজারদের রিপোর্ট ফাইল সরাসরি পাঠানো হচ্ছে..."
  );

  for (const g of gl) {
    if (!/^\d+$/.test(g.userId)) continue;
    const userChatId = Number(g.userId);
    const totals = totalsBlock(g.good + g.bad, g.good, g.bad, g.earned);
    const fileName = `${slugOf(task.title)}_result_${g.userId}_${dateStr}.xlsx`;
    const userCaption =
      `📊 <b>আপনার রেজাল্ট রিপোর্ট</b>\n\n📋 Task: ${esc(task.title)}\n📅 Date: ${stamp}\n\n${totals}\n\n<i>এই ফাইলটি শুধু আপনারই — অন্য কারো অ্যাকাউন্ট নেই।</i>`;
    const archiveCaption =
      `📦 <b>Report Archive</b>\n👤 ${esc(g.username)} (UID: <code>${g.userId}</code>)\n📋 ${esc(task.title)}\n📅 ${stamp}\n\n🟢 ${g.good}  🔴 ${g.bad}  💰 ${tk(g.earned)}`;

    try {
      const userItemsArr = userItems.get(g.userId) || [];
      // 🚀 Auto-send: ৪৫ MB পর্যন্ত এক ফাইলে, তার বেশি হলে auto-chunk
      const result = await sendUserReportAuto(
        task,
        fieldsList,
        g,
        userItemsArr,
        userChatId,
        fileName,
        userCaption,
        archiveCaption
      );
      if (result.parts > 1) {
        console.log(`[pb-${g.userId}] Sent ${result.parts} parts for ${result.totalRows} rows`);
      }
    } catch (e) {
      console.error(`report send failed (${g.userId}):`, e.message);

      const retry = e.response?.parameters?.retry_after;
      if (retry) {
        await sleep((retry + 1) * 1000);
        try {
          await sendUserReportAuto(
            task,
            fieldsList,
            g,
            userItems.get(g.userId) || [],
            userChatId,
            fileName,
            userCaption,
            archiveCaption
          );
        } catch (e2) {
          console.error(`retry failed (${g.userId}):`, e2.message);
        }
      } else if (!String(e.message).includes("403")) {
        await dm(
          g.userId,
          `📊 <b>রেজাল্ট প্রস্তুত!</b>\n\n📋 ${esc(task.title)}\n📅 ${stamp}\n\n${totals}\n\n⚠️ ফাইল পাঠাতে সমস্যা হয়েছে — admin-এর সাথে যোগাযোগ করুন।`
        ).catch(() => {});
      }
    }
    await sleep(1500);
  }
}

/* ---- Withdrawals (Task + OTP দুটোই এখানে আসে) ---- */
hubHears(
  ABTN.wd,
  adminOnly(async (ctx) => {
    const snap = await db.collection("withdrawals").where("status", "==", "pending").get();
    if (snap.empty) return ctx.reply("📭 কোনো pending withdraw নেই।");
    const docs = snap.docs
      .sort((a, b) => (toDate(a.get("requestedAt"))?.getTime() || 0) - (toDate(b.get("requestedAt"))?.getTime() || 0))
      .slice(0, 10);
    for (const d of docs) {
      const w = d.data();
      const kb = Markup.inlineKeyboard([
        [ib("Approve", `wdp_ok:${d.id}`, "success"), ib("Reject", `wdp_no:${d.id}`, "danger")],
      ]);
      await ctx.reply(
        `💸 Withdraw Request ${w.balanceType === "otp" ? "(📱 OTP Balance)" : "(💰 Task Balance)"}\n\n👤 ${w.username}\n🆔 ${w.userId}\n💰 ${tk(w.amount)}\n💳 ${String(w.method).toUpperCase()}\n📱 ${w.accountNum}\n🕐 ${fmtDate(w.requestedAt)}`,
        { reply_markup: kb.reply_markup }
      );
    }
    if (snap.size > docs.length) await ctx.reply(`… আরও ${snap.size - docs.length}টি pending আছে।`);
  }, "wd")
);

bot.action(
  /^wdp_ok:(.+)$/,
  adminCb(async (ctx) => {
    const ref = db.collection("withdrawals").doc(ctx.match[1]);
    let w;
    try {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw new Error("NOT_FOUND");
        w = s.data();
        if (w.status !== "pending") throw new Error("DONE");
        tx.update(ref, { status: "approved", approvedAt: Timestamp.now(), approvedBy: ctx.from.id });
      });
    } catch (e) {
      if (e.message === "NOT_FOUND" || e.message === "DONE") {
        return ctx.answerCbQuery(e.message === "DONE" ? "⚠️ আগেই প্রসেস হয়েছে।" : "❌ পাওয়া যায়নি।", {
          show_alert: true,
        });
      }
      throw e;
    }
    await ctx.answerCbQuery("🟢 Approved");
    await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n🟢 APPROVED`).catch(() => {});
    await dm(
      w.userId,
      `✅ <b>Withdraw Approved!</b>\n\n💰 ${tk(w.amount)}\n💳 ${esc(String(w.method).toUpperCase())}\n📱 ${esc(w.accountNum)}\n\nশীঘ্রই পেমেন্ট পাবেন। ধন্যবাদ! 🎉`
    );
    PROOF.postWithdraw(w).catch((e) => console.error("proof:", e.message));
  }, "wd")
);

bot.action(
  /^wdp_no:(.+)$/,
  adminCb(async (ctx) => {
    const ref = db.collection("withdrawals").doc(ctx.match[1]);
    let w;
    try {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw new Error("NOT_FOUND");
        w = s.data();
        if (w.status !== "pending") throw new Error("DONE");
        const uref = userRef(w.userId);
        const us = await tx.get(uref);
        tx.update(ref, { status: "rejected", rejectedAt: Timestamp.now(), rejectedBy: ctx.from.id });
        if (us.exists) {
          const field = w.balanceType === "otp" ? "otpBalance" : "balance";
          tx.update(uref, { [field]: round2((Number(us.get(field)) || 0) + Number(w.amount)) });
        }
      });
    } catch (e) {
      if (e.message === "NOT_FOUND" || e.message === "DONE") {
        return ctx.answerCbQuery(e.message === "DONE" ? "⚠️ আগেই প্রসেস হয়েছে।" : "❌ পাওয়া যায়নি।", {
          show_alert: true,
        });
      }
      throw e;
    }
    await ctx.answerCbQuery("🔴 Rejected");
    await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n🔴 REJECTED`).catch(() => {});
    await dm(
      w.userId,
      `🔴 <b>Withdraw Rejected</b>\n\n💰 ${tk(w.amount)} আপনার ${w.balanceType === "otp" ? "OTP Balance-এ" : "ব্যালেন্সে"} ফেরত দেওয়া হয়েছে।\n\nপ্রশ্ন থাকলে admin-এর সাথে যোগাযোগ করুন।`
    );
  }, "wd")
);


/* ---- Broadcast (টেক্সট / ছবি / ভিডিও) ---- */
hubHears(
  ABTN.bc,
  adminOnly(async (ctx) => {
    await setSession(ctx.from.id, { action: "bc_compose" });
    return ctx.reply(`${hd("📢", "Broadcast")}\nযে message (টেক্সট / ছবি / ভিডিও) পাঠাতে চান সেটা পাঠান।\n\n⚠️ সব user-এর কাছে যাবে।`, {
      parse_mode: "HTML",
    });
  }, "bc")
);

bot.action(
  "bc_yes",
  adminCb(async (ctx) => {
    const s = await getSession(ctx.from.id);
    if (!s || s.action !== "bc_confirm" || !s.msgId) {
      return ctx.answerCbQuery("⚠️ কোনো pending broadcast নেই।", { show_alert: true });
    }
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);

    const { msgId, chatId: adminChatId } = s;
    const chatId = ctx.callbackQuery.message.chat.id;
    const callbackMsgId = ctx.callbackQuery.message.message_id;
    const upd = (text) =>
      ctx.telegram.editMessageText(chatId, callbackMsgId, undefined, text, { parse_mode: "HTML" }).catch(() => {});

    runBg(
      ctx,
      async () => {
        await db.collection("notices").add({
          title: "📢 Admin Broadcast",
          message: "Media/Text Broadcast",
          apkUrl: null,
          linkUrl: null,
          active: true,
          createdAt: Timestamp.now(),
          source: "telegram_broadcast",
        });
        const snap = await db.collection("users").select("telegramId", "role").get();
        const targets = snap.docs.filter((d) => d.get("telegramId") != null && d.get("role") !== "admin");
        const total = targets.length;
        let sent = 0;
        let failed = 0;
        await upd(`📢 Broadcast চলছে...\n\n⏳ 0/${total}`);
        for (let i = 0; i < total; i++) {
          const chat = Number(targets[i].get("telegramId")) || targets[i].id;
          try {
            await ctx.telegram.copyMessage(chat, adminChatId, msgId);
            sent++;
          } catch (e) {
            const retry = e.response?.parameters?.retry_after;
            if (retry) {
              await sleep((retry + 1) * 1000);
              try {
                await ctx.telegram.copyMessage(chat, adminChatId, msgId);
                sent++;
              } catch {
                failed++;
              }
            } else {
              failed++;
            }
          }
          if ((i + 1) % 20 === 0) {
            await sleep(1000);
            await upd(`📢 Broadcast চলছে...\n\n⏳ ${i + 1}/${total}\n🟢 Sent: ${sent}\n🔴 Failed: ${failed}`);
          }
        }
        await upd(`✅ <b>Broadcast Complete!</b>\n\n🟢 Sent: ${sent}\n🔴 Failed: ${failed}\n📊 Total: ${total}`);
      },
      false
    );
  }, "bc")
);

bot.action(
  "bc_no",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    return edit(ctx, "🔴 Broadcast বাতিল হয়েছে।");
  }, "bc")
);

/* ---- Settings ---- */
async function renderSettings() {
  const c = await getWdConfig();
  const rate = await getReferCommission();
  const mOn = (m) => c.methods[m] !== false;
  const why = !c.masterOn ? " (মূল সুইচ OFF)" : !c.anyMethod ? " (সব method OFF)" : "";
  const text =
    `${hd("⚙️", "Settings")}\n💸 Withdraw: <b>${c.withdrawEnabled ? "🟢 চালু" : "🔴 বন্ধ"}</b>${why}\n` +
    Object.keys(METHODS).map((m) => `${mOn(m) ? "✅" : "❌"} ${METHODS[m]}`).join("   ") +
    `\n\n💰 Min Withdraw: ${tk(c.minWithdraw)}\n📈 Max Withdraw: ${tk(c.maxWithdraw)}\n🎁 Referral Rate: <b>${rate}%</b>\n\n` +
    `<i>নিচের বাটনে চাপলেই ON/OFF হবে। সব method OFF করলে withdraw নিজে থেকেই বন্ধ হয়ে যায়। (Task ও OTP — দুই Withdraw-এই প্রযোজ্য)</i>\n\n` +
    `<i>Min/Max বদলাতে:</i>\n/setcfg minWithdraw 100\n/setcfg maxWithdraw 50000`;
  const mb = Object.keys(METHODS).map((m) => ib(`${NT}${mOn(m) ? "✅" : "❌"} ${METHODS[m]}`, `pm_tog:${m}`, mOn(m) ? "success" : "danger"));
  const usdtRate = c.usdtRate || getUsdtRate();
  const binanceLine =
    `\n\n🪙 <b>Binance USDT:</b>\n` +
    `📉 Min: <b>${c.binanceUsdt.minUsdt} USDT</b> (≈ ${tk(c.binanceUsdt.minUsdt * usdtRate)})\n` +
    `📈 Max: <b>${c.binanceUsdt.maxUsdt} USDT</b> (≈ ${tk(c.binanceUsdt.maxUsdt * usdtRate)})\n` +
    `💱 1 USDT = ৳${money(usdtRate)}`;
  const fullText = text + binanceLine;
  const kb = Markup.inlineKeyboard([
    [ib(c.withdrawEnabled ? "🔴 Withdraw OFF করুন" : "🟢 Withdraw ON করুন", "wd_master", c.withdrawEnabled ? "danger" : "success")],
    mb.slice(0, 2),
    mb.slice(2, 4),
    [ib(`🎁 Referral Commission বদলান (এখন ${rate}%)`, "setref_prompt", "primary")],
    [ib("💳 Method Limits (Min/Max BDT)", "wl_home", "primary")],
    [ib(`🪙 Binance USDT (${c.binanceUsdt.minUsdt}–${c.binanceUsdt.maxUsdt} USDT)`, "bn_usdt_set", "primary")],
    [ib("📱 Number Panel (OTP) Settings", "npa_set", "success")],
  ]);
  return { text: fullText, kb };
}

hubHears(
  ABTN.settings,
  adminOnly(async (ctx) => {
    const { text, kb } = await renderSettings();
    return ctx.reply(text, kbx(kb));
  }, "settings")
);

bot.action(
  "wd_master",
  adminCb(async (ctx) => {
    const c = await getWdConfig();
    const cfgRef = db.collection("settings").doc("withdraw_config");
    const pmRef = db.collection("settings").doc("payment_methods");
    if (c.withdrawEnabled) {
      await cfgRef.set({ withdrawEnabled: false }, { merge: true });
      await ctx.answerCbQuery("🔴 Withdraw বন্ধ হয়েছে");
    } else {
      await cfgRef.set({ withdrawEnabled: true }, { merge: true });
      if (!c.anyMethod) await pmRef.set({ bkash: true, nagad: true, rocket: true, binance: true }, { merge: true });
      await ctx.answerCbQuery("🟢 Withdraw চালু হয়েছে");
    }
    const r = await renderSettings();
    return edit(ctx, r.text, r.kb);
  }, "settings")
);

bot.action(
  /^pm_tog:(.+)$/,
  adminCb(async (ctx) => {
    const m = ctx.match[1];
    if (!METHODS[m]) return ctx.answerCbQuery("❌ method সঠিক নয়।", { show_alert: true });
    const c = await getWdConfig();
    const nowOn = c.methods[m] === false;
    await db.collection("settings").doc("payment_methods").set({ [m]: nowOn }, { merge: true });
    const r = await renderSettings();
    const allOff = !Object.keys(METHODS).some((k) => (k === m ? nowOn : c.methods[k] !== false));
    await ctx.answerCbQuery(`${METHODS[m]} ${nowOn ? "চালু ✅" : "বন্ধ ❌"}${allOff ? " — সব method বন্ধ, তাই Withdraw বন্ধ" : ""}`, { show_alert: allOff });
    return edit(ctx, r.text, r.kb);
  }, "settings")
);

bot.action(
  "setref_prompt",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "setref_wait" });
    return edit(ctx, "🎁 <b>নতুন Referral Commission কত পার্সেন্ট (%) দিতে চান?</b>\n\nশুধু সংখ্যা লিখে পাঠান।\nযেমন: <code>5</code> অথবা <code>3.5</code>\n\nবাতিল: /menu");
  }, "settings")
);

bot.command(
  "setcfg",
  adminOnly(async (ctx) => {
    const parts = ctx.message.text.trim().split(/\s+/);
    const key = parts[1];
    const raw = parts.slice(2).join(" ");
    if (!key || !raw || !/^\w+$/.test(key)) {
      return ctx.reply("⚠️ ব্যবহার: /setcfg <key> <value>\nযেমন: /setcfg minWithdraw 100");
    }
    let val;
    if (raw === "true") val = true;
    else if (raw === "false") val = false;
    else if (raw !== "" && Number.isFinite(Number(raw))) val = Number(raw);
    else val = raw;
    await db.collection("settings").doc("withdraw_config").set({ [key]: val }, { merge: true });
    return ctx.reply(`🟢 ${key} = ${val} সেট হয়েছে।`);
  }, "settings")
);

bot.command(
  "setref",
  adminOnly(async (ctx) => {
    const parts = ctx.message.text.trim().split(/\s+/);
    const rate = parseFloat(parts[1]);
    if (isNaN(rate) || rate < 0 || rate > 100) {
      return ctx.reply("⚠️ ব্যবহার: /setref <rate>\nযেমন: /setref 5 (অথবা 3.5, 2.451)");
    }
    await db.collection("settings").doc("referral_config").set({ commissionRate: rate }, { merge: true });
    return ctx.reply(`🟢 Referral Commission সফলভাবে ${rate}% সেট করা হয়েছে।`);
  }, "settings")
);

// 🪙 Binance USDT min/max সেট (BDT-র বদলে সরাসরি USDT-তে)
bot.command(
  "setbinance",
  adminOnly(async (ctx) => {
    const parts = ctx.message.text.trim().split(/\s+/);
    const minU = parseFloat(parts[1]);
    const maxU = parseFloat(parts[2]);
    if (isNaN(minU) || minU <= 0 || isNaN(maxU) || maxU <= minU) {
      return ctx.reply(
        "⚠️ ব্যবহার: /setbinance <min_usdt> <max_usdt>\nযেমন: /setbinance 10 1000",
        { parse_mode: "HTML" }
      );
    }
    await db.collection("settings").doc("binance_config").set({ minUsdt: minU, maxUsdt: maxU }, { merge: true });
    const r = getUsdtRate();
    return ctx.reply(
      `🟢 Binance USDT Limits সেট হয়েছে:\n\n` +
      `📉 Min: <b>${minU} USDT</b> (≈ ${tk(minU * r)})\n` +
      `📈 Max: <b>${maxU} USDT</b> (≈ ${tk(maxU * r)})\n` +
      `💱 Rate: 1 USDT = ৳${money(r)}`,
      { parse_mode: "HTML" }
    );
  }, "settings")
);

// 🪙 Binance USDT settings screen (button থেকে)
bot.action(
  "bn_usdt_set",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    const c = await getWdConfig();
    const r = c.usdtRate || getUsdtRate();
    return edit(
      ctx,
      `${hd("🪙", "Binance USDT Limits")}\n\n` +
      `📉 Min: <b>${c.binanceUsdt.minUsdt} USDT</b> (≈ ${tk(c.binanceUsdt.minUsdt * r)})\n` +
      `📈 Max: <b>${c.binanceUsdt.maxUsdt} USDT</b> (≈ ${tk(c.binanceUsdt.maxUsdt * r)})\n` +
      `💱 Rate: 1 USDT = ৳${money(r)}\n\n` +
      `নতুন Min/Max সেট করতে কমান্ড দিন:\n` +
      `<code>/setbinance ${c.binanceUsdt.minUsdt} ${c.binanceUsdt.maxUsdt}</code>\n\n` +
      `<i>💡 উদাহরণ: /setbinance 10 1000</i>`,
      Markup.inlineKeyboard([[ib("⬅️ Settings", "wl_back", "primary")]])
    );
  }, "settings")
);

/* ---- 💳 Method Limits (প্রতিটি পেমেন্ট method-এর Min/Max withdraw) ---- */
async function limitsScreen(ctx) {
  const c = await getWdConfig();
  const usdtRate = c.usdtRate || getUsdtRate();
  const bdtMethods = Object.keys(METHODS).filter((m) => m !== "binance");
  const rows = bdtMethods.map((m) => [ib(`${METHODS[m]}: ${tk(c.limits[m].min)} – ${tk(c.limits[m].max)}`, `wl_e:${m}`, "primary")]);
  rows.push([ib(`🪙 Binance USDT: ${c.binanceUsdt.minUsdt} – ${c.binanceUsdt.maxUsdt} USDT`, "bn_usdt_set", "success")]);
  rows.push([ib("⬅️ Settings", "wl_back", "primary")]);
  return screen(ctx,
    `${hd("💳", "Method Limits")}\n\n` +
    `<b>BDT Methods</b> — বাটনে চাপুন\n` +
    `<b>Binance</b> — USDT-তে সেট (আলাদা স্ক্রিনে)\n\n` +
    `<i>💱 1 USDT = ৳${money(usdtRate)}</i>`,
    Markup.inlineKeyboard(rows));
}
bot.action("wl_home", adminCb(async (ctx) => { await ctx.answerCbQuery(); return limitsScreen(ctx); }, "settings"));
bot.action("wl_back", adminCb(async (ctx) => { await ctx.answerCbQuery(); const r = await renderSettings(); return edit(ctx, r.text, r.kb); }, "settings"));
bot.action(
  /^wl_e:(bkash|nagad|rocket|binance)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const m = ctx.match[1];
    const c = await getWdConfig();
    await setSession(ctx.from.id, { action: "wl_edit", method: m });
    return ctx.reply(`✏️ <b>${METHODS[m]}</b> — এখন: ${tk(c.limits[m].min)} – ${tk(c.limits[m].max)}\n\nনতুন <b>Min ও Max</b> লিখুন। যেমন: <code>100 5000</code>\nবাতিল: /menu`, { parse_mode: "HTML" });
  }, "settings")
);

/* ------------------------------------------------------------------ */
/*  ADMIN: USER MANAGE                                                 */
/* ------------------------------------------------------------------ */
const BAL_LABEL = { balance: "💰 Task Balance", shopBalance: "🛍 Shop Balance", otpBalance: "📱 OTP Balance" };

const userCard = (u) => {
  const w = Object.entries(u.wallets || {})
    .filter(([m, x]) => METHODS[m] && x?.number)
    .map(([m, x]) => `${METHODS[m]}: ${x.number}`)
    .join(", ");
  return (
    `${hd("👤", esc(u.username))}\n🆔 UID: <code>${u.id}</code>\n` +
    (u.telegramUsername ? `📛 @${esc(u.telegramUsername)}\n` : "") +
    `💰 Balance: ${tkd(u.balance)}\n📱 OTP Balance: ${tkd(u.otpBalance)} (OTP: ${u.otpCount || 0})\n🛍 Shop Balance: ${tkd(u.shopBalance)}\n🟢 Good: ${u.totalGood || 0}  🔴 Bad: ${u.totalBad || 0}  🟡 Pending: ${u.totalPending || 0}\n💳 Wallet: ${esc(w || "নেই")}`
  );
};
const userCardKb = (id) =>
  Markup.inlineKeyboard([
    [ib("➕ Balance যোগ", `um_add:${id}`, "success"), ib("➖ Balance কাটুন", `um_sub:${id}`, "danger")],
    [ib("✏️ Balance Set", `um_bs:${id}:balance`, "primary")],
    [ib("➕ Shop Balance", `um_sadd:${id}`, "success"), ib("➖ Shop Balance", `um_ssub:${id}`, "danger")],
    [ib("✏️ Shop Balance Set", `um_bs:${id}:shopBalance`, "primary")],
    [ib("✏️ OTP Balance Set", `um_bs:${id}:otpBalance`, "primary")],
    [ib("✏️ Good", `um_set:${id}:good`, "success"), ib("✏️ Bad", `um_set:${id}:bad`, "danger"), ib("✏️ Pending", `um_set:${id}:pending`, "primary")],
    [ib("📱 OTP Balance/Rate (OTP Admin)", `npa_u_${id}`, "success")],
    [ib("🔁 নতুন Telegram ID-তে সরান", `um_mv:${id}`, "primary")],
  ]);

hubHears(
  ABTN.manage,
  adminOnly(async (ctx) => {
    await setSession(ctx.from.id, { action: "um_search" });
    return ctx.reply(`${hd("🔎", "User Manage")}\nUsername / Telegram ID (UID) / @telegram-username লিখুন:\n\nবাতিল: /menu`, {
      parse_mode: "HTML",
    });
  }, "manage")
);

bot.action(
  /^um_sel:(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const u = await getUser(ctx.match[1]);
    if (!u) return edit(ctx, "❌ user পাওয়া যায়নি।");
    return edit(ctx, userCard(u), userCardKb(u.id));
  }, "manage")
);

// ➕/➖ Task Balance ও ➕/➖ Shop Balance
// (আগের ভুল: "sub".startsWith("s") সত্য হওয়ায় ➖ Balance কাটুন আসলে Shop Balance থেকে কাটত)
bot.action(
  /^um_(add|sub|sadd|ssub):(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const [, op, uid] = ctx.match;
    const u = await getUser(uid);
    if (!u) return edit(ctx, "❌ user পাওয়া যায়নি।");
    const field = op === "sadd" || op === "ssub" ? "shopBalance" : "balance";
    await setSession(ctx.from.id, { action: "um_amount", op: op.endsWith("add") ? "add" : "sub", uid, field });
    return ctx.reply(
      `${op.endsWith("add") ? "➕ যোগ" : "➖ কাটা"} (${BAL_LABEL[field]}) — <b>${esc(u.username)}</b> (এখন ${tk(u[field])})\n\nকত টাকা? (শুধু সংখ্যা, বাতিল: /menu)`,
      { parse_mode: "HTML" }
    );
  }, "manage")
);

// ✏️ Balance Set (Task / Shop / OTP) — সরাসরি নির্দিষ্ট অঙ্কে বসানো
bot.action(
  /^um_bs:(\d+):(balance|shopBalance|otpBalance)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const [, uid, field] = ctx.match;
    const u = await getUser(uid);
    if (!u) return edit(ctx, "❌ user পাওয়া যায়নি।");
    await setSession(ctx.from.id, { action: "um_amount", op: "set", uid, field });
    return ctx.reply(
      `✏️ <b>SET</b> (${BAL_LABEL[field]}) — <b>${esc(u.username)}</b>\nএখন আছে: <b>${tk(u[field])}</b>\n\nনতুন ব্যালেন্স কত হবে? (শুধু সংখ্যা, ০ ও চলবে)\nবাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }, "manage")
);

bot.action(
  /^um_set:(\d+):(good|bad|pending)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const [, uid, kind] = ctx.match;
    const u = await getUser(uid);
    if (!u) return edit(ctx, "❌ user পাওয়া যায়নি।");
    const cur = { good: u.totalGood, bad: u.totalBad, pending: u.totalPending }[kind] || 0;
    await setSession(ctx.from.id, { action: "um_cnt", uid, kind });
    return ctx.reply(
      `✏️ <b>${esc(u.username)}</b> — ${kind.toUpperCase()} এখন: <b>${cur}</b>\n\nনতুন সংখ্যা লিখুন (যেমন <code>120</code>)\nঅথবা যোগ/বিয়োগ: <code>+10</code> / <code>-5</code>\n\nবাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }, "manage")
);

bot.action(
  /^um_mv:(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const u = await getUser(ctx.match[1]);
    if (!u) return edit(ctx, "❌ user পাওয়া যায়নি।");
    await setSession(ctx.from.id, { action: "um_newid", oldId: u.id });
    return ctx.reply(
      `🔁 <b>${esc(u.username)}</b> (UID <code>${u.id}</code>)-এর সব ডাটা নতুন Telegram ID-তে যাবে।\n\n1️⃣ ইউজারকে নতুন অ্যাকাউন্টে বট /start দিতে বলুন\n2️⃣ তার নতুন Telegram ID (শুধু সংখ্যা) এখানে লিখুন:\n\nবাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }, "manage")
);

bot.action(
  "um_no",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    return edit(ctx, "⚪ বাতিল হয়েছে।");
  }, "manage")
);

bot.action(
  "um_mv_ok",
  adminCb(async (ctx) => {
    const s = await getSession(ctx.from.id);
    if (!s || s.action !== "um_mv_confirm") {
      return ctx.answerCbQuery("⚠️ সেশন শেষ। আবার চেষ্টা করুন।", { show_alert: true });
    }
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    await edit(ctx, "⏳ ডাটা সরানো হচ্ছে...");
    return runBg(ctx, () => moveUser(ctx, s.oldId, s.newId));
  }, "manage")
);

async function moveUser(ctx, oldId, newId) {
  const [oldSnap, newSnap] = await Promise.all([userRef(oldId).get(), userRef(newId).get()]);
  if (!oldSnap.exists) return ctx.reply("❌ পুরনো user পাওয়া যায়নি।");
  const old = oldSnap.data();
  const nu = newSnap.exists ? newSnap.data() : null;
  const now = Timestamp.now();
  const sum = (k) => (Number(old[k]) || 0) + (Number(nu?.[k]) || 0);
  const earlier = [old.createdAt, nu?.createdAt]
    .filter(Boolean)
    .sort((x, y) => (toDate(x)?.getTime() || 0) - (toDate(y)?.getTime() || 0))[0];
  const data = {
    ...old,
    telegramId: Number(newId),
    telegramUsername: nu?.telegramUsername ?? null,
    telegramLinkedAt: now,
    role: old.role === "admin" || nu?.role === "admin" ? "admin" : old.role === "subadmin" || nu?.role === "subadmin" ? "subadmin" : "user",
    balance: round2(sum("balance")),
    otpBalance: round2(sum("otpBalance")),
    shopBalance: round2(sum("shopBalance")),
    otpCount: sum("otpCount"),
    otpReferEarning: round2(sum("otpReferEarning")),
    totalGood: sum("totalGood"),
    totalBad: sum("totalBad"),
    totalPending: sum("totalPending"),
    referCount: sum("referCount"),
    totalReferEarning: round2(sum("totalReferEarning")),
    wallets: { ...(old.wallets || {}), ...(nu?.wallets || {}) },
    customBadge: nu?.customBadge ?? old.customBadge ?? null,
    customBadgeColor: nu?.customBadgeColor ?? old.customBadgeColor ?? null,
    referredBy: nu?.referredBy ?? old.referredBy ?? null,
    lang: nu?.lang ?? old.lang ?? null,
    createdAt: earlier ?? now,
  };
  const [subs, wds, files, refd] = await Promise.all([
    db.collection("submissions").where("userId", "==", String(oldId)).select().get(),
    db.collection("withdrawals").where("userId", "==", String(oldId)).select().get(),
    db.collection("submitted_files").where("userId", "==", String(oldId)).select().get(),
    db.collection("users").where("referredBy", "==", String(oldId)).select().get(),
  ]);
  const ops = [(b) => b.set(userRef(newId), data)];
  [...subs.docs, ...wds.docs, ...files.docs].forEach((d) => ops.push((b) => b.update(d.ref, { userId: String(newId) })));
  refd.docs.forEach((d) => ops.push((b) => b.update(d.ref, { referredBy: String(newId) })));
  ops.push((b) => b.delete(sessRef(oldId)));
  ops.push((b) => b.delete(userRef(oldId)));
  await commitOps(ops);
  I18N.setLang(newId, data.lang);

  await ctx.reply(
    `✅ <b>${nu ? "মার্জ সম্পন্ন!" : "সরানো সম্পন্ন!"}</b>\n\n👤 ${esc(old.username)}\n🆔 ${oldId} ➜ <code>${newId}</code>\n💰 Balance: ${nu ? `${tk(old.balance)} + ${tk(nu.balance)} = ${tk(data.balance)}` : tk(old.balance)}\n📱 OTP Balance: ${tk(data.otpBalance)}\n🛍 Shop Balance: ${tk(data.shopBalance)}\n📋 ${subs.size} submissions • 💸 ${wds.size} withdrawals`,
    { parse_mode: "HTML", reply_markup: (await adminMenuFor(ctx.from.id)).reply_markup }
  );
  await dm(
    newId,
    `✅ <b>আপনার অ্যাকাউন্ট এই Telegram ID-তে সরানো হয়েছে!</b>\n\n💰 Balance: ${tk(data.balance)}\n📱 OTP Balance: ${tk(data.otpBalance)}\n🛍 Shop Balance: ${tk(data.shopBalance)}\n🟢 Good: ${data.totalGood || 0}  🔴 Bad: ${data.totalBad || 0}\n\nমেনু দেখতে /menu দিন।`
  );
}

/* ------------------------------------------------------------------ */
/*  ADMIN: TASKS (নতুন task + এডিট + আবার চালু)                         */
/* ------------------------------------------------------------------ */
const PLATFORMS = ["Facebook", "Twitter", "Instagram", "LinkedIn", "TikTok", "Gmail", "WhatsApp", "Other"];
const ADDTASK_FORMAT =
  "➕ নতুন Task বানাতে এই ফরম্যাটে পাঠান:\n\n" +
  "/addtask\nTitle: Facebook Account Create\nPrice: 6\nPlatform: Facebook\n" +
  "Start: 2026-11-16 10:00\nEnd: 2026-11-17 22:00\nMilestones: 500:7, 1000:8\n" +
  "Fields: UID, Password, 2FA Key\nDescription: ছোট বিবরণ\nRules: প্রথম লাইন\nদ্বিতীয় লাইন\n\n" +
  "Title, Price, Start, End বাধ্যতামূলক। বাকিগুলো ঐচ্ছিক (Fields না দিলে UID, Password, 2FA Key)।\n" +
  "সময় বাংলাদেশ সময়। Platform: " + PLATFORMS.join(", ") + "\n\n" +
  "💡 পুরনো task আবার চালাতে নতুন বানানো লাগবে না — 🎯 Tasks থেকে task বেছে এডিট করুন।";

const parseDhaka = (v) => {
  const m = String(v || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4].padStart(2, "0")}:${m[5]}:00+06:00`);
  return isNaN(d.getTime()) ? null : d;
};
const makeFieldKey = (label) =>
  String(label).trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").substring(0, 20) ||
  "f_" + crypto.randomBytes(3).toString("hex");
const parseMilestones = (str) =>
  String(str || "")
    .split(",")
    .map((x) => x.split(":"))
    .filter((p) => p.length === 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
    .map((p) => ({ target: parseInt(p[0], 10), price: Number(p[1]) }))
    .sort((a, b) => a.target - b.target);
function buildFields(labels) {
  const used = new Set();
  return labels.map((label) => {
    let key = makeFieldKey(label);
    const base = key;
    let n = 1;
    while (used.has(key)) key = `${base}_${n++}`;
    used.add(key);
    return { key, label };
  });
}

bot.command(
  "addtask",
  adminOnly(async (ctx) => {
    const body = ctx.message.text.replace(/^\/addtask(@\w+)?/i, "").trim();
    if (!body) return ctx.reply(ADDTASK_FORMAT);
    const map = {};
    let last = null;
    for (const line of body.split(/\r?\n/)) {
      const m = line.match(/^\s*(title|description|price|platform|start|end|milestones|fields|rules)\s*:\s*(.*)$/i);
      if (m) {
        last = m[1].toLowerCase();
        map[last] = m[2];
      } else if (last === "rules" || last === "description") {
        map[last] += "\n" + line;
      }
    }
    const title = (map.title || "").trim();
    const price = Number(map.price);
    const start = parseDhaka(map.start);
    const end = parseDhaka(map.end);
    if (!title) return ctx.reply("❌ Title দিন।\n\n" + ADDTASK_FORMAT);
    if (!Number.isFinite(price) || price <= 0) return ctx.reply("❌ Price সঠিক নয়।");
    if (!start || !end) return ctx.reply("❌ Start/End ফরম্যাট ভুল। যেমন: 2026-11-16 10:00");
    if (start >= end) return ctx.reply("❌ End time Start-এর পরে হতে হবে।");
    const platform = PLATFORMS.find((p) => p.toLowerCase() === String(map.platform || "").trim().toLowerCase()) || "Other";

    const milestones = parseMilestones(map.milestones);
    const labels = String(map.fields || "UID, Password, 2FA Key").split(",").map((x) => x.trim()).filter(Boolean);
    if (!labels.length) return ctx.reply("❌ কমপক্ষে একটা field দিন।");
    const fields = buildFields(labels);

    const ref = await db.collection("tasks").add({
      title,
      description: (map.description || "").trim(),
      pricePerAccount: price,
      milestones,
      platform,
      fields,
      rules: (map.rules || "").trim(),
      startTime: Timestamp.fromDate(start),
      endTime: Timestamp.fromDate(end),
      active: true,
      createdAt: Timestamp.now(),
    });
    return ctx.reply(
      `🟢 Task তৈরি হয়েছে!\n\n📋 ${title}\n💰 ৳${money(price)}/account\n📝 Fields: ${labels.join(" | ")}\n🔥 Milestones: ${
        milestones.length ? milestones.map((m) => `${m.target}=৳${m.price}`).join(", ") : "নেই"
      }\n⏰ ${fmtDate(start)} → ${fmtDate(end)}\n🆔 ${ref.id}`
    );
  }, "tasks")
);

async function adminTaskList() {
  const snap = await db.collection("tasks").where("active", "==", true).get();
  const tasks = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0))
    .slice(0, 30);
  const head = `${hd("🎯", "Tasks")}\n➕ নতুন task: /addtask পাঠান (ফরম্যাট দেখাবে)\n✏️ পুরনো task চালু/এডিট করতে নিচ থেকে বেছে নিন\n`;
  if (!tasks.length) return { text: head + "\n📭 কোনো task নেই।", kb: Markup.inlineKeyboard([[ib("🔄 Refresh", "tk_list", "primary")]]) };
  const lines = tasks.map((t, i) => `${i + 1}. ${stateEmoji[taskState(t)]} ${esc(t.title)} — ৳${money(t.pricePerAccount)}`);
  const kb = Markup.inlineKeyboard(
    tasks.map((t) => [ib(`${NT}${stateEmoji[taskState(t)]} ✏️ ${String(t.title || "").slice(0, 28)}`, `tke:${t.id}`, taskState(t) === "open" ? "success" : "primary")])
  );
  return { text: `${head}\n${lines.join("\n")}`, kb };
}

hubHears(
  ABTN.tasks,
  adminOnly(async (ctx) => {
    const { text, kb } = await adminTaskList();
    return ctx.reply(text, kbx(kb));
  }, "tasks")
);
bot.action(
  "tk_list",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const { text, kb } = await adminTaskList();
    return edit(ctx, text, kb);
  }, "tasks")
);

const taskAdminText = (t) => `${taskText(t)}${taskState(t) === "closed" ? "\n\n💡 বন্ধ task আবার চালু করলে নতুন ID-তে নতুন batch হবে (পুরনো ফাইল আলাদা থাকবে)।" : ""}\n\n📝 Fields: ${esc((t.fields?.length ? t.fields : DEFAULT_FIELDS).map((f) => f.label || f.key).join(" | "))}`.slice(0, 4000);
const taskAdminKb = (id) =>
  Markup.inlineKeyboard([
    [ib("✏️ Title", `tkf:${id}:title`, "primary"), ib("💰 Price", `tkf:${id}:price`, "primary")],
    [ib("⏰ Start", `tkf:${id}:start`, "primary"), ib("⏰ End", `tkf:${id}:end`, "primary")],
    [ib("🔁 +6 ঘণ্টা", `tkx:${id}:6`, "success"), ib("🔁 +24 ঘণ্টা", `tkx:${id}:24`, "success"), ib("🔁 +3 দিন", `tkx:${id}:72`, "success")],
    [ib("📝 Description", `tkf:${id}:description`, "primary"), ib("📜 Rules", `tkf:${id}:rules`, "primary")],
    [ib("🔥 Milestones", `tkf:${id}:milestones`, "primary"), ib("🧾 Fields", `tkf:${id}:fields`, "primary")],
    [ib("🔴 Close now", `tk_close:${id}`, "danger"), ib("🗑 Delete", `tkd:${id}`, "danger")],
    [ib("⬅️ Tasks", "tk_list", "primary")],
  ]);

async function showTaskAdmin(ctx, id) {
  const snap = await db.collection("tasks").doc(id).get();
  if (!snap.exists || snap.data().active === false) return screen(ctx, "❌ টাস্কটি পাওয়া যায়নি।", Markup.inlineKeyboard([[ib("⬅️ Tasks", "tk_list", "primary")]]));
  return screen(ctx, taskAdminText({ id: snap.id, ...snap.data() }), taskAdminKb(snap.id));
}

bot.action(/^tke:(.+)$/, adminCb(async (ctx) => { await ctx.answerCbQuery(); return showTaskAdmin(ctx, ctx.match[1]); }, "tasks"));

const TK_PROMPT = {
  title: "নতুন <b>Title</b> লিখুন:",
  price: "নতুন <b>Price</b> লিখুন (৳ প্রতি account):",
  start: "নতুন <b>Start সময়</b> লিখুন (বাংলাদেশ সময়)\nযেমন: <code>2026-11-28 10:00</code>",
  end: "নতুন <b>End সময়</b> লিখুন (বাংলাদেশ সময়)\nযেমন: <code>2026-11-29 22:00</code>",
  description: "নতুন <b>Description</b> লিখুন\n(মুছতে <code>-</code> লিখুন):",
  rules: "নতুন <b>Rules</b> লিখুন (একাধিক লাইন চলবে)\n(মুছতে <code>-</code> লিখুন):",
  milestones: "<b>Milestones</b> লিখুন, যেমন: <code>500:7, 1000:8</code>\n(মুছতে <code>-</code> লিখুন):",
  fields: "<b>Fields</b> কমা দিয়ে লিখুন, যেমন: <code>UID, Password, 2FA Key</code>",
};
bot.action(
  /^tkf:([^:]+):(title|price|start|end|description|rules|milestones|fields)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const [, id, field] = ctx.match;
    const snap = await db.collection("tasks").doc(id).get();
    if (!snap.exists) return edit(ctx, "❌ টাস্কটি পাওয়া যায়নি।");
    await setSession(ctx.from.id, { action: "tk_edit", taskId: id, field });
    return ctx.reply(`${hd("✏️", "Task Edit")}\n${TK_PROMPT[field]}\n\nবাতিল: /menu`, { parse_mode: "HTML" });
  }, "tasks")
);

// বন্ধ task আবার চালু করলে নতুন ID-তে নতুন batch (পুরনো ফাইলের সাথে মিশবে না)
async function reopenNew(oldId, over = {}) {
  const snap = await db.collection("tasks").doc(oldId).get();
  const t = snap.data();
  const now = new Date();
  const doc = { ...t, ...over, active: true, createdAt: Timestamp.now(), reopenedFrom: oldId };
  delete doc.updatedAt;
  const st = toDate(doc.startTime);
  if (st && st > now) doc.startTime = Timestamp.fromDate(now);
  const ref = await db.collection("tasks").add(doc);
  await db.collection("tasks").doc(oldId).update({ active: false, replacedBy: ref.id, updatedAt: Timestamp.now() });
  return ref.id;
}

// আবার চালু / সময় বাড়ানো: এখন থেকে N ঘণ্টা
bot.action(
  /^tkx:([^:]+):(\d+)$/,
  adminCb(async (ctx) => {
    const [, id, hours] = ctx.match;
    const ref = db.collection("tasks").doc(id);
    const snap = await ref.get();
    if (!snap.exists) return ctx.answerCbQuery("❌ পাওয়া যায়নি।", { show_alert: true });
    const now = new Date();
    const newEnd = Timestamp.fromDate(new Date(now.getTime() + Number(hours) * 3600000));
    if (taskState(snap.data()) === "closed") {
      const nid = await reopenNew(id, { endTime: newEnd });
      await ctx.answerCbQuery("🟢 নতুন ID-তে চালু হয়েছে");
      return showTaskAdmin(ctx, nid);
    }
    const patch = { endTime: newEnd, active: true, updatedAt: Timestamp.now() };
    const st = toDate(snap.data().startTime);
    if (st && st > now) patch.startTime = Timestamp.fromDate(now);
    await ref.update(patch);
    await ctx.answerCbQuery("🟢 Task চালু হয়েছে");
    return showTaskAdmin(ctx, id);
  }, "tasks")
);

bot.action(
  /^tk_close:(.+)$/,
  adminCb(async (ctx) => {
    await db.collection("tasks").doc(ctx.match[1]).update({ endTime: Timestamp.now(), updatedAt: Timestamp.now() });
    await ctx.answerCbQuery("🔴 Task বন্ধ হয়েছে (Closed দেখাবে)");
    return showTaskAdmin(ctx, ctx.match[1]);
  }, "tasks")
);

bot.action(
  /^tkd:(.+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    return edit(ctx, `${hd("🗑", "Task Delete")}\nএই task ইউজারদের লিস্ট থেকে সম্পূর্ণ সরে যাবে।\n(শুধু বন্ধ রাখতে চাইলে "Close now" ব্যবহার করুন — তাহলে Closed দেখাবে)\n\nনিশ্চিত?`,
      Markup.inlineKeyboard([[ib("হ্যাঁ, মুছুন", `tkdok:${ctx.match[1]}`, "danger"), ib("বাতিল", `tke:${ctx.match[1]}`, "primary")]]));
  }, "tasks")
);
bot.action(
  /^tkdok:(.+)$/,
  adminCb(async (ctx) => {
    await db.collection("tasks").doc(ctx.match[1]).update({ active: false, updatedAt: Timestamp.now() });
    await ctx.answerCbQuery("🗑 মুছে ফেলা হয়েছে");
    const { text, kb } = await adminTaskList();
    return edit(ctx, text, kb);
  }, "tasks")
);

/* ------------------------------------------------------------------ */
/*  ADMIN: 👮 SUB ADMINS (শুধু মূল Admin)                              */
/* ------------------------------------------------------------------ */
const PERM_ORDER = Object.keys(PERMS);

async function subAdminList(ctx) {
  const snap = await db.collection("users").where("role", "==", "subadmin").get();
  const subs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const rows = subs.slice(0, 40).map((u) => [ib(`${NT}👮 ${String(u.username || "User").slice(0, 20)} · ${u.id}`, `sa_v:${u.id}`, "primary")]);
  rows.push([ib("➕ Sub Admin যোগ করুন", "sa_add", "success")]);
  return screen(ctx,
    `${hd("👮", "Sub Admins")}\nমোট: <b>${subs.length}</b> জন\n\n<blockquote>প্রতিজন Sub Admin-কে আলাদা করে ঠিক করে দিতে পারবেন সে কোন কোন ফিচার চালাতে পারবে। যা দেননি সেটা সে দেখতেও পাবে না।</blockquote>`,
    Markup.inlineKeyboard(rows));
}

async function subAdminView(ctx, id) {
  const u = await getUser(id);
  if (!u || u.role !== "subadmin") return screen(ctx, "❌ Sub Admin পাওয়া যায়নি।", Markup.inlineKeyboard([[ib("⬅️ Back", "sa_list", "primary")]]));
  const on = (k) => u.perms?.[k] === true;
  const btns = PERM_ORDER.map((k) => ib(`${on(k) ? "✅" : "❌"} ${PERMS[k]}`, `sa_t:${id}:${k}`, on(k) ? "success" : "danger"));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  rows.push([ib("✅ সব অনুমতি", `sa_all:${id}`, "success"), ib("❌ সব বন্ধ", `sa_none:${id}`, "danger")]);
  rows.push([ib("🗑 Sub Admin বাদ দিন", `sa_rm:${id}`, "danger")]);
  rows.push([ib("⬅️ Back", "sa_list", "primary")]);
  const count = PERM_ORDER.filter(on).length;
  return screen(ctx,
    `${hd("👮", esc(u.username))}\n🆔 <code>${id}</code>${u.telegramUsername ? `\n📛 @${esc(u.telegramUsername)}` : ""}\n\n🔑 অনুমতি: <b>${count}/${PERM_ORDER.length}</b>\n<i>বাটনে চাপলে ✅/❌ বদলাবে। বদলের পর সে /menu দিলে নতুন মেনু পাবে।</i>`,
    Markup.inlineKeyboard(rows));
}

hubHears(ABTN.subs, adminOnly(async (ctx) => subAdminList(ctx)));
bot.action("sa_list", adminCb(async (ctx) => { await ctx.answerCbQuery(); return subAdminList(ctx); }));
bot.action(/^sa_v:(\d+)$/, adminCb(async (ctx) => { await ctx.answerCbQuery(); return subAdminView(ctx, ctx.match[1]); }));
bot.action(
  "sa_add",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "sa_add" });
    return ctx.reply(`${hd("➕", "Sub Admin যোগ")}\nযাকে Sub Admin বানাবেন তার <b>Telegram ID</b> বা <b>@username</b> লিখুন।\n\n⚠️ সে আগে বটে /start দিয়ে থাকতে হবে।\nবাতিল: /menu`, { parse_mode: "HTML" });
  })
);
bot.action(
  /^sa_t:(\d+):([a-z]+)$/,
  adminCb(async (ctx) => {
    const [, id, k] = ctx.match;
    if (!PERMS[k]) return ctx.answerCbQuery("❌", { show_alert: true });
    const u = await getUser(id);
    if (!u || u.role !== "subadmin") return ctx.answerCbQuery("❌ Sub Admin পাওয়া যায়নি।", { show_alert: true });
    await userRef(id).update({ [`perms.${k}`]: !(u.perms?.[k] === true) });
    await ctx.answerCbQuery();
    return subAdminView(ctx, id);
  })
);
bot.action(
  /^sa_(all|none):(\d+)$/,
  adminCb(async (ctx) => {
    const [, mode, id] = ctx.match;
    const u = await getUser(id);
    if (!u || u.role !== "subadmin") return ctx.answerCbQuery("❌ Sub Admin পাওয়া যায়নি।", { show_alert: true });
    await userRef(id).update({ perms: mode === "all" ? Object.fromEntries(PERM_ORDER.map((k) => [k, true])) : {} });
    await ctx.answerCbQuery();
    return subAdminView(ctx, id);
  })
);
bot.action(
  /^sa_rm:(\d+)$/,
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    return edit(ctx, "⚠️ এই Sub Admin-কে বাদ দিলে সে আবার সাধারণ ইউজার হয়ে যাবে। নিশ্চিত?",
      Markup.inlineKeyboard([[ib("হ্যাঁ, বাদ দিন", `sa_rmok:${ctx.match[1]}`, "danger"), ib("বাতিল", `sa_v:${ctx.match[1]}`, "primary")]]));
  })
);
bot.action(
  /^sa_rmok:(\d+)$/,
  adminCb(async (ctx) => {
    const id = ctx.match[1];
    const u = await getUser(id);
    if (u && u.role === "subadmin") {
      await userRef(id).update({ role: "user", perms: FieldValue.delete() });
      await dm(id, "ℹ️ আপনার Sub Admin অ্যাক্সেস বন্ধ করা হয়েছে। মেনু আপডেট করতে /menu দিন।");
    }
    await ctx.answerCbQuery("🗑 বাদ দেওয়া হয়েছে");
    return subAdminList(ctx);
  })
);

/* ------------------------------------------------------------------ */
/*  ADMIN: WEBSITE DATA CLEANUP  (/cleanweb) — শুধু মূল Admin           */
/* ------------------------------------------------------------------ */
const isWebId = (id) => !/^\d+$/.test(String(id));

async function listAuthUids() {
  const uids = [];
  let token;
  do {
    const r = await admin.auth().listUsers(1000, token);
    uids.push(...r.users.map((u) => u.uid));
    token = r.pageToken;
  } while (token);
  return uids;
}

async function scanWebsiteData() {
  const [users, subs, wds, chats, sec, refs, adminPass, online] = await Promise.all([
    db.collection("users").select().get(),
    db.collection("submissions").select("userId").get(),
    db.collection("withdrawals").select("userId").get(),
    db.collection("chats").select().get(),
    db.collection("withdraw_security").select().get(),
    db.collection("refer_earnings").select().get(),
    db.collection("settings").doc("admin_pass").get(),
    db.collection("settings").doc("online_status").get(),
  ]);
  let authUids = [];
  try {
    authUids = await listAuthUids();
  } catch (e) {
    console.error("listUsers failed:", e.message);
  }
  const settingRefs = [adminPass, online].filter((d) => d.exists).map((d) => d.ref);
  return {
    users: users.docs.filter((d) => isWebId(d.id)).map((d) => d.ref),
    subs: subs.docs.filter((d) => isWebId(d.get("userId"))).map((d) => d.ref),
    wds: wds.docs.filter((d) => isWebId(d.get("userId"))).map((d) => d.ref),
    chats: chats.docs.map((d) => d.ref),
    sec: sec.docs.map((d) => d.ref),
    refs: refs.docs.map((d) => d.ref),
    settings: settingRefs,
    authUids,
  };
}

bot.command(
  "cleanweb",
  adminOnly(async (ctx) => {
    await ctx.reply("🔍 স্ক্যান হচ্ছে...");
    const r = await scanWebsiteData();
    const kb = Markup.inlineKeyboard([
      [ib("হ্যাঁ, মুছুন", "cw_yes", "danger"), ib("বাতিল", "cw_no", "danger")],
    ]);
    return ctx.reply(
      `🧹 <b>Website Data Cleanup</b>\n\n👥 Website users: ${r.users.length}\n📤 তাদের Submissions: ${r.subs.length}\n💸 তাদের Withdrawals: ${r.wds.length}\n💬 Chats: ${r.chats.length}\n🔐 withdraw_security: ${r.sec.length}\n🎁 refer_earnings: ${r.refs.length}\n⚙️ settings (admin_pass, online_status): ${r.settings.length}\n🔑 Firebase Auth login account: ${r.authUids.length}\n\n✅ <b>থাকবে:</b> Telegram users (numeric ID) ও তাদের সব ডাটা, tasks, notices, reports, withdraw_config, payment_methods।\n\n⚠️ <b>আগে নিশ্চিত করুন:</b> আপনার নিজের Telegram ID-র user doc-এ <code>role: "admin"</code> আছে (Firebase Console থেকে সেট করুন)। Website user-দের balance আর ফেরত আসবে না।`,
      kbx(kb)
    );
  })
);

bot.action(
  "cw_yes",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "cw_confirm" });
    return edit(ctx, "⚠️ <b>চূড়ান্ত নিশ্চিতকরণ</b>\n\nUndo হবে না। চালিয়ে যেতে ঠিক এটা টাইপ করুন:\n<code>DELETE WEBSITE</code>\n\nবাতিল: /menu");
  })
);

bot.action(
  "cw_no",
  adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    return edit(ctx, "⚪ Cleanup বাতিল হয়েছে।");
  })
);

async function doCleanWeb(ctx) {
  const r = await scanWebsiteData();
  await ctx.reply("🗑️ মুছা শুরু হচ্ছে...");
  await commitOps([...r.users, ...r.subs, ...r.wds, ...r.sec, ...r.refs, ...r.settings].map((ref) => (b) => b.delete(ref)));
  for (const c of r.chats) await db.recursiveDelete(c);
  let authDeleted = 0;
  for (let i = 0; i < r.authUids.length; i += 1000) {
    const res = await admin.auth().deleteUsers(r.authUids.slice(i, i + 1000));
    authDeleted += res.successCount;
  }
  await ctx.reply(
    `✅ <b>Cleanup সম্পন্ন!</b>\n\n👥 Users: ${r.users.length}\n📤 Submissions: ${r.subs.length}\n💸 Withdrawals: ${r.wds.length}\n💬 Chats: ${r.chats.length}\n🔐 Security: ${r.sec.length}\n🎁 Refer earnings: ${r.refs.length}\n⚙️ Settings: ${r.settings.length}\n🔑 Auth accounts: ${authDeleted}`,
    { parse_mode: "HTML", reply_markup: (await adminMenuFor(ctx.from.id)).reply_markup }
  );
}

/* ------------------------------------------------------------------ */
/*  EXPORT / IMPORT                                                    */
/* ------------------------------------------------------------------ */
const ser = (v) => {
  if (v === null || v === undefined) return v ?? null;
  if (typeof v.toDate === "function") return { __ts: v.toDate().toISOString() };
  if (Array.isArray(v)) return v.map(ser);
  if (typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = ser(x);
    return o;
  }
  return v;
};
const deser = (v) => {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.map(deser);
  if (typeof v === "object") {
    if (typeof v.__ts === "string" && Object.keys(v).length === 1) {
      const d = new Date(v.__ts);
      return isNaN(d.getTime()) ? null : Timestamp.fromDate(d);
    }
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = deser(x);
    return o;
  }
  return v;
};
const sign = (obj) => crypto.createHmac("sha256", EXPORT_SECRET).update(JSON.stringify(obj)).digest("hex");

bot.command(
  "export",
  safe(async (ctx) => {
    const u = await needUser(ctx);
    if (!u) return;
    await ctx.reply("⏳ Backup তৈরি হচ্ছে...");
    const uid = String(ctx.from.id);
    const [subs, wds, r1, r2] = await Promise.all([
      db.collection("submissions").where("userId", "==", uid).get(),
      db.collection("withdrawals").where("userId", "==", uid).get(),
      db.collection("refer_earnings").where("userId", "==", uid).get().catch(() => ({ docs: [] })),
      db.collection("refer_earnings").where("referrerId", "==", uid).get().catch(() => ({ docs: [] })),
    ]);
    const refMap = new Map();
    [...r1.docs, ...r2.docs].forEach((d) => refMap.set(d.id, { _id: d.id, ...ser(d.data()) }));
    const { id: _ignore, ...userData } = u;
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      source: "ADQ Income Zone Bot",
      user: ser(userData),
      submissions: subs.docs.map((d) => ({ _id: d.id, ...ser(d.data()) })),
      withdrawals: wds.docs.map((d) => ({ _id: d.id, ...ser(d.data()) })),
      referEarnings: [...refMap.values()],
    };
    payload.signature = sign(payload);
    const name = String(u.username || "user").replace(/[^\w-]+/g, "_").slice(0, 30);
    return ctx.replyWithDocument(
      { source: Buffer.from(JSON.stringify(payload, null, 2)), filename: `adq_backup_${name}_${Date.now()}.json` },
      {
        caption: `📤 Backup Ready\n\n👤 ${u.username}\n📋 ${payload.submissions.length} submissions\n💸 ${payload.withdrawals.length} withdrawals\n\n⚠️ এই ফাইল সংরক্ষিত রাখুন।`,
      }
    );
  })
);

bot.command(
  "import",
  safe(async (ctx) => {
    await setSession(ctx.from.id, { action: "import_wait_file" });
    return ctx.reply(`${hd("📥", "Data Import")}\nআপনার পুরনো bot থেকে export করা .json ফাইল পাঠান।`, {
      parse_mode: "HTML",
    });
  })
);

async function importBackup(ctx) {
  const doc = ctx.message.document;
  if (extOf(doc.file_name) !== "json") return ctx.reply("❌ শুধু .json backup ফাইল দিন।");
  if ((doc.file_size || 0) > MAX_FILE) return ctx.reply("❌ ফাইল ১৫MB-এর বেশি হতে পারবে না।");
  await ctx.reply("⏳ Import হচ্ছে...");

  let data;
  try {
    data = JSON.parse((await downloadTg(ctx, doc.file_id)).toString("utf8"));
  } catch {
    return ctx.reply("❌ ফাইলটি পড়া যাচ্ছে না — সঠিক JSON নয়।");
  }
  if (!data || data.version !== 1 || !data.user) {
    return ctx.reply("❌ এটি সঠিক ADQ backup ফাইল নয় (version মেলেনি)।");
  }
  const { signature, ...unsigned } = data;
  const expected = sign(unsigned);
  const sigOk =
    typeof signature === "string" &&
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!sigOk) return ctx.reply("❌ Backup যাচাই হয়নি (signature মেলেনি)। শুধু bot-এর নিজের export করা ফাইল চলবে।");

  const newId = ctx.from.id;
  const existing = await getUser(newId);
  if (existing) {
    const empty =
      !(Number(existing.balance) > 0) &&
      !(Number(existing.otpBalance) > 0) &&
      !(Number(existing.totalGood) > 0) &&
      !(Number(existing.totalBad) > 0) &&
      !(Number(existing.totalPending) > 0);
    const hasSubs = !(await db.collection("submissions").where("userId", "==", String(newId)).limit(1).get()).empty;
    if (!empty || hasSubs) {
      await clearSession(newId);
      return ctx.reply("⚠️ এই Telegram ID-তে আগে থেকেই ডাটা সহ অ্যাকাউন্ট আছে, তাই import করা গেল না।");
    }
  }

  const logRef = db.collection("import_logs").doc(signature);
  try {
    await logRef.create({ userId: String(newId), importedAt: Timestamp.now() });
  } catch (e) {
    if (e.code === 6) {
      await clearSession(newId);
      return ctx.reply("⚠️ এই backup আগেই import করা হয়েছে।");
    }
    throw e;
  }

  try {
    const b = deser(data.user) || {};
    const now = Timestamp.now();
    const uname = b.username || ctx.from.first_name || "User";
    const newUser = {
      username: uname,
      telegramId: newId,
      telegramUsername: ctx.from.username || null,
      email: null,
      role: existing?.role || "user",
      ...(existing?.perms ? { perms: existing.perms } : {}),
      lang: existing?.lang || null,
      authProvider: "telegram",
      balance: Number(b.balance) || 0,
      otpBalance: Number(b.otpBalance) || 0,
      otpCount: Number(b.otpCount) || 0,
      otpReferEarning: Number(b.otpReferEarning) || 0,
      totalGood: Number(b.totalGood) || 0,
      totalBad: Number(b.totalBad) || 0,
      totalPending: Number(b.totalPending) || 0,
      myReferCode: b.myReferCode || genReferCode(),
      referredBy: b.referredBy ?? null,
      referCount: Number(b.referCount) || 0,
      totalReferEarning: Number(b.totalReferEarning) || 0,
      wallets: b.wallets && typeof b.wallets === "object" ? b.wallets : {},
      customBadge: b.customBadge ?? null,
      customBadgeColor: b.customBadgeColor ?? null,
      createdAt: b.createdAt || now,
      telegramLinkedAt: now,
    };
    const ops = [(bt) => bt.set(userRef(newId), newUser)];
    const subs = Array.isArray(data.submissions) ? data.submissions : [];
    const wds = Array.isArray(data.withdrawals) ? data.withdrawals : [];
    for (const s of subs) {
      const { _id, ...rest } = deser(s) || {};
      ops.push((bt) =>
        bt.set(db.collection("submissions").doc(), { ...rest, userId: String(newId), username: uname })
      );
    }
    wds.forEach((w, i) => {
      const { _id, ...rest } = deser(w) || {};
      const ms = toDate(rest.requestedAt)?.getTime() || Date.now();
      ops.push((bt) =>
        bt.set(db.collection("withdrawals").doc(`${newId}_${ms}_${i}`), {
          ...rest,
          userId: String(newId),
          username: uname,
        })
      );
    });
    await commitOps(ops);
    await clearSession(newId);
    return ctx.reply(
      `${hd("✅", "Import সফল!")}\n👤 ${esc(uname)}\n💰 Balance: ${tk(newUser.balance)}\n📱 OTP Balance: ${tk(newUser.otpBalance)}\n📋 ${subs.length} submissions\n💸 ${wds.length} withdrawals\n\n🆔 নতুন UID: <code>${newId}</code>`,
      { parse_mode: "HTML", ...(await userKb(ctx.from.id)) }
    );
  } catch (e) {
    await logRef.delete().catch(() => {});
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/*  SESSION DISPATCHERS                                                */
/* ------------------------------------------------------------------ */
const denyStaff = async (ctx, id) => {
  await clearSession(id);
  return ctx.reply("❌ Unknown command.", await userKb(id));
};

bot.on(
  "text",
  safe(async (ctx, next) => {
    const text = (ctx.message.text || "").trim();
    if (text.startsWith("/")) return next();
    const s = await getSession(ctx.from.id);
    if (!s) return next();
    const id = ctx.from.id;

    switch (s.action) {
      case "wd_account": {
        const method = s.method;
        const acc = normAccount(method, text);
        if (!METHODS[method]) return ctx.reply("⚠️ আবার /withdraw দিন।");
        if (!acc) {
          return ctx.reply(method === "binance" ? "🔴 Binance ID কমপক্ষে ৪ অক্ষরের হতে হবে।" : "🔴 সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।");
        }
        const [u, cfg] = await Promise.all([getUser(id), getWdConfig()]);
        if (!u) return ctx.reply("⚠️ আগে /start দিন।");
        await userRef(id).update({ [`wallets.${method}.number`]: acc });
        await setSession(id, { action: "wd_amount", method, account: acc });
        return ctx.reply(`✅ ${METHODS[method]} নম্বর সেভ হয়েছে।\n\n` + wdAmountText(method, acc, cfg, Number(u.balance) || 0), kbx(wdAmountKb(method)));
      }

      case "wd_amount": {
        const u = await getUser(id);
        if (!u) return ctx.reply("⚠️ আগে /start দিন।");
        const cfg = await getWdConfig();
        const amount = Number(bn2en(text).replace(/,/g, ""));
        if (!Number.isFinite(amount) || amount <= 0) return ctx.reply("⚠️ শুধু সংখ্যা লিখুন। যেমন: 500");
        const lim = cfg.limits[s.method] || { min: cfg.minWithdraw, max: cfg.maxWithdraw };
        if (amount < lim.min) return ctx.reply(`🔴 ${METHODS[s.method] || ""} Minimum ${tk(lim.min)} তুলতে হবে।`);
        if (amount > lim.max) return ctx.reply(`🔴 ${METHODS[s.method] || ""} Maximum ${tk(lim.max)} তুলতে পারবেন।`);
        if (amount > (Number(u.balance) || 0)) return ctx.reply(`🔴 যথেষ্ট balance নেই। আছে ${tk(u.balance)}।`);
        if (!METHODS[s.method] || !s.account) return ctx.reply("⚠️ আবার /withdraw দিন।");
        if (cfg.methods[s.method] === false) return ctx.reply("🔴 এই method এখন বন্ধ।");
        await setSession(id, { action: "wd_confirm", amount: round2(amount), method: s.method, account: s.account });
        const kb = Markup.inlineKeyboard([[ib("Confirm", "wd_ok", "success"), ib("Cancel", "wd_no", "danger")]]);
        return ctx.reply(
          `${hd("💸", "Confirm Withdraw")}\n💰 Amount: <b>${tk(amount)}</b>\n💳 Method: <b>${s.method.toUpperCase()}</b>\n📱 Account: <code>${esc(s.account)}</code>\n\n🟢 Confirm করলে balance থেকে কাটা হবে।`,
          kbx(kb)
        );
      }

      case "wl_edit": {
        if (!(await can(id, "settings"))) return denyStaff(ctx, id);
        const mm = bn2en(text).match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
        if (!mm || !METHODS[s.method]) return ctx.reply("⚠️ দুটো সংখ্যা লিখুন। যেমন: 100 5000");
        const mn = Number(mm[1]), mx = Number(mm[2]);
        if (mn <= 0 || mx < mn) return ctx.reply("⚠️ Max, Min-এর চেয়ে বড় হতে হবে।");
        await db.collection("settings").doc("withdraw_limits").set({ [s.method]: { min: mn, max: mx } }, { merge: true });
        await clearSession(id);
        await ctx.reply(`✅ ${METHODS[s.method]}: ${tk(mn)} – ${tk(mx)} সেট হয়েছে।`);
        return limitsScreen(ctx);
      }

      case "setref_wait": {
        if (!(await can(id, "settings"))) return denyStaff(ctx, id);
        const rate = parseFloat(bn2en(text));
        if (isNaN(rate) || rate < 0 || rate > 100) {
          return ctx.reply("⚠️ সঠিক সংখ্যা লিখুন (০ থেকে ১০০ এর মধ্যে)। যেমন: 5 বা 3.5");
        }
        await db.collection("settings").doc("referral_config").set({ commissionRate: rate }, { merge: true });
        await clearSession(id);
        return ctx.reply(`🟢 Referral Commission সফলভাবে <b>${rate}%</b> সেট করা হয়েছে।`, { parse_mode: "HTML", ...kbx(await adminMenuFor(id)) });
      }

      case "bc_compose": {
        if (!(await can(id, "bc"))) return denyStaff(ctx, id);
        await setSession(id, { action: "bc_confirm", msgId: ctx.message.message_id, chatId: ctx.chat.id });
        const kb = Markup.inlineKeyboard([
          [ib("Send All", "bc_yes", "success"), ib("Cancel", "bc_no", "danger")],
        ]);
        return ctx.reply(`${hd("📢", "Preview")}\n${esc(ctx.message.text)}\n\nসব user-কে পাঠাবেন?`, kbx(kb));
      }

      case "um_search": {
        if (!(await can(id, "manage"))) return denyStaff(ctx, id);
        const q = text.replace(/^@/, "").trim();
        const ql = q.toLowerCase();
        let found = [];
        if (/^\d+$/.test(q)) {
          const u = await getUser(q);
          if (u) found.push({ id: u.id, username: u.username, telegramUsername: u.telegramUsername });
        }
        if (!found.length) {
          const snap = await db.collection("users").select("username", "telegramUsername").get();
          found = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter(
              (u) =>
                u.id.toLowerCase() === ql ||
                String(u.username || "").toLowerCase().includes(ql) ||
                String(u.telegramUsername || "").toLowerCase().includes(ql)
            )
            .slice(0, 10);
        }
        if (!found.length) return ctx.reply("❌ কোনো user পাওয়া যায়নি। আবার লিখুন (বাতিল: /menu):");
        await clearSession(id);
        if (found.length === 1) {
          const full = await getUser(found[0].id);
          return ctx.reply(userCard(full), kbx(userCardKb(full.id)));
        }
        const kb = Markup.inlineKeyboard(
          found.map((u) => [
            ib(`${NT}${String(u.username || "User").slice(0, 20)}${u.telegramUsername ? ` @${u.telegramUsername}` : ""} — ${u.id}`, `um_sel:${u.id}`),
          ])
        );
        return ctx.reply(`🔎 ${found.length}টি ফল — একজন বাছুন:`, kbx(kb));
      }

      // ➕ যোগ / ➖ কাটা / ✏️ Set — Task / Shop / OTP যেকোনো ব্যালেন্স
      case "um_amount": {
        if (!(await can(id, "manage"))) return denyStaff(ctx, id);
        const amt = Number(bn2en(text).replace(/,/g, ""));
        const isSet = s.op === "set";
        if (!Number.isFinite(amt) || amt < 0 || (!isSet && amt === 0)) return ctx.reply("⚠️ শুধু সংখ্যা লিখুন। যেমন: 100");
        const fld = BAL_LABEL[s.field] ? s.field : "balance";
        const uref = userRef(s.uid);
        let after = 0;
        try {
          await db.runTransaction(async (tx) => {
            const sn = await tx.get(uref);
            if (!sn.exists) throw new Error("NO_USER");
            const bal = Number(sn.get(fld)) || 0;
            const nb = isSet ? amt : s.op === "add" ? bal + amt : bal - amt;
            if (nb < 0) {
              const e = new Error("LOW");
              e.bal = bal;
              throw e;
            }
            after = round2(nb);
            tx.update(uref, { [fld]: after });
          });
        } catch (e) {
          if (e.message === "LOW") {
            await clearSession(id);
            return ctx.reply(`🔴 ইউজারের ${BAL_LABEL[fld]} ${tk(e.bal)} — এর বেশি কাটা যাবে না।\n(পুরো শূন্য করতে ✏️ Set দিয়ে 0 বসান)`);
          }
          if (e.message === "NO_USER") {
            await clearSession(id);
            return ctx.reply("❌ user পাওয়া যায়নি।");
          }
          throw e;
        }
        await clearSession(id);
        const verb = isSet ? "সেট" : s.op === "add" ? "যোগ" : "কাটা";
        await ctx.reply(`✅ ${BAL_LABEL[fld]} ${verb} হয়েছে: ${tk(amt)}\n💰 নতুন ব্যালেন্স: <b>${tk(after)}</b>`, { parse_mode: "HTML", ...kbx(await adminMenuFor(id)) });
        await dm(
          s.uid,
          isSet
            ? `💰 <b>Balance আপডেট</b>\n\nAdmin আপনার ${BAL_LABEL[fld]} ${tk(after)}-এ সেট করেছে।`
            : `💰 <b>Balance আপডেট</b>\n\nAdmin আপনার ${BAL_LABEL[fld]}-এ ${tk(amt)} ${s.op === "add" ? "যোগ করেছে" : "কেটে নিয়েছে"}।\nনতুন ${BAL_LABEL[fld]}: ${tk(after)}`
        );
        const full = await getUser(s.uid);
        if (full) return ctx.reply(userCard(full), kbx(userCardKb(full.id)));
        return;
      }

      case "um_cnt": {
        if (!(await can(id, "manage"))) return denyStaff(ctx, id);
        const raw = bn2en(text).replace(/\s/g, "");
        if (!/^[+-]?\d+$/.test(raw)) return ctx.reply("⚠️ সংখ্যা লিখুন। যেমন: 120 অথবা +10 / -5");
        const field = { good: "totalGood", bad: "totalBad", pending: "totalPending" }[s.kind];
        const uref = userRef(s.uid);
        let after = 0;
        try {
          await db.runTransaction(async (tx) => {
            const sn = await tx.get(uref);
            if (!sn.exists) throw new Error("NO_USER");
            const cur = Number(sn.get(field)) || 0;
            const nv = /^[+-]/.test(raw) ? cur + Number(raw) : Number(raw);
            after = Math.max(0, Math.floor(nv));
            tx.update(uref, { [field]: after });
          });
        } catch (e) {
          await clearSession(id);
          return ctx.reply(e.message === "NO_USER" ? "❌ user পাওয়া যায়নি।" : ERR_MSG);
        }
        await clearSession(id);
        await ctx.reply(`✅ ${s.kind.toUpperCase()} = <b>${after}</b>`, { parse_mode: "HTML", ...kbx(await adminMenuFor(id)) });
        const full = await getUser(s.uid);
        return ctx.reply(userCard(full), kbx(userCardKb(full.id)));
      }

      case "um_newid": {
        if (!(await can(id, "manage"))) return denyStaff(ctx, id);
        const nid = text.trim();
        if (!/^\d{5,15}$/.test(nid)) return ctx.reply("⚠️ সঠিক Telegram ID (শুধু সংখ্যা) লিখুন।");
        if (nid === s.oldId) return ctx.reply("⚠️ এটা তো আগের ID-ই। নতুন ID লিখুন।");
        const [oldU, newU] = await Promise.all([getUser(s.oldId), getUser(nid)]);
        if (!oldU) {
          await clearSession(id);
          return ctx.reply("❌ পুরনো user পাওয়া যায়নি।");
        }
        await setSession(id, { action: "um_mv_confirm", oldId: s.oldId, newId: nid });
        const kb = Markup.inlineKeyboard([[ib("হ্যাঁ, সরান", "um_mv_ok", "success"), ib("বাতিল", "um_no", "danger")]]);
        return ctx.reply(
          `🔁 <b>নিশ্চিত করুন</b>\n\n👤 ${esc(oldU.username)}\n🆔 ${s.oldId} ➜ <code>${nid}</code>\n💰 Balance: ${newU ? `${tk(oldU.balance)} + ${tk(newU.balance)} = ${tk((Number(oldU.balance) || 0) + (Number(newU.balance) || 0))}` : tk(oldU.balance)}\n📱 OTP Balance: ${tk((Number(oldU.otpBalance) || 0) + (Number(newU?.otpBalance) || 0))}\n🛍 Shop Balance: ${tk((Number(oldU.shopBalance) || 0) + (Number(newU?.shopBalance) || 0))}\n\n${newU ? "নতুন ID-তে আগে থেকেই অ্যাকাউন্ট আছে — দুটো মার্জ হবে (balance, OTP balance, Shop balance, Good/Bad, submissions, withdrawals সব যোগ হবে)। " : ""}পুরনো ID-র সব ডাটা নতুন ID-তে যাবে, আর পুরনো অ্যাকাউন্ট মুছে যাবে।`,
          kbx(kb)
        );
      }

      case "cw_confirm": {
        if (!(await isOwner(id))) return denyStaff(ctx, id);
        await clearSession(id);
        if (text !== "DELETE WEBSITE") return ctx.reply("⚪ মেলেনি, Cleanup বাতিল হয়েছে।");
        return runBg(ctx, () => doCleanWeb(ctx));
      }

      case "tk_edit": {
        if (!(await can(id, "tasks"))) return denyStaff(ctx, id);
        const ref = db.collection("tasks").doc(s.taskId);
        const snap = await ref.get();
        if (!snap.exists) {
          await clearSession(id);
          return ctx.reply("❌ টাস্কটি পাওয়া যায়নি।");
        }
        const t = snap.data();
        const patch = {};
        const clear = text === "-";
        switch (s.field) {
          case "title":
            if (!text) return ctx.reply("❌ Title দিন।");
            patch.title = text.slice(0, 100);
            break;
          case "price": {
            const v = Number(bn2en(text).replace(/,/g, ""));
            if (!Number.isFinite(v) || v <= 0) return ctx.reply("❌ Price সঠিক নয়। শুধু সংখ্যা লিখুন।");
            patch.pricePerAccount = v;
            break;
          }
          case "start":
          case "end": {
            const d = parseDhaka(bn2en(text));
            if (!d) return ctx.reply("❌ ফরম্যাট ভুল। যেমন: 2026-11-28 10:00");
            const st = s.field === "start" ? d : toDate(t.startTime);
            const en = s.field === "end" ? d : toDate(t.endTime);
            if (st && en && st >= en) return ctx.reply("❌ End time অবশ্যই Start-এর পরে হতে হবে।");
            if (s.field === "end" && taskState(t) === "closed" && d.getTime() > Date.now()) {
              const nid = await reopenNew(s.taskId, { endTime: Timestamp.fromDate(d) });
              await clearSession(id);
              await ctx.reply("✅ Task নতুন ID-তে আবার চালু হয়েছে — পুরনো ফাইলের সাথে মিশবে না।");
              const ns = await db.collection("tasks").doc(nid).get();
              return ctx.reply(taskAdminText({ id: nid, ...ns.data() }), kbx(taskAdminKb(nid)));
            }
            patch[s.field === "start" ? "startTime" : "endTime"] = Timestamp.fromDate(d);
            if (s.field === "end") patch.active = true;
            break;
          }
          case "description": patch.description = clear ? "" : text; break;
          case "rules": patch.rules = clear ? "" : text; break;
          case "milestones": patch.milestones = clear ? [] : parseMilestones(bn2en(text)); break;
          case "fields": {
            const labels = text.split(",").map((x) => x.trim()).filter(Boolean);
            if (!labels.length) return ctx.reply("❌ কমপক্ষে একটা field দিন।");
            patch.fields = buildFields(labels);
            break;
          }
          default:
            await clearSession(id);
            return;
        }
        await ref.update({ ...patch, updatedAt: Timestamp.now() });
        await clearSession(id);
        await ctx.reply("✅ আপডেট হয়েছে।");
        return ctx.reply(taskAdminText({ id: snap.id, ...t, ...patch }), kbx(taskAdminKb(snap.id)));
      }

      case "sa_add": {
        if (!(await isOwner(id))) return denyStaff(ctx, id);
        const q = text.replace(/^@/, "").trim();
        let target = null;
        if (/^\d+$/.test(q)) target = await getUser(q);
        else if (q) {
          const snap = await db.collection("users").select("username", "telegramUsername").get();
          const hit = snap.docs.find((d) => String(d.get("telegramUsername") || "").toLowerCase() === q.toLowerCase());
          if (hit) target = await getUser(hit.id);
        }
        if (!target) return ctx.reply("❌ এই ইউজার পাওয়া যায়নি। সে আগে বটে /start দিয়েছে কিনা দেখুন। আবার লিখুন (বাতিল: /menu):");
        if (target.role === "admin") {
          await clearSession(id);
          return ctx.reply("ℹ️ ইনি আগে থেকেই মূল Admin।");
        }
        await clearSession(id);
        if (target.role !== "subadmin") {
          await userRef(target.id).update({ role: "subadmin", perms: {} });
          await dm(target.id, "👮 <b>আপনাকে Sub Admin করা হয়েছে!</b>\n\nAdmin আপনাকে অনুমতি দিলে মেনু আপডেট করতে /menu দিন।");
        }
        return subAdminView(ctx, target.id);
      }

      case "submit_file":
      case "pb_wait_file":
      case "import_wait_file":
        return ctx.reply("📎 এখন ফাইল পাঠান। বাতিল করতে /menu দিন।");

      default:
        if (String(s.action).startsWith("pf_")) return PROOF.handleText(ctx, s, text);
        if (String(s.action).startsWith("np")) return NP.handleText(ctx, s, text);
        if (String(s.action).startsWith("shop_")) return SHOP.handleText(ctx, s, text);
        if (String(s.action).startsWith("tool_")) return TOOLS.handleText(ctx, s, text);
        return next();
    }
  })
);

// ব্রডকাস্টের জন্য ছবি / ভিডিও রিসিভ করা
bot.on(
  ["video", "photo"],
  safe(async (ctx, next) => {
    const s = await getSession(ctx.from.id);
    if (!s || s.action !== "bc_compose") return next();

    if (!(await can(ctx.from.id, "bc"))) return denyStaff(ctx, ctx.from.id);

    await setSession(ctx.from.id, { action: "bc_confirm", msgId: ctx.message.message_id, chatId: ctx.chat.id });
    const kb = Markup.inlineKeyboard([
      [ib("Send All", "bc_yes", "success"), ib("Cancel", "bc_no", "danger")],
    ]);
    return ctx.reply(`${hd("📢", "Preview")}\nআপনার পাঠানো মিডিয়া (ভিডিও/ছবি) রিসিভ হয়েছে।\n\nসব user-কে পাঠাবেন?`, kbx(kb));
  })
);

bot.on(
  "document",
  safe(async (ctx) => {
    const s = await getSession(ctx.from.id);
    if (!s) {
      return ctx.reply("📎 ফাইল সাবমিট করতে আগে \"📋 Task Submit\" থেকে টাস্ক সিলেক্ট করুন।");
    }
    switch (s.action) {
      case "submit_file":
        return runBg(ctx, () => submitFile(ctx, s));
      case "pb_wait_file":
        if (!(await can(ctx.from.id, "process"))) return denyStaff(ctx, ctx.from.id);
        return runBg(ctx, () => processBad(ctx, s));
      case "import_wait_file":
        return runBg(ctx, () => importBackup(ctx));
      case "shop_pfile":
      case "shop_stock":
        return runBg(ctx, () => SHOP.handleDocument(ctx, s));
      default:
        return ctx.reply("⚠️ এখন ফাইলের দরকার নেই। /menu");
    }
  })
);

// fallback
bot.on(
  "text",
  safe(async (ctx) => {
    return ctx.reply("🤔 বুঝতে পারিনি। নিচের মেনু ব্যবহার করুন অথবা /menu দিন।", await userKb(ctx.from.id));
  })
);

bot.catch((err, ctx) => {
  console.error(`Unhandled bot error (${ctx?.updateType}):`, err);
});

/* ------------------------------------------------------------------ */
/*  LAUNCH + STARTUP SETUP                                             */
/* ------------------------------------------------------------------ */
(async () => {
  try {
    await db.collection("settings").doc("withdraw_config").get();
    console.log("✅ Firebase connected (project:", sa.project_id + ")");
  } catch (e) {
    const code = e.code;
    if (code === 16 || /UNAUTHENTICATED|invalid_grant|invalid authentication/i.test(e.message || "")) {
      console.error(
        "❌ FIREBASE AUTH ERROR: Service account key কাজ করছে না (মুছে ফেলা / disable / ভুল JSON)।\n" +
        "   সমাধান: Firebase Console → Project settings → Service accounts → Generate new private key,\n" +
        "   তারপর নতুন JSON পুরোটা Render → Environment → FIREBASE_SERVICE_ACCOUNT-এ বসিয়ে Save করুন।\n" +
        "   client_email: " + sa.client_email
      );
    } else if (code === 7 || code === 5) {
      console.error("❌ Firestore database নেই বা permission নেই। Firebase Console-এ Firestore Database তৈরি আছে কিনা দেখুন।", e.message);
    } else {
      console.error("❌ Firebase check failed:", e.message);
    }
  }
})();

let launching = false;
async function startBot() {
  if (launching) return;
  launching = true;
  try {
    await bot.telegram.getMe();
  } catch (e) {
    launching = false;
    if (e.response?.error_code === 401) {
      console.error("❌ BOT_TOKEN ভুল বা revoke করা। BotFather থেকে নতুন টোকেন নিয়ে Render-এ BOT_TOKEN আপডেট করুন।");
      return;
    }
    console.error("getMe failed, retrying in 5s:", e.message);
    return void setTimeout(startBot, 5000);
  }
  bot.launch({ dropPendingUpdates: true }).catch((e) => {
    console.error("Launch failed, retrying in 5s:", e.message);
    launching = false;
    setTimeout(startBot, 5000);
  });
}
startBot();

NP.start().catch((e) => console.error("NumberPanel start failed:", e.message));
TOOLS.start().catch((e) => console.error("Tools start failed:", e.message));
PROOF.start();
setInterval(() => liveTick().catch((e) => console.error("liveTick:", e.message)), 2500);

(async () => {
  try {
    await bot.telegram.setChatMenuButton({ menu_button: { type: "commands" } });
    await bot.telegram.setMyCommands([
      { command: "start", description: "অ্যাকাউন্ট তৈরি / শুরু" },
      { command: "menu", description: "মেইন মেনু" },
      { command: "shop", description: "🛍 ADQ-SHOP" },
      { command: "transfer", description: "🔄 Balance Transfer" },
      { command: "language", description: "🌐 Language / ভাষা" },
      { command: "tasks", description: "টাস্ক লিস্ট" },
      { command: "number", description: "Number Panel (OTP আয়)" },
      { command: "balance", description: "ব্যালেন্স" },
      { command: "withdraw", description: "টাকা তোলা" },
      { command: "history", description: "হিস্টোরি" },
      { command: "leaderboard", description: "টপ ইউজার" },
      { command: "profile", description: "প্রোফাইল" },
      { command: "refer", description: "রেফার" },
      { command: "help", description: "সাহায্য" },
    ]);
    console.log("✅ ADQ Bot started");
  } catch (e) {
    console.error("Startup setup failed:", e.message);
  }
})();

const shutdown = (sig) => {
  console.log(`${sig} received, shutting down...`);
  try {
    bot.stop(sig);
  } catch {
    /* ignore */
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (e) => console.error("unhandledRejection:", e));
