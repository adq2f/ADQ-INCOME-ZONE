/*
 ============================================================================
  binancepay.js — 🪙 Binance Pay (Manual mode, Auto-ready)
 ============================================================================
  এখন: কোনো API key লাগবে না — Admin approve করে।
  পরে: BINANCE_PAY_API_KEY + SECRET + MERCHANT_ID সেট করলে auto mode।
 ============================================================================
*/
export function createBinancePay(d) {
  const {
    bot, db, Markup, ib, edit, screen, esc, tk, tkd, can, adminCb, adminOnly,
    Timestamp, hd, NT, setSession, clearSession, getSession, safe, round2,
    userRef, getUser, needUser, dm, getWdConfig,
  } = d;

  const API_KEY = (process.env.BINANCE_PAY_API_KEY || "").trim();
  const SECRET_KEY = (process.env.BINANCE_PAY_SECRET_KEY || "").trim();
  const MERCHANT_ID = (process.env.BINANCE_PAY_MERCHANT_ID || "").trim();
  const API_ENABLED = !!(API_KEY && SECRET_KEY && MERCHANT_ID);

  console.log(
    API_ENABLED
      ? `✅ Binance Pay: AUTO mode (API ready)`
      : `🔧 Binance Pay: MANUAL mode (admin approve)`
  );

  /* ---------------- Config ---------------- */
  async function getBpCfg() {
    try {
      const s = await db.collection("settings").doc("binance_config").get();
      return s.exists ? s.data() : {};
    } catch { return {}; }
  }
  async function setBpCfg(data) {
    await db.collection("settings").doc("binance_config").set(data, { merge: true });
  }
  async function getReceiveUid() {
    const c = await getBpCfg();
    return String(c.receiveUid || "").trim();
  }

  /* ---------------- User: Set UID ---------------- */
  async function askUid(ctx) {
    await setSession(ctx.from.id, { action: "bp_uid" });
    return ctx.reply(
      `${hd("🪙", "Binance UID সেট")}\n\n` +
        `Binance App → Wallet → Deposit → USDT → Binance ID\n` +
        `৬-২০ সংখ্যার UID দিন (যেমন <code>501234567</code>)\n\n` +
        `❌ বাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }

  async function setUid(ctx, uid) {
    await userRef(ctx.from.id).update({
      binanceUid: uid,
      "wallets.binance.number": uid, // existing withdraw flow-এ ব্যবহার হবে
    });
    await clearSession(ctx.from.id);
    return ctx.reply(
      `🟢 Binance UID সেভ হয়েছে: <code>${esc(uid)}</code>\n\n` +
        `এখন 💰 Deposit ও 🪙 Withdraw ব্যবহার করতে পারবেন।`,
      { parse_mode: "HTML" }
    );
  }

  /* ---------------- User: Hub ---------------- */
  async function openHub(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    const uid = u.binanceUid || "";
    const adminUid = await getReceiveUid();
    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;

    const rows = [
      [ib("💰 Deposit", "bp_dep", "success")],
      [ib("🪙 Withdraw (USDT)", "bp_wd", "primary")],
    ];
    if (!uid) rows.push([ib("✏️ Binance UID সেট করুন", "bp_uid_set", "danger")]);
    else rows.push([ib(`✏️ UID: ${uid}`, "bp_uid_set", "primary")]);
    rows.push([ib("⬅️ Back", "bp_back", "primary")]);

    return screen(
      ctx,
      `${hd("🪙", "Binance Pay")}\n` +
        `🪙 আপনার UID: <code>${esc(uid || "সেট নেই")}</code>\n` +
        `💰 Balance: <b>${tk(u.balance)}</b>\n` +
        `💱 1 USDT = ৳${r}\n\n` +
        (adminUid
          ? `📥 ডিপোজিট Admin UID: <code>${esc(adminUid)}</code>`
          : `⚠️ Admin receive UID সেট করেনি`),
      Markup.inlineKeyboard(rows)
    );
  }

  /* ---------------- User: Deposit (manual) ---------------- */
  async function openDeposit(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    if (!u.binanceUid) return askUid(ctx);
    const adminUid = await getReceiveUid();
    if (!adminUid) return ctx.reply("🔴 Admin এখনো Binance receive UID সেট করেনি। পরে চেষ্টা করুন।");

    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;

    await setSession(ctx.from.id, { action: "bp_dep_amt", usdtRate: r });
    return ctx.reply(
      `${hd("💰", "Binance Deposit (Manual)")}\n\n` +
        `📥 <b>Admin Binance UID:</b>\n<code>${esc(adminUid)}</code>\n\n` +
        `👉 উপরের UID-তে USDT পাঠান (Binance App → Send)\n` +
        `💱 Rate: 1 USDT = ৳${r}\n` +
        `📉 Min: ৳100\n\n` +
        `পেমেন্ট করার পরে <b>কত ৳ BDT পাঠালেন</b> সেটা লিখুন (শুধু সংখ্যা)।\n\n` +
        `❌ বাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }

  async function handleDepositAmount(ctx, bdt, sess) {
    const u = await getUser(ctx.from.id);
    if (!u) { await clearSession(ctx.from.id); return; }
    const r = sess.usdtRate || 130;
    const usdt = Math.round((bdt / r) * 100) / 100;
    await clearSession(ctx.from.id);

    const ref = db.collection("binancepay_orders").doc();
    await ref.set({
      userId: String(u.id),
      username: u.username,
      binanceUid: u.binanceUid,
      bdtAmount: bdt,
      usdtAmount: usdt,
      usdtRate: r,
      mode: "manual",
      status: "pending",
      createdAt: Timestamp.now(),
    });

    return ctx.reply(
      `${hd("⏳", "ডিপোজিট অপেক্ষমাণ")}\n\n` +
        `💰 ৳${bdt} ≈ ${usdt} USDT\n` +
        `📱 আপনার UID: <code>${esc(u.binanceUid)}</code>\n\n` +
        `Admin যাচাই করে approve করলে balance স্বয়ংক্রিয়ভাবে যোগ হবে।\n\n` +
        `🆔 Request: <code>${ref.id.slice(0, 8)}</code>\n\n` +
        `<i>৫ মিনিটের মধ্যে না হলে admin-এর সাথে যোগাযোগ করুন।</i>`,
      { parse_mode: "HTML" }
    );
  }

  /* ---------------- User: Withdraw (existing system) ---------------- */
  async function openWithdraw(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    if (!u.binanceUid) return askUid(ctx);
    return ctx.reply(
      `🪙 Binance withdraw করতে:\n\n` +
        `👉 মেইন মেনু → 💸 Withdraw → Binance সিলেক্ট করুন\n\n` +
        `💡 আপনার Binance UID: <code>${esc(u.binanceUid)}</code>`,
      { parse_mode: "HTML" }
    );
  }

  /* ---------------- Callbacks ---------------- */
  bot.action("bp_hub", safe(async (ctx) => { await ctx.answerCbQuery().catch(() => {}); return openHub(ctx); }));
  bot.action("bp_uid_set", safe(async (ctx) => { await ctx.answerCbQuery(); return askUid(ctx); }));
  bot.action("bp_dep", safe(async (ctx) => { await ctx.answerCbQuery(); return openDeposit(ctx); }));
  bot.action("bp_wd", safe(async (ctx) => { await ctx.answerCbQuery(); return openWithdraw(ctx); }));
  bot.action("bp_back", safe(async (ctx) => {
    await ctx.answerCbQuery();
    return edit(ctx, "📱 <b>মেইন মেনু</b>", Markup.inlineKeyboard([]));
  }));

  /* ---------------- Admin: Set receive UID ---------------- */
  bot.command(
    "bpsetuid",
    adminOnly(async (ctx) => {
      const parts = ctx.message.text.trim().split(/\s+/);
      const uid = (parts[1] || "").replace(/[^\d]/g, "");
      if (uid.length < 6 || uid.length > 20) {
        return ctx.reply("⚠️ ব্যবহার: /bpsetuid <your_binance_uid>\nযেমন: /bpsetuid 501234567");
      }
      await setBpCfg({ receiveUid: uid });
      return ctx.reply(`🟢 Admin receive UID সেট: <code>${uid}</code>`, { parse_mode: "HTML" });
    }, "settings")
  );

  /* ---------------- Admin: Pending deposits ---------------- */
  bot.command(
    "bppending",
    adminOnly(async (ctx) => {
      const snap = await db
        .collection("binancepay_orders")
        .where("status", "==", "pending")
        .limit(20)
        .get();
      if (snap.empty) return ctx.reply("📭 কোনো pending deposit নেই।");

      for (const doc of snap.docs) {
        const o = doc.data();
        const kb = Markup.inlineKeyboard([
          [ib("✅ Approve", `bp_dep_ok:${doc.id}`, "success"), ib("❌ Reject", `bp_dep_no:${doc.id}`, "danger")],
        ]);
        await ctx.reply(
          `${hd("💰", "Pending Deposit")}\n\n` +
            `👤 ${esc(o.username)}\n🆔 User: <code>${o.userId}</code>\n` +
            `📱 Binance UID: <code>${esc(o.binanceUid)}</code>\n\n` +
            `💰 ৳${o.bdtAmount} ≈ ${o.usdtAmount} USDT\n` +
            `💱 Rate: ${o.usdtRate}\n\n` +
            `<i>Binance-এ পেমেন্ট চেক করে approve করুন।</i>`,
          { parse_mode: "HTML", reply_markup: kb.reply_markup }
        );
      }
    }, "settings")
  );

  bot.action(
    /^bp_dep_ok:(.+)$/,
    adminCb(async (ctx) => {
      const ref = db.collection("binancepay_orders").doc(ctx.match[1]);
      let o;
      try {
        await db.runTransaction(async (tx) => {
          const s = await tx.get(ref);
          if (!s.exists) throw new Error("NOT_FOUND");
          o = s.data();
          if (o.status !== "pending") throw new Error("DONE");
          const uref = userRef(o.userId);
          const us = await tx.get(uref);
          if (!us.exists) throw new Error("NO_USER");
          const cur = Number(us.get("balance")) || 0;
          tx.update(uref, { balance: round2(cur + Number(o.bdtAmount)) });
          tx.update(ref, { status: "approved", approvedAt: Timestamp.now(), approvedBy: ctx.from.id });
        });
      } catch (e) {
        if (e.message === "DONE" || e.message === "NOT_FOUND") {
          return ctx.answerCbQuery(e.message === "DONE" ? "⚠️ আগেই প্রসেস" : "❌ পাওয়া যায়নি", { show_alert: true });
        }
        throw e;
      }
      await ctx.answerCbQuery("✅ Approved");
      await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n✅ APPROVED`).catch(() => {});
      await dm(
        o.userId,
        `✅ <b>ডিপোজিট Approved!</b>\n\n💰 ৳${o.bdtAmount}\n🪙 ${o.usdtAmount} USDT\n\nআপনার balance যোগ হয়েছে।`
      );
    }, "settings")
  );

  bot.action(
    /^bp_dep_no:(.+)$/,
    adminCb(async (ctx) => {
      const ref = db.collection("binancepay_orders").doc(ctx.match[1]);
      let o;
      try {
        await db.runTransaction(async (tx) => {
          const s = await tx.get(ref);
          if (!s.exists) throw new Error("NOT_FOUND");
          o = s.data();
          if (o.status !== "pending") throw new Error("DONE");
          tx.update(ref, { status: "rejected", rejectedAt: Timestamp.now(), rejectedBy: ctx.from.id });
        });
      } catch (e) {
        if (e.message === "DONE" || e.message === "NOT_FOUND") {
          return ctx.answerCbQuery(e.message === "DONE" ? "⚠️ আগেই" : "❌ পাওয়া যায়নি", { show_alert: true });
        }
        throw e;
      }
      await ctx.answerCbQuery("❌ Rejected");
      await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n❌ REJECTED`).catch(() => {});
      await dm(
        o.userId,
        `❌ <b>ডিপোজিট Rejected</b>\n\n৳${o.bdtAmount} approve হয়নি।\n\nAdmin-এর সাথে যোগাযোগ করুন।`
      );
    }, "settings")
  );

  /* ---------------- Text handler ---------------- */
  async function handleText(ctx, s, text) {
    if (!s || !s.action) return false;
    if (s.action === "bp_uid") {
      const uid = String(text).replace(/[^\d]/g, "");
      if (uid.length < 6 || uid.length > 20) {
        await ctx.reply("⚠️ সঠিক Binance UID দিন (৬-২০ সংখ্যা)।");
        return true;
      }
      await setUid(ctx, uid);
      return true;
    }
    if (s.action === "bp_dep_amt") {
      const n = Number(String(text).replace(/[^\d.]/g, ""));
      if (!Number.isFinite(n) || n < 100) {
        await ctx.reply("⚠️ সঠিক পরিমাণ দিন (min ৳100)।");
        return true;
      }
      await handleDepositAmount(ctx, n, s);
      return true;
    }
    return false;
  }

  /* ---------------- Webhook (future API) ---------------- */
  async function handleWebhook(req, res) {
    // Manual mode: কোনো webhook নেই — শুধু 200 ফেরত
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("manual mode — webhook off");
  }

  return {
    API_ENABLED,
    openHub,
    openDeposit,
    openWithdraw,
    handleWebhook,
    handleText,
  };
}
