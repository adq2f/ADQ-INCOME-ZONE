/*
 ============================================================================
  proof.js — 📣 PAYMENT PROOF GROUP  (শুধু আসল Withdraw / Deposit)
   • Admin Withdraw/Deposit approve করলে group-এ "Payment Success" মেসেজ যায়
   • মেসেজের ডিজাইন, বাটন, চালু/বন্ধ সব Admin বদলাতে পারবে
   • ইউজারের ID মাস্ক করা থাকে (862****801) — পুরো নম্বর কখনো দেখানো হয় না
  Env (ঐচ্ছিক): PROOF_GROUP_ID  (বটের ভেতর থেকেও সেট করা যায়)
 ============================================================================
*/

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
  const { bot, db, Markup, ib, screen, esc, adminCb, can, setSession, clearSession, safe, rate, METHODS, hd } = d;
  const ref = db.collection("settings").doc("proof_config");
  const mname = (m) => METHODS[m] || m;
  const kb = (rows) => Markup.inlineKeyboard(rows);
  const ans = (ctx, t, o) => ctx.answerCbQuery(t, o).catch(() => {});

  /* ---------------- config ---------------- */
  const DEF = () => ({ groupId: "", realWithdraw: true, realDeposit: true, btnText: "🚀 কাজ শুরু করুন", btnUrl: "", tplW: TPL_W, tplD: TPL_D });
  let C = null, at = 0;
  async function cfg(force = false) {
    if (!force && C && Date.now() - at < 10000) return C;
    const s = await ref.get();
    C = { ...DEF(), ...(s.exists ? s.data() : {}) };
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

  /* ---------------- আসল Withdraw / Deposit ---------------- */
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

  /* ---------------- ADMIN UI ---------------- */
  const onoff = (v) => (v ? "ON ✅" : "OFF ❌");
  async function home(ctx) {
    const c = await cfg(true);
    const gid = groupOf(c);
    const text =
      `${hd("📣", "Payment Proof")}\n` +
      `👥 Group: ${gid ? `<code>${esc(gid)}</code> ✅` : "❌ সেট করা নেই"}\n` +
      `💸 আসল Withdraw পোস্ট: <b>${onoff(c.realWithdraw)}</b>\n` +
      `✅ আসল Deposit পোস্ট: <b>${onoff(c.realDeposit)}</b>\n\n` +
      `<i>Withdraw বা Deposit <b>approve</b> করলে অটো group-এ মেসেজ যায়। ইউজারের ID মাস্ক করা থাকে (862****801), অ্যাকাউন্ট নম্বর কখনো যায় না।</i>`;
    return screen(ctx, text, kb([
      [ib("👥 Group সেট", "pf_grp", "primary"), ib("🧪 Test মেসেজ", "pf_test", "success")],
      [ib(`💸 Withdraw পোস্ট: ${onoff(c.realWithdraw)}`, "pf_t:realWithdraw", c.realWithdraw ? "success" : "danger")],
      [ib(`✅ Deposit পোস্ট: ${onoff(c.realDeposit)}`, "pf_t:realDeposit", c.realDeposit ? "success" : "danger")],
      [ib("✏️ Withdraw মেসেজ", "pf_tw", "primary"), ib("✏️ Deposit মেসেজ", "pf_td", "primary")],
      [ib("🔘 বাটন লেখা/লিংক", "pf_btn", "primary")],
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
  A("pf_tw", async (ctx) => {
    await setSession(ctx.from.id, { action: "pf_tplw" });
    return ctx.reply(`✏️ <b>Withdraw মেসেজের</b> নতুন ডিজাইন পাঠান।\n\n${HELP}\n\nডিফল্টে ফিরতে <code>reset</code> লিখুন। বাতিল: /menu`, { parse_mode: "HTML" });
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

  /* ---------------- text input ---------------- */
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
      case "pf_tplw":
      case "pf_tpld": {
        const isW = s.action === "pf_tplw";
        const tpl = text.trim().toLowerCase() === "reset" ? (isW ? TPL_W : TPL_D) : text;
        const sample = vars({ name: "Sample", id: "123****789", amount: 100, method: "bKash", total: 250, refer: 0, balance: "Task Balance" });
        try { await ctx.reply(fill(tpl, sample), { parse_mode: "HTML" }); }
        catch (e) { return ctx.reply(`❌ HTML ঠিক নেই (${e.description || e.message}) — ট্যাগ ঠিকমতো বন্ধ করে আবার পাঠান।`); }
        await save(isW ? { tplW: tpl } : { tplD: tpl });
        await clearSession(id);
        await ctx.reply("✅ সেভ হয়েছে (ওপরেরটা শুধু নমুনা)।");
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

  function start() { console.log("✅ Payment Proof module ready"); }

  return { postWithdraw, postDeposit, handleText, start, cfg };
}
