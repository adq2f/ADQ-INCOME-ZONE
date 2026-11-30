/*
 ============================================================================
  proof.js — 📣 PAYMENT PROOF GROUP
   • আসল Withdraw / Deposit approve হলে group-এ "Payment Success" মেসেজ যায়
   • 🎭 Fake Withdraw: নির্দিষ্ট সময় পরপর (ডিফল্ট ৩০–৬০ মিনিট) নিজের বানানো নাম/অ্যামাউন্ট/method দিয়ে মেসেজ
   • মেসেজের ডিজাইন, বাটন, নাম, অ্যামাউন্ট রেঞ্জ, method সব Admin বদলাতে পারবে
   • ইউজারের ID মাস্ক করা থাকে (862****801) — পুরো নম্বর কখনো দেখানো হয় না
  Env (ঐচ্ছিক): PROOF_GROUP_ID  (বটের ভেতর থেকেও সেট করা যায়)
 ============================================================================
*/
import { NT } from "./i18n.js";

const TPL_W =
`💸 <b>Payment Success — check your Wallet</b>

👤 <b>User:</b> {name} ({id})
💰 <b>Amount:</b> {amountfull}
💳 <b>Withdraw:</b> {method}
━━━━━━━━━━━━━━━━━━
📋 <b>মোট উত্তোলন:</b> {totalfull}
🎁 <b>রেফার ইনকাম থেকে মোট:</b> {referfull}

🙏 <b>আমাদের সাথে কাজ করার জন্য ধন্যবাদ!</b>`;

const TPL_D =
`✅ <b>Deposit Success — Shop Balance added</b>

👤 <b>User:</b> {name} ({id})
💰 <b>Amount:</b> {amountfull}
💳 <b>Method:</b> {method}
━━━━━━━━━━━━━━━━━━
🛍 <b>মোট Deposit:</b> {totalfull}

🙏 <b>আমাদের সাথে থাকার জন্য ধন্যবাদ!</b>`;

const HELP =
  "<code>{name}</code> নাম • <code>{id}</code> মাস্ক করা ID • <code>{amount}</code> / <code>{usd}</code> / <code>{amountfull}</code> অ্যামাউন্ট\n" +
  "<code>{method}</code> method • <code>{total}</code> / <code>{totalfull}</code> মোট • <code>{refer}</code> / <code>{referfull}</code> রেফার ইনকাম\n" +
  "<code>{balance}</code> ব্যালেন্সের ধরন • <code>{time}</code> সময়\n" +
  "বোল্ড: <code>&lt;b&gt;লেখা&lt;/b&gt;</code> • ইটালিক: <code>&lt;i&gt;লেখা&lt;/i&gt;</code>";

