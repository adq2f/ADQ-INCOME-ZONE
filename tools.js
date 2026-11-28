/*
 ============================================================================
  tools.js — 💱 USDT রেট (Binance P2P, অটো আপডেট) + 🗄 Storage ভিউ + 🧹 Cleanup
 ============================================================================
*/
import axios from "axios";
import fs from "fs";

export function createTools(d) {
  const { bot, db, Markup, ib, edit, screen, esc, tk, can, adminCb, Timestamp, commitOps, hd, NT, setSession, clearSession, round2 } = d;

  /* ================================================================ */
  /*  USDT RATE                                                        */
  /* ================================================================ */
  const rateRef = db.collection("settings").doc("usdt_rate");
  let R = { auto: 0, manual: 0, at: 0, src: "" };
  async function loadRate() {
    try {
      const s = await rateRef.get();
      if (s.exists) {
        const x = s.data();
        R = { auto: Number(x.auto) || 0, manual: Number(x.manual) || 0, at: Number(x.at) || 0, src: x.src || "" };
      }
    } catch (e) { console.error("loadRate:", e.message); }
  }
  const saveRate = () => rateRef.set(R).catch(() => {});
  const rate = () => (R.manual > 0 ? R.manual : R.auto);

  async function p2pPrice(tradeType) {
    const r = await axios.post(
      "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search",
      { fiat: "BDT", page: 1, rows: 10, tradeType, asset: "USDT", countries: [], proMerchantAds: false, shieldMerchantAds: false, publisherType: null, payTypes: [], classifies: ["mass", "profession"] },
      { headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" }, timeout: 15000 }
    );
    const prices = (r.data?.data || []).map((x) => Number(x?.adv?.price)).filter((n) => n > 0).slice(0, 5);
    if (!prices.length) throw new Error("Binance P2P: কোনো ad পাওয়া যায়নি");
    return prices.reduce((a, b) => a + b, 0) / prices.length;
  }
  async function syncRate() {
    try {
      R.auto = Math.round((await p2pPrice("BUY")) * 100) / 100;
      R.src = "Binance P2P";
      R.at = Date.now();
    } catch (e) {
      console.error("USDT rate (Binance):", e.message);
      try {
        const r = await axios.get("https://open.er-api.com/v6/latest/USD", { timeout: 12000 });
        const v = Number(r.data?.rates?.BDT);
        if (v > 0) { R.auto = Math.round(v * 100) / 100; R.src = "Market USD/BDT"; R.at = Date.now(); }
      } catch (e2) { console.error("USDT rate (fallback):", e2.message); }
    }
    saveRate();
    return R;
  }
  const usdt = (taka) => {
    const r = rate();
    if (!(r > 0)) return "";
    const v = (Number(taka) || 0) / r;
    return v >= 0.01 || v === 0 ? v.toFixed(2) : v.toFixed(4);
  };
  const tkd = (n) => (rate() > 0 ? `${tk(n)} (≈ $${usdt(n)})` : tk(n));
  const rateLine = () => {
    if (!(rate() > 0)) return "";
    const ago = R.at ? Math.max(0, Math.round((Date.now() - R.at) / 60000)) : 0;
    return `💱 1 USDT = <b>৳${rate()}</b>${R.manual > 0 ? "" : ` · ${R.src || "P2P"} · ${ago} মি. আগে`}`;
  };

  const urHome = async (ctx) => {
    const text =
      `${hd("💱", "USDT Rate")}\n🤖 Auto: <b>${R.auto ? "৳" + R.auto : "—"}</b> (${esc(R.src || "—")})\n✋ Manual: <b>${R.manual > 0 ? "৳" + R.manual : "বন্ধ"}</b>\n` +
      `🟢 এখন ব্যবহার হচ্ছে: <b>${rate() > 0 ? "৳" + rate() : "—"}</b>\n\n<blockquote>Auto রেট প্রতি ১০ মিনিটে Binance P2P থেকে আসে। Binance আটকে দিলে Manual রেট দিন।</blockquote>`;
    return screen(ctx, text, Markup.inlineKeyboard([
      [ib("🔄 এখনই আপডেট", "ur_sync", "success"), ib("✏️ Manual রেট", "ur_manual", "primary")],
      [ib("♻️ Auto মোড (Manual বন্ধ)", "ur_auto", "danger")],
      [ib("⬅️ Admin Panel", "ap_hub", "primary")],
    ]));
  };
  bot.action("ur_home", adminCb(async (ctx) => { await ctx.answerCbQuery(); return urHome(ctx); }, "settings"));
  bot.action("ur_sync", adminCb(async (ctx) => { await ctx.answerCbQuery("⏳"); await syncRate(); return urHome(ctx); }, "settings"));
  bot.action("ur_auto", adminCb(async (ctx) => { await ctx.answerCbQuery(); R.manual = 0; await saveRate(); return urHome(ctx); }, "settings"));
  bot.action("ur_manual", adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "tool_rate" });
    return ctx.reply("💱 Manual USDT রেট লিখুন (১ USDT = কত ৳)\nযেমন: <code>122.5</code>\n\nবাতিল: /menu", { parse_mode: "HTML" });
  }, "settings"));

  /* ================================================================ */
  /*  STORAGE                                                          */
  /* ================================================================ */
  const COLS = [
    "users", "submissions", "submitted_files", "withdrawals", "reports", "tasks", "telegram_sessions",
    "voltex_otp_claims", "yesms_otp_claims", "ivas_claims", "voltex_pending_numbers", "yesms_pending_numbers", "ivas_pending_numbers",
    "i18n_cache", "shop_categories", "shop_products", "shop_stock", "shop_orders", "shop_deposits", "transfers", "import_logs", "notices",
  ];
  const FREE_BYTES = 1024 ** 3; // Firestore Spark: 1 GiB
  const fmtB = (n) => (n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + " GB" : n >= 1024 ** 2 ? (n / 1024 ** 2).toFixed(1) + " MB" : (n / 1024).toFixed(0) + " KB");
  const bar = (p) => { const f = Math.max(0, Math.min(10, Math.round(p * 10))); return "▰".repeat(f) + "▱".repeat(10 - f) + ` ${Math.round(p * 100)}%`; };

  async function colInfo(name) {
    try {
      const c = await db.collection(name).count().get();
      const n = c.data().count;
      let avg = 0;
      if (n) {
        const s = await db.collection(name).limit(5).get();
        const sizes = s.docs.map((x) => JSON.stringify(x.data()).length + x.id.length + 32);
        avg = sizes.reduce((a, b) => a + b, 0) / (sizes.length || 1);
      }
      return { name, n, est: n * avg };
    } catch { return { name, n: 0, est: 0 }; }
  }

  async function storageHome(ctx) {
    const infos = await Promise.all(COLS.map(colInfo));
    const total = infos.reduce((a, b) => a + b.est, 0);
    const docs = infos.reduce((a, b) => a + b.n, 0);
    const top = [...infos].filter((i) => i.n).sort((a, b) => b.est - a.est).slice(0, 10);
    const mem = process.memoryUsage();
    let disk = "—";
    try {
      const st = await fs.promises.statfs("/");
      const tot = st.blocks * st.bsize;
      const free = st.bavail * st.bsize;
      disk = `${fmtB(tot - free)} / ${fmtB(tot)}`;
    } catch { /* ignore */ }
    const up = Math.floor(process.uptime());
    const text =
      `${hd("🗄", "Storage")}\n<b>🔥 Firebase (Firestore)</b>\n📦 মোট ডকুমেন্ট: <b>${docs}</b>\n💾 আনুমানিক সাইজ: <b>≈ ${fmtB(total)}</b> / ${fmtB(FREE_BYTES)} (ফ্রি)\n<code>${bar(total / FREE_BYTES)}</code>\n\n` +
      top.map((i) => `• ${i.name}: <b>${i.n}</b> (≈ ${fmtB(i.est)})`).join("\n") +
      `\n\n<b>🖥 Render (সার্ভার)</b>\n🧠 RAM: <b>${fmtB(mem.rss)}</b> / 512 MB (ফ্রি)\n<code>${bar(mem.rss / (512 * 1024 ** 2))}</code>\n💽 Disk: ${disk}\n⏱ Uptime: ${Math.floor(up / 3600)}h ${Math.floor((up % 3600) / 60)}m • Node ${process.version}\n\n` +
      `<i>সাইজ আনুমানিক (নমুনা থেকে হিসাব)। সঠিক হিসাব: Firebase Console → Usage।</i>`;
    return screen(ctx, text.slice(0, 4000), Markup.inlineKeyboard([
      [ib("🧹 Cleanup", "st_clean", "danger"), ib("🔄 Refresh", "st_home", "primary")],
      [ib("⬅️ Admin Panel", "ap_hub", "primary")],
    ]));
  }
  bot.action("st_home", adminCb(async (ctx) => { await ctx.answerCbQuery("⏳").catch(() => {}); return storageHome(ctx); }, "storage"));

  /* ---- cleanup ---- */
  const now = () => Date.now();
  const tsAgo = (days) => Timestamp.fromMillis(now() - days * 86400000);
  const CLEAN = {
    claims: { label: "🧾 OTP claim লগ (২ দিনের বেশি পুরনো)", qs: () => [
      db.collection("voltex_otp_claims").where("time", "<", now() - 2 * 86400000),
      db.collection("yesms_otp_claims").where("time", "<", now() - 2 * 86400000),
      db.collection("ivas_claims").where("t", "<", now() - 2 * 86400000),
    ] },
    subs: { label: "🗂 প্রসেস হয়ে যাওয়া submission/ফাইল (৩০ দিনের বেশি)", warn: "⚠️ মুছলে সেই পুরনো task-এ একই account আবার জমা নেওয়া যাবে (duplicate ধরা পড়বে না)।", qs: () => [
      db.collection("submissions").where("checkedAt", "<", tsAgo(30)),
      db.collection("submitted_files").where("processedAt", "<", tsAgo(30)),
    ] },
    wds: { label: "💸 শেষ হওয়া withdraw রেকর্ড (৯০ দিনের বেশি)", qs: () => [
      db.collection("withdrawals").where("approvedAt", "<", tsAgo(90)),
      db.collection("withdrawals").where("rejectedAt", "<", tsAgo(90)),
    ] },
    sess: { label: "⏳ পুরনো session ও pending নাম্বার (১ দিনের বেশি)", qs: () => [
      db.collection("telegram_sessions").where("updatedAt", "<", tsAgo(1)),
      db.collection("voltex_pending_numbers").where("allocatedAt", "<", now() - 86400000),
      db.collection("yesms_pending_numbers").where("allocatedAt", "<", now() - 86400000),
      db.collection("ivas_pending_numbers").where("allocatedAt", "<", now() - 86400000),
    ] },
    orders: { label: "🛍 পুরনো Shop অর্ডার (৬০ দিনের বেশি)", warn: "⚠️ অর্ডারের ডাটা মুছলে ইউজার আর re-download করতে পারবে না।", qs: () => [db.collection("shop_orders").where("at", "<", tsAgo(60))] },
    i18n: { label: "🌐 অনুবাদ cache (সব)", qs: () => [db.collection("i18n_cache")] },
    logs: { label: "📱 ইউজারদের পুরনো OTP হিস্ট্রি (৪৫ দিনের বেশি)", scan: true },
  };

  async function countOf(key) {
    const c = CLEAN[key];
    if (c.scan) return null;
    let total = 0;
    for (const q of c.qs()) {
      try { total += (await q.count().get()).data().count; } catch (e) { console.error("count:", e.message); }
    }
    return total;
  }
  async function runClean(key, cap = 5000) {
    const c = CLEAN[key];
    let deleted = 0;
    const del = async (snap) => {
      const docs = snap.docs.slice(0, cap - deleted);
      await commitOps(docs.map((x) => (b) => b.delete(x.ref)));
      deleted += docs.length;
    };
    if (c.scan) {
      const users = await db.collection("users").select().get();
      for (const u of users.docs) {
        if (deleted >= cap) break;
        const s = await u.ref.collection("otp_logs").where("at", "<", tsAgo(45)).limit(cap - deleted).get();
        if (!s.empty) await del(s);
      }
      return deleted;
    }
    for (const q of c.qs()) {
      if (deleted >= cap) break;
      try { await del(await q.limit(cap - deleted).get()); } catch (e) { console.error("clean:", e.message); }
    }
    return deleted;
  }

  bot.action("st_clean", adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const rows = Object.entries(CLEAN).map(([k, c]) => [ib(c.label, `st_c:${k}`, "danger")]);
    rows.push([ib("⬅️ Storage", "st_home", "primary")]);
    return screen(ctx, `${hd("🧹", "Cleanup")}\nকোনটা পরিষ্কার করবেন? মোছার আগে কতগুলো মুছবে দেখিয়ে নিশ্চিত করা হবে।\n\n<i>Firebase ফ্রি প্ল্যানে দিনে ২০,০০০ delete — তাই এক রানে সর্বোচ্চ ৫০০০টি মোছা হয়।</i>`, Markup.inlineKeyboard(rows));
  }, "storage"));

  bot.action(/^st_c:(\w+)$/, adminCb(async (ctx) => {
    const k = ctx.match[1];
    if (!CLEAN[k]) return ctx.answerCbQuery();
    await ctx.answerCbQuery("⏳");
    const n = await countOf(k);
    return screen(ctx,
      `${hd("🧹", "নিশ্চিত করুন")}\n${CLEAN[k].label}\n\n🗑 মুছবে: <b>${n === null ? "স্ক্যান করে জানা যাবে" : n + "টি"}</b>\n${CLEAN[k].warn ? "\n" + CLEAN[k].warn + "\n" : ""}\nUndo হবে না।`,
      Markup.inlineKeyboard([[ib("✅ হ্যাঁ, মুছুন", `st_ok:${k}`, "danger"), ib("বাতিল", "st_clean", "primary")]]));
  }, "storage"));

  bot.action(/^st_ok:(\w+)$/, adminCb(async (ctx) => {
    const k = ctx.match[1];
    if (!CLEAN[k]) return ctx.answerCbQuery();
    await ctx.answerCbQuery("⏳ মোছা হচ্ছে...");
    await edit(ctx, "⏳ মোছা হচ্ছে, অপেক্ষা করুন...");
    const n = await runClean(k);
    return screen(ctx, `${hd("✅", "Cleanup সম্পন্ন")}\n${CLEAN[k].label}\n🗑 মুছেছে: <b>${n}টি</b>${n >= 5000 ? "\n\nআরও থাকতে পারে — আবার চালান।" : ""}`,
      Markup.inlineKeyboard([[ib("🗄 Storage", "st_home", "primary"), ib("🧹 আরও", "st_clean", "danger")]]));
  }, "storage"));

  /* ---- text input (admin sessions: tool_*) ---- */
  async function handleText(ctx, s, text) {
    const id = ctx.from.id;
    if (s.action === "tool_rate") {
      if (!(await can(id, "settings"))) { await clearSession(id); return; }
      const v = Number(String(text).replace(/,/g, ""));
      if (!Number.isFinite(v) || v < 10 || v > 1000) return ctx.reply("⚠️ সঠিক রেট লিখুন (যেমন 122.5)");
      R.manual = round2(v);
      await saveRate();
      await clearSession(id);
      return ctx.reply(`🟢 Manual রেট সেট: ৳${R.manual}`);
    }
  }

  async function start() {
    await loadRate();
    syncRate().catch(() => {});
    setInterval(() => syncRate().catch(() => {}), 10 * 60 * 1000);
    console.log(`✅ USDT rate: ${rate() || "—"}`);
  }

  return { tkd, usdt, rate, rateLine, syncRate, start, handleText };
}
