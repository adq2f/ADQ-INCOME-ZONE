/*
 ============================================================================
  i18n.js — ভাষা সিস্টেম (বট-এর কোনো মেসেজ আলাদা করে অনুবাদ করতে হয় না)
  কীভাবে কাজ করে:
   • বট থেকে যাওয়া প্রতিটা মেসেজ/বাটন Telegram-এ যাওয়ার আগে ধরা হয়
   • ইউজার যে ভাষা বেছেছে সেই ভাষায় অনুবাদ হয় (মেনু বাটন + inline বাটন + মেসেজ)
   • অনুবাদ Firestore-এ cache থাকে (i18n_cache) — একই লাইন দ্বিতীয়বার আর অনুবাদ লাগে না
   • OTP মেসেজ (NEW OTP RECEIVED) আর নাম্বার/OTP/কোড অনুবাদ হয় না — আগের মতোই থাকে
   • ইউজার reply-keyboard-এর অনুবাদ করা বাটন চাপলেও বট আসল বাটন হিসেবে চেনে
  Environment (ঐচ্ছিক): GOOGLE_TRANSLATE_KEY = Google Cloud Translation API key
   (না দিলে ফ্রি public endpoint ব্যবহার হয় — কাজ করে, তবে সীমা/বন্ধ হওয়ার ঝুঁকি আছে)
 ============================================================================
*/
import axios from "axios";
import crypto from "crypto";
import { AsyncLocalStorage } from "async_hooks";
import { Telegram } from "telegraf";

export const NT = "\u2060"; // no-translate marker (Telegram-এ যাওয়ার আগে মুছে যায়)

// [code, flag, নিজের ভাষায় নাম, MT code]
export const LANGS = [
  ["bn", "🇧🇩", "বাংলা", "bn"],
  ["en", "🇬🇧", "English", "en"],
  ["hi", "🇮🇳", "हिन्दी", "hi"],
  ["ur", "🇵🇰", "اردو", "ur"],
  ["ar", "🇸🇦", "العربية", "ar"],
  ["id", "🇮🇩", "Indonesia", "id"],
  ["ms", "🇲🇾", "Melayu", "ms"],
  ["tr", "🇹🇷", "Türkçe", "tr"],
  ["ru", "🇷🇺", "Русский", "ru"],
  ["es", "🇪🇸", "Español", "es"],
  ["fr", "🇫🇷", "Français", "fr"],
  ["pt", "🇧🇷", "Português", "pt"],
  ["ne", "🇳🇵", "नेपाली", "ne"],
  ["vi", "🇻🇳", "Tiếng Việt", "vi"],
  ["zh", "🇨🇳", "中文", "zh-CN"],
  ["fa", "🇮🇷", "فارسی", "fa"],
];
export const LANG_CODES = new Set(LANGS.map((l) => l[0]));
const MT_CODE = Object.fromEntries(LANGS.map((l) => [l[0], l[3]]));

const GT_KEY = (process.env.GOOGLE_TRANSLATE_KEY || "").trim();
const BN = /[\u0980-\u09FF]/;
const LOWER_WORD = /\p{Ll}{3,}/u;
const NUM = /[0-9\u09E6-\u09EF]+(?:[.,][0-9\u09E6-\u09EF]+)?/g;
const dec = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const enc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

let installed = false;