function normalizeChatId(v) {
  const x = String(v || "").trim().replace(/^['"]|['"]$/g, "");
  if (!x) return "";
  let m = x.match(/t\.me\/c\/(\d+)/i);
  if (m) return `-100${m[1]}`;
  m = x.match(/t\.me\/([A-Za-z0-9_]{4,})/i);
  if (m && !/joinchat|\+/i.test(x)) return `@${m[1]}`;
  if (/^@[A-Za-z0-9_]{4,}$/.test(x)) return x;
  if (/^-?\d+$/.test(x)) return x;
  return "";
}

export function createProof(d) {
  const { bot, db, Markup, ib, screen, esc, round2, adminCb, can, setSession, clearSession, safe, rate, bn2en, METHODS, hd } = d;
  const ref = db.collection("settings").doc("proof_config");
  const ALL = Object.keys(METHODS);
  const mname = (m) => METHODS[m] || m;
  const kb = (rows) => Markup.inlineKeyboard(rows);
  const ans = (ctx, t, o) => ctx.answerCbQuery(t, o).catch(() => {});
  const back = [ib("⬅️ Proof Panel", "pf_home", "primary")];

  /* ---------------- config ---------------- */
  const DEF = () => ({
    groupId: "", realWithdraw: true, realDeposit: true,
    btnText: "🚀 কাজ শুরু করুন", btnUrl: "", tplW: TPL_W, tplD: TPL_D,
    fake: { enabled: false, minAmount: 50, maxAmount: 500, minGap: 30, maxGap: 60, methods: { bkash: true, nagad: true, rocket: true, binance: false }, names: [] },
  });
  let C = null, at = 0;
  async function cfg(force = false) {
    if (!force && C && Date.now() - at < 10000) return C;
    const s = await ref.get();
    const x = s.exists ? s.data() : {};
    const dv = DEF();
    const fx = x.fake || {};
    C = {
      ...dv, ...x,
      fake: { ...dv.fake, ...fx, methods: { ...dv.fake.methods, ...(fx.methods || {}) }, names: Array.isArray(fx.names) ? fx.names : [] },
    };
    at = Date.now();
    return C;
  }
  const save = async (patch) => { await ref.set(patch, { merge: true }); at = 0; };
  const groupOf = (c) => normalizeChatId(c.groupId || process.env.PROOF_GROUP_ID || "");

  /* ---------------- message building ---------------- */
  const t2 = (n) => `৳${(Number(n) || 0).toFixed(2)}`;
  const usdOf = (a) => (rate() > 0 ? `$${((Number(a) || 0) / rate()).toFixed(3)}` : "");
  const full = (a) => (usdOf(a) ? `${t2(a)} (${usdOf(a)})` : t2(a));
  const mask = (id) => {
    const s = String(id || "").replace(/\D/g, "");
    return s.length >= 8 ? `${s.slice(0, 3)}****${s.slice(-3)}` : s ? `${s.slice(0, 2)}****` : "****";
  };
  const fill = (tpl, v) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (v[k] !== undefined ? v[k] : `{${k}}`));
  function vars({ name, id, amount, method, total, refer = 0, balance = "" }) {
    return {
      name, id, amount: t2(amount), usd: usdOf(amount), amountfull: full(amount), method,
      total: t2(total), totalfull: full(total), refer: t2(refer), referfull: full(refer), balance,
      time: new Date().toLocaleString("en-GB", { timeZone: "Asia/Dhaka" }),
    };
  }

  async function sendGroup(c, html) {
    const gid = groupOf(c);
    if (!gid) return { ok: false, err: "Group সেট করা নেই" };
    const link = c.btnUrl || (bot.botInfo?.username ? `https://t.me/${bot.botInfo.username}` : "");
    const markup = link && c.btnText ? { inline_keyboard: [[{ text: c.btnText, url: link, style: "success" }]] } : undefined;
    const go = (text, extra) => bot.telegram.sendMessage(gid, text, { reply_markup: markup, link_preview_options: { is_disabled: true }, ...extra });
    try {
      await go(html, { parse_mode: "HTML" });
      return { ok: true };
    } catch (e) {
      const why = e.response?.description || e.message || "error";
      if (/parse entities/i.test(why)) {
        try { await go(html.replace(/<[^>]+>/g, ""), {}); return { ok: true }; } catch (e2) { return { ok: false, err: e2.response?.description || e2.message }; }
      }
      return { ok: false, err: why };
    }
  }

  /* ---------------- REAL events ---------------- */
  async function postWithdraw(w) {
    const c = await cfg();
    if (!c.realWithdraw || !groupOf(c)) return;
    const uid = String(w.userId);
    const snap = await db.collection("withdrawals").where("userId", "==", uid).where("status", "==", "approved").select("amount").get();
    const total = snap.docs.reduce((s, x) => s + (Number(x.get("amount")) || 0), 0) || Number(w.amount) || 0;
    const us = await db.collection("users").doc(uid).get();
    const u = us.exists ? us.data() : {};
    const refer = (Number(u.totalReferEarning) || 0) + (Number(u.otpReferEarning) || 0);
    const html = fill(c.tplW, vars({
      name: esc(u.username || w.username || "User"), id: mask(uid), amount: Number(w.amount) || 0,
      method: w.methodName || mname(w.method), total: Math.max(total, Number(w.amount) || 0), refer,
      balance: w.balanceType === "otp" ? "OTP Balance" : "Task Balance",
    }));
    const r = await sendGroup(c, html);
    if (!r.ok) console.error("proof withdraw:", r.err);
  }
  async function postDeposit(x, credit) {
    const c = await cfg();
    if (!c.realDeposit || !groupOf(c)) return;
    const uid = String(x.userId);
    const snap = await db.collection("shop_deposits").where("userId", "==", uid).where("status", "==", "approved").select("creditTk").get();
    const total = snap.docs.reduce((s, y) => s + (Number(y.get("creditTk")) || 0), 0) || Number(credit) || 0;
    const amount = Number(credit) || 0;
    const html = fill(c.tplD, vars({
      name: esc(x.username || "User"), id: mask(uid), amount,
      method: mname(x.method), total: Math.max(total, amount), balance: "Shop Balance",
    }));
    const r = await sendGroup(c, html);
    if (!r.ok) console.error("proof deposit:", r.err);
  }

  /* ---------------- FAKE generator + scheduler ---------------- */
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function makeFake(c) {
    const f = c.fake;
    const methods = ALL.filter((m) => f.methods[m] === true);
    if (!methods.length) return { err: "কোনো Fake method চালু নেই" };
    if (!f.names.length) return { err: "কোনো নাম যোগ করা নেই" };
    const lo = Math.max(1, Number(f.minAmount) || 1);
    const hi = Math.max(lo, Number(f.maxAmount) || lo);
    let a = lo + Math.random() * (hi - lo);
    a = Math.random() < 0.6 ? Math.round(a) : Math.round(a * 2) / 2; // কখনো ১০০, কখনো ৩৩৮.৫
    a = Math.min(hi, Math.max(lo, a));
    const total = Math.random() < 0.3 ? a : round2(a * (1 + Math.random() * 6));
    const refer = Math.random() < 0.7 ? 0 : round2(total * (0.03 + Math.random() * 0.1));
    const html = fill(c.tplW, vars({
      name: esc(pick(f.names)), id: `${rnd(5, 9)}${rnd(0, 9)}${rnd(0, 9)}****${rnd(100, 999)}`,
      amount: a, method: mname(pick(methods)), total, refer, balance: "Task Balance",
    }));
    return { html };
  }

  let nextAt = 0;
  const schedule = (c) => {
    const lo = Math.max(1, Number(c.fake.minGap) || 30);
    const hi = Math.max(lo, Number(c.fake.maxGap) || lo);
    nextAt = Date.now() + (lo + Math.random() * (hi - lo)) * 60000;
  };
  async function postFake(c) {
    const g = makeFake(c);
    if (g.err) return { ok: false, err: g.err };
    return sendGroup(c, g.html);
  }
  async function tick() {
    const c = await cfg();
    if (!c.fake.enabled || !groupOf(c)) { nextAt = 0; return; }
    if (!nextAt) { schedule(c); return; }
    if (Date.now() < nextAt) return;
    schedule(c);
    const r = await postFake(c);
    if (!r.ok) console.error("proof fake:", r.err);
  }

  /* ---------------- ADMIN UI ---------------- */
  const onoff = (v) => (v ? "ON ✅" : "OFF ❌");
  async function home(ctx) {
    const c = await cfg(true);
    const gid = groupOf(c);
    const f = c.fake;
    const ms = ALL.filter((m) => f.methods[m] === true).map(mname).join(", ") || "—";
    const left = f.enabled && nextAt ? Math.max(0, Math.round((nextAt - Date.now()) / 60000)) : null;
    const text =
      `${hd("📣", "Payment Proof")}\n` +
      `👥 Group: ${gid ? `<code>${esc(gid)}</code> ✅` : "❌ সেট করা নেই"}\n` +
      `🔔 আসল Withdraw: <b>${onoff(c.realWithdraw)}</b>  •  আসল Deposit: <b>${onoff(c.realDeposit)}</b>\n\n` +
      `🎭 <b>Fake Withdraw: ${onoff(f.enabled)}</b>\n` +
      `⏱ প্রতি <b>${f.minGap}–${f.maxGap}</b> মিনিট পরপর${left !== null ? ` (পরেরটা ~${left} মিনিটে)` : ""}\n` +
      `💰 অ্যামাউন্ট: <b>৳${f.minAmount} – ৳${f.maxAmount}</b>\n` +
      `💳 Method: <b>${esc(ms)}</b>\n` +
      `👤 নাম: <b>${f.names.length}</b>টি\n\n` +
      `<i>ইউজারের ID মাস্ক করা থাকে (862****801)। Fake মেসেজ আসল Withdraw-এর মতোই দেখায় — ব্যবহারের দায়িত্ব আপনার।</i>`;
    return screen(ctx, text, kb([
      [ib("👥 Group সেট", "pf_grp", "primary"), ib("🧪 Test মেসেজ", "pf_test", "success")],
      [ib(`🔔 আসল Withdraw: ${onoff(c.realWithdraw)}`, "pf_t:realWithdraw", c.realWithdraw ? "success" : "danger")],
      [ib(`🔔 আসল Deposit: ${onoff(c.realDeposit)}`, "pf_t:realDeposit", c.realDeposit ? "success" : "danger")],
      [ib(`🎭 Fake Withdraw: ${onoff(f.enabled)}`, "pf_ft", f.enabled ? "success" : "danger")],
      [ib("💰 অ্যামাউন্ট রেঞ্জ", "pf_amt", "primary"), ib("⏱ সময়ের ব্যবধান", "pf_gap", "primary")],
      [ib("💳 Fake Method", "pf_fm", "primary"), ib(`👤 নাম (${f.names.length})`, "pf_names:0", "primary")],
      [ib("✏️ Withdraw মেসেজ", "pf_tw", "primary"), ib("✏️ Deposit মেসেজ", "pf_td", "primary")],
      [ib("🔘 বাটন লেখা/লিংক", "pf_btn", "primary")],
      [ib("👁 Fake Preview", "pf_prev", "success"), ib("🚀 এখনই একটা Fake পোস্ট", "pf_now", "danger")],
      [ib("⬅️ Admin Panel", "ap_hub", "primary")],
    ]));
  }
  const A = (re, fn) => bot.action(re, adminCb(async (ctx) => { await ans(ctx); return fn(ctx); }, "proof"));
  A("pf_home", home);

  A("pf_grp", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_group" });
    return ctx.reply("👥 Proof group-এর ID / @username / t.me লিংক পাঠান।\nযেমন: <code>-1001234567890</code>\n\n⚠️ আগে বটকে ওই group-এ Admin করুন।\nবাতিল: /menu", { parse_mode: "HTML" });
  });
  A("pf_test", async (ctx) => {
    const c = await cfg(true);
    const r = await sendGroup(c, "🧪 <b>Test</b> — Payment Proof group সংযোগ ঠিক আছে ✅");
    return ans(ctx, r.ok ? "✅ Group-এ Test মেসেজ গেছে" : `❌ ${String(r.err).slice(0, 150)}`, { show_alert: !r.ok });
  });
  A(/^pf_t:(realWithdraw|realDeposit)$/, async (ctx) => {
    const c = await cfg(true);
    await save({ [ctx.match[1]]: !c[ctx.match[1]] });
    return home(ctx);
  });
  A("pf_ft", async (ctx) => {
    const c = await cfg(true);
    if (!c.fake.enabled) {
      const miss = [];
      if (!groupOf(c)) miss.push("Group সেট করুন");
      if (!c.fake.names.length) miss.push("কমপক্ষে ১টা নাম যোগ করুন");
      if (!ALL.some((m) => c.fake.methods[m] === true)) miss.push("কমপক্ষে ১টা Fake method চালু করুন");
      if (miss.length) return ans(ctx, `⚠️ আগে: ${miss.join(" • ")}`, { show_alert: true });
    }
    await save({ fake: { enabled: !c.fake.enabled } });
    nextAt = 0;
    return home(ctx);
  });
  A("pf_amt", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_amt" });
    return ctx.reply("💰 Fake Withdraw-এর <b>সর্বনিম্ন ও সর্বোচ্চ</b> অ্যামাউন্ট লিখুন (৳)।\nযেমন: <code>50 500</code>\n\nবাতিল: /menu", { parse_mode: "HTML" });
  });
  A("pf_gap", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_gap" });
    return ctx.reply("⏱ দুটো মেসেজের মাঝের <b>সর্বনিম্ন ও সর্বোচ্চ</b> সময় লিখুন (মিনিটে)।\nযেমন: <code>30 60</code>\n\nবাতিল: /menu", { parse_mode: "HTML" });
  });

  A("pf_fm", async (ctx) => {
    const c = await cfg(true);
    const rows = ALL.map((m) => [ib(`${c.fake.methods[m] === true ? "✅" : "❌"} ${mname(m)}`, `pf_fmt:${m}`, c.fake.methods[m] === true ? "success" : "danger")]);
    rows.push(back);
    return screen(ctx, `${hd("💳", "Fake Method")}\nFake মেসেজে কোন কোন method দেখাবে সেটা বাছুন। Binance চালু থাকলেই আসবে।`, kb(rows));
  });
  A(/^pf_fmt:(\w+)$/, async (ctx) => {
    const m = ctx.match[1];
    if (!ALL.includes(m)) return;
    const c = await cfg(true);
    await save({ fake: { methods: { [m]: !(c.fake.methods[m] === true) } } });
    const r = ctx;
    return bot.handleUpdate ? screenFm(r) : screenFm(r);
  });
  const screenFm = async (ctx) => {
    const c = await cfg(true);
    const rows = ALL.map((m) => [ib(`${c.fake.methods[m] === true ? "✅" : "❌"} ${mname(m)}`, `pf_fmt:${m}`, c.fake.methods[m] === true ? "success" : "danger")]);
    rows.push(back);
    return screen(ctx, `${hd("💳", "Fake Method")}\nFake মেসেজে কোন কোন method দেখাবে সেটা বাছুন। Binance চালু থাকলেই আসবে।`, kb(rows));
  };

  /* ---- names ---- */
  const PER = 10;
  async function namesView(ctx, page = 0) {
    const c = await cfg(true);
    const names = c.fake.names;
    const pages = Math.max(1, Math.ceil(names.length / PER));
    page = Math.min(Math.max(0, page), pages - 1);
    const slice = names.slice(page * PER, page * PER + PER);
    const rows = slice.map((n, i) => [ib(`${NT}❌ ${String(n).slice(0, 30)}`, `pf_nd:${page * PER + i}`, "danger")]);
    if (pages > 1) rows.push([
      page > 0 ? ib("⬅️", `pf_names:${page - 1}`, "primary") : ib("▫️", "pf_noop", "primary"),
      ib(`${page + 1} / ${pages}`, "pf_noop", "primary"),
      page < pages - 1 ? ib("➡️", `pf_names:${page + 1}`, "primary") : ib("▫️", "pf_noop", "primary"),
    ]);
    rows.push([ib("➕ নাম যোগ", "pf_na", "success"), ib("🗑 সব মুছুন", "pf_nclr", "danger")]);
    rows.push(back);
    return screen(ctx, `${hd("👤", "Fake নাম")}\nমোট: <b>${names.length}</b>টি\n<i>নামে চাপলে সেই নাম মুছে যাবে। বদলাতে চাইলে মুছে নতুন যোগ করুন।</i>`, kb(rows));
  }
  A(/^pf_names:(\d+)$/, (ctx) => namesView(ctx, Number(ctx.match[1])));
  bot.action("pf_noop", safe(async (ctx) => { await ans(ctx); }));
  A(/^pf_nd:(\d+)$/, async (ctx) => {
    const c = await cfg(true);
    const i = Number(ctx.match[1]);
    const names = c.fake.names.filter((_, k) => k !== i);
    await save({ fake: { names } });
    return namesView(ctx, Math.floor(i / PER));
  });
  A("pf_na", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_addnames" });
    return ctx.reply("➕ যত খুশি নাম পাঠান — প্রতি লাইনে একটা (অথবা কমা দিয়ে)।\nইমোজি/স্টাইলিশ নামও চলবে।\n\nবাতিল: /menu");
  });
  A("pf_nclr", (ctx) => screen(ctx, "⚠️ সব Fake নাম মুছে যাবে। নিশ্চিত?", kb([[ib("হ্যাঁ, মুছুন", "pf_nclr_ok", "danger"), ib("বাতিল", "pf_names:0", "primary")]])));
  A("pf_nclr_ok", async (ctx) => { await save({ fake: { names: [] } }); return namesView(ctx, 0); });

  /* ---- templates / button ---- */
  A("pf_tw", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_tplw" });
    return ctx.reply(`✏️ <b>Withdraw মেসেজের</b> নতুন ডিজাইন পাঠান (আসল ও Fake — দুটোতেই এটা ব্যবহার হবে)।\n\n${HELP}\n\nডিফল্টে ফিরতে <code>reset</code> লিখুন। বাতিল: /menu`, { parse_mode: "HTML" });
  });
  A("pf_td", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_tpld" });
    return ctx.reply(`✏️ <b>Deposit মেসেজের</b> নতুন ডিজাইন পাঠান।\n\n${HELP}\n\nডিফল্টে ফিরতে <code>reset</code> লিখুন। বাতিল: /menu`, { parse_mode: "HTML" });
  });
  A("pf_btn", async (ctx) => {
    const c = await cfg(true);
    await setSession(ctx.from.id, { action: "pf_btn" });
    return ctx.reply(`🔘 মেসেজের নিচের বাটন।\nএখন: <b>${esc(c.btnText || "নেই")}</b>\n\nফরম্যাট: <code>বাটনের লেখা | লিংক</code>\nলিংক না দিলে বটের লিংক যাবে। বাটন বন্ধ করতে <code>-</code> লিখুন।\nবাতিল: /menu`, { parse_mode: "HTML" });
  });

  A("pf_prev", async (ctx) => {
    const c = await cfg(true);
    const g = makeFake(c);
    if (g.err) return ans(ctx, `⚠️ ${g.err}`, { show_alert: true });
    try { await ctx.reply(g.html, { parse_mode: "HTML" }); } catch (e) { await ctx.reply(`❌ ${e.description || e.message}`); }
  });
  A("pf_now", async (ctx) => {
    const c = await cfg(true);
    const r = await postFake(c);
    return ans(ctx, r.ok ? "🚀 পোস্ট হয়েছে" : `❌ ${String(r.err).slice(0, 150)}`, { show_alert: !r.ok });
  });

  /* ---------------- text input ---------------- */
  const two = (text) => {
    const m = bn2en(text).match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
    return m ? [Number(m[1]), Number(m[2])] : null;
  };
  async function handleText(ctx, s, text) {
    const id = ctx.from.id;
    if (!(await can(id, "proof"))) { await clearSession(id); return ctx.reply("❌ Unknown command."); }
    switch (s.action) {
      case "pf_group": {
        const gid = normalizeChatId(text);
        if (!gid) return ctx.reply("❌ বুঝতে পারিনি। <code>-100…</code> ID অথবা @username দিন।", { parse_mode: "HTML" });
        let title = "";
        try { title = (await bot.telegram.getChat(gid)).title || ""; }
        catch (e) { return ctx.reply(`❌ Group-এ পৌঁছানো যাচ্ছে না: ${e.description || e.message}\nবটকে group-এ Admin করে আবার পাঠান।`); }
        await save({ groupId: gid });
        await clearSession(id);
        await ctx.reply(`✅ Group সেট হয়েছে: ${title || gid}`);
        return home(ctx);
      }
      case "pf_amt": {
        const p = two(text);
        if (!p || p[0] < 1 || p[1] < p[0]) return ctx.reply("⚠️ দুটো সংখ্যা লিখুন, প্রথমটা ছোট। যেমন: 50 500");
        await save({ fake: { minAmount: p[0], maxAmount: p[1] } });
        await clearSession(id);
        return home(ctx);
      }
      case "pf_gap": {
        const p = two(text);
        if (!p || p[0] < 1 || p[1] < p[0]) return ctx.reply("⚠️ দুটো সংখ্যা (মিনিট) লিখুন, প্রথমটা ছোট। যেমন: 30 60");
        await save({ fake: { minGap: Math.round(p[0]), maxGap: Math.round(p[1]) } });
        nextAt = 0;
        await clearSession(id);
        return home(ctx);
      }
      case "pf_addnames": {
        const c = await cfg(true);
        const add = text.split(/\r?\n|,/).map((x) => x.trim().slice(0, 40)).filter(Boolean);
        if (!add.length) return ctx.reply("⚠️ অন্তত একটা নাম লিখুন।");
        const names = [...new Set([...c.fake.names, ...add])].slice(0, 300);
        await save({ fake: { names } });
        await clearSession(id);
        await ctx.reply(`✅ ${add.length}টি নাম যোগ হয়েছে (মোট ${names.length})।`);
        return namesView(ctx, 0);
      }
      case "pf_tplw":
      case "pf_tpld": {
        const isW = s.action === "pf_tplw";
        const tpl = text.trim().toLowerCase() === "reset" ? (isW ? TPL_W : TPL_D) : text;
        const sample = vars({ name: "Alif", id: "862****801", amount: 338.5, method: "bKash", total: 740.25, refer: 12.5, balance: "Task Balance" });
        try { await ctx.reply(fill(tpl, sample), { parse_mode: "HTML" }); }
        catch (e) { return ctx.reply(`❌ HTML ঠিক নেই (${e.description || e.message}) — ট্যাগ ঠিকমতো বন্ধ করে আবার পাঠান।`); }
        await save(isW ? { tplW: tpl } : { tplD: tpl });
        await clearSession(id);
        await ctx.reply("✅ সেভ হয়েছে (ওপরেরটা নমুনা)।");
        return home(ctx);
      }
      case "pf_btn": {
        if (text.trim() === "-") await save({ btnText: "", btnUrl: "" });
        else {
          const [t, u] = text.split("|").map((x) => x.trim());
          if (!t) return ctx.reply("⚠️ বাটনের লেখা দিন।");
          if (u && !/^https?:\/\//i.test(u)) return ctx.reply("⚠️ লিংক http:// বা https:// দিয়ে শুরু হতে হবে।");
          await save({ btnText: t.slice(0, 40), btnUrl: u || "" });
        }
        await clearSession(id);
        return home(ctx);
      }
      default:
        return ctx.reply("⚠️ /menu দিন।");
    }
  }

  function start() {
    setInterval(() => tick().catch((e) => console.error("proof tick:", e.message)), 30000);
    console.log("✅ Payment Proof module ready");
  }

  return { postWithdraw, postDeposit, handleText, start, makeFake, cfg };
}