export function createI18n({ db, labels }) {
  const col = db.collection("i18n_cache");
  const als = new AsyncLocalStorage();
  const mem = new Map();
  const inflight = new Map();
  const langCache = new Map();
  const revMaps = new Map();
  let blockedUntil = 0;

  /* ---------------- machine translation ---------------- */
  async function mt(text, sl, tl) {
    if (Date.now() < blockedUntil) return null;
    try {
      if (GT_KEY) {
        const r = await axios.post(
          "https://translation.googleapis.com/language/translate/v2",
          { q: text, source: sl, target: tl, format: "text" },
          { params: { key: GT_KEY }, timeout: 10000 }
        );
        return r.data?.data?.translations?.[0]?.translatedText || null;
      }
      const r = await axios.get("https://translate.googleapis.com/translate_a/single", {
        params: { client: "gtx", sl, tl, dt: "t", q: text },
        timeout: 10000,
      });
      const parts = r.data?.[0];
      if (!Array.isArray(parts)) return null;
      return parts.map((p) => p?.[0] || "").join("");
    } catch (e) {
      if (e.response?.status === 429 || e.response?.status === 403) blockedUntil = Date.now() + 60000;
      console.error("i18n mt:", e.response?.status || "", e.message);
      return null;
    }
  }

  function cached(key, sl, tl, text) {
    if (mem.has(key)) return Promise.resolve(mem.get(key));
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      const id = crypto.createHash("md5").update(key).digest("hex");
      try {
        const s = await col.doc(id).get();
        if (s.exists && s.data().t) { mem.set(key, s.data().t); return s.data().t; }
      } catch { /* ignore */ }
      const out = await mt(text, sl, tl);
      if (out && out.trim()) {
        mem.set(key, out);
        if (mem.size > 30000) mem.delete(mem.keys().next().value);
        col.doc(id).set({ k: key.slice(0, 500), t: out, at: Date.now() }).catch(() => {});
        return out;
      }
      return null;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  /* ---------------- একটা লাইন/টুকরো অনুবাদ ---------------- */
  async function trPiece(raw, lang, allowLatin, isButton) {
    const m = raw.match(/^([^\p{L}\p{N}]*)([\s\S]*?)([^\p{L}\p{N}]*)$/u);
    if (!m) return raw;
    const [, pre, core, post] = m;
    if (!core || !/\p{L}/u.test(core)) return raw;
    const bn = BN.test(core);
    if (!bn) {
      if (!allowLatin || !LOWER_WORD.test(core)) return raw;
      if (!isButton && !/\s/.test(core.trim())) return raw; // মেসেজে একক ইংরেজি শব্দ (নাম/ব্র্যান্ড) অনুবাদ হয় না
    }
    const sl = bn ? "bn" : "en";
    const target = MT_CODE[lang];
    if (!target || sl === lang) return raw;

    const nums = [];
    const templ = core.replace(NUM, (x) => { nums.push(x); return `{${nums.length - 1}}`; });
    let out = await cached(`${sl}|${target}|${templ}`, sl, target, templ);
    if (out) {
      out = out.replace(/\{\s*(\d+)\s*\}/g, "{$1}");
      if (!nums.every((_, i) => out.includes(`{${i}}`))) out = null;
    }
    if (out) out = out.replace(/\{(\d+)\}/g, (_, i) => nums[Number(i)] ?? "");
    else if (nums.length) out = await cached(`${sl}|${target}|${core}`, sl, target, core);
    if (!out) return raw;
    return pre + out.trim() + post;
  }

  async function trLines(s, lang, allowLatin, isButton) {
    const lines = s.split("\n");
    return (await Promise.all(lines.map((l) => trPiece(l, lang, allowLatin, isButton)))).join("\n");
  }

  const FULL = new Set(["code", "pre", "tg-emoji"]);
  const LATIN_SKIP = new Set(["b", "a", "code", "pre"]);
  async function trHtml(html, lang, allowLatin) {
    const toks = html.split(/(<[^>]*>)/);
    let full = 0, latin = 0;
    const jobs = [];
    toks.forEach((tok, i) => {
      if (!tok) return;
      if (tok.startsWith("<")) {
        const m = tok.match(/^<\s*(\/?)\s*([a-zA-Z-]+)/);
        if (!m) return;
        const name = m[2].toLowerCase();
        const d = m[1] ? -1 : /\/>$/.test(tok) ? 0 : 1;
        if (FULL.has(name)) full = Math.max(0, full + d);
        if (LATIN_SKIP.has(name)) latin = Math.max(0, latin + d);
        return;
      }
      if (full > 0) return;
      jobs.push(trLines(dec(tok), lang, allowLatin && latin === 0, false).then((r) => { toks[i] = enc(r); }));
    });
    await Promise.all(jobs);
    return toks.join("");
  }

  /* ---------------- ভাষা ---------------- */
  async function langOf(id) {
    const k = String(id);
    const c = langCache.get(k);
    if (c && Date.now() - c.at < 600000) return c.lang;
    let lang = null;
    try {
      const s = await db.collection("users").doc(k).get();
      lang = s.exists ? s.data().lang || null : null;
    } catch { /* ignore */ }
    if (lang && !LANG_CODES.has(lang)) lang = null;
    langCache.set(k, { lang, at: Date.now() });
    return lang;
  }
  const setLang = (id, lang) => { langCache.set(String(id), { lang: lang || null, at: Date.now() }); };

  /* ---------------- বাটন ---------------- */
  async function fixMarkup(m, lang) {
    if (!m || typeof m !== "object") return m;
    const fixBtn = async (b) => {
      const isStr = typeof b === "string";
      const text = isStr ? b : b?.text;
      if (typeof text !== "string") return b;
      let t = text;
      if (text.includes(NT)) t = text.split(NT).join("");
      else if (lang && !b?.copy_text && !b?.url) t = await trPiece(text, lang, true, true);
      return isStr ? t : { ...b, text: t };
    };
    const out = { ...m };
    for (const k of ["inline_keyboard", "keyboard"]) {
      if (Array.isArray(m[k])) out[k] = await Promise.all(m[k].map((row) => Promise.all((row || []).map(fixBtn))));
    }
    return out;
  }

  /* ---------------- Telegram API ধরা ---------------- */
  const TEXT_KEYS = {
    sendMessage: "text", editMessageText: "text", answerCallbackQuery: "text",
    editMessageCaption: "caption", sendPhoto: "caption", sendVideo: "caption", sendDocument: "caption", sendAnimation: "caption",
  };
  async function localize(method, payload) {
    if (!payload || typeof payload !== "object") return payload;
    const key = TEXT_KEYS[method];
    const rm = payload.reply_markup;
    const hasMarkup = rm && typeof rm === "object" && (Array.isArray(rm.inline_keyboard) || Array.isArray(rm.keyboard));
    if (!key && !hasMarkup) return payload;

    let uid = payload.chat_id;
    if (method === "answerCallbackQuery") uid = als.getStore()?.uid;
    const id = Number(uid);
    const lang = Number.isFinite(id) && id > 0 ? await langOf(id) : null;

    const out = { ...payload };
    const t = key ? out[key] : null;
    if (typeof t === "string" && t) {
      if (t.includes(NT)) out[key] = t.split(NT).join("");
      else if (lang) {
        const otp = /NEW OTP RECEIVED|OTP CODE/.test(t); // OTP মেসেজের ইংরেজি অংশ অপরিবর্তিত
        out[key] = payload.parse_mode === "HTML" ? await trHtml(t, lang, !otp) : await trLines(t, lang, !otp, false);
      }
    }
    if (hasMarkup) out.reply_markup = await fixMarkup(rm, lang);
    return out;
  }

  if (!installed) {
    installed = true;
    const orig = Telegram.prototype.callApi;
    Telegram.prototype.callApi = async function (method, payload, ...rest) {
      let p = payload;
      try { p = await localize(method, payload); } catch (e) { console.error("i18n localize:", e.message); }
      return orig.call(this, method, p, ...rest);
    };
  }

  /* ---------------- ইনকামিং: অনুবাদ করা মেনু বাটন → আসল বাটন ---------------- */
  async function getRev(lang) {
    if (revMaps.has(lang)) return revMaps.get(lang);
    const map = new Map();
    await Promise.all([...labels].map(async (l) => {
      const t = await trPiece(l, lang, true, true);
      if (t && t !== l) map.set(t.trim(), l);
    }));
    revMaps.set(lang, map);
    return map;
  }

  async function middleware(ctx, next) {
    const uid = ctx.from?.id;
    if (!uid) return next();
    return als.run({ uid }, async () => {
      const t = ctx.message?.text;
      if (t && ctx.chat?.type === "private" && !t.startsWith("/") && !labels.has(t)) {
        const lang = await langOf(uid);
        if (lang) {
          const o = (await getRev(lang)).get(t.trim());
          if (o) ctx.update.message.text = o;
        }
      }
      return next();
    });
  }

  return { middleware, setLang, langOf };
}
