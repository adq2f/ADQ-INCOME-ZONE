/*
 ============================================================================
  binancepay.js — 🪙 Binance Pay (Manual + Auto — একই ফাইলে)
 ============================================================================
  Env vars (Render):
    BINANCE_PAY_API_KEY         = "false"  ← এখন
    BINANCE_PAY_SECRET_KEY      = "false"  ← এখন
    BINANCE_PAY_MERCHANT_ID     = "false"  ← এখন
    BINANCE_PAY_WEBHOOK_SECRET  = (optional, না দিলে SECRET_KEY)
  
  Mode auto-detect:
    - সব env "false"/খালি → MANUAL mode (admin approve)
    - সব env আসল → AUTO mode (webhook + payout API)
  
  কোনো code change ছাড়াই env var বদলালে mode switch হবে।
 ============================================================================
*/
import crypto from "crypto";
import axios from "axios";

const BP_BASE = "https://bpay.binanceapi.com";

export function createBinancePay(d) {
  const {
    bot, db, Markup, ib, edit, screen, esc, tk, tkd, can, adminCb, adminOnly,
    Timestamp, hd, NT, setSession, clearSession, getSession, safe, round2,
    userRef, getUser, needUser, dm, getWdConfig, FieldValue,
  } = d;

  /* ================================================================ */
  /*  ENV DETECTION                                                    */
  /* ================================================================ */
  const cleanEnv = (v) => {
    const s = String(v || "").trim();
    if (!s) return "";
    if (/^(false|0|no|off|null|undefined|none)$/i.test(s)) return "";
    return s;
  };

  const API_KEY = cleanEnv(process.env.BINANCE_PAY_API_KEY);
  const SECRET_KEY = cleanEnv(process.env.BINANCE_PAY_SECRET_KEY);
  const MERCHANT_ID = cleanEnv(process.env.BINANCE_PAY_MERCHANT_ID);
  const WEBHOOK_SECRET = cleanEnv(process.env.BINANCE_PAY_WEBHOOK_SECRET) || SECRET_KEY;
  const API_ENABLED = !!(API_KEY && SECRET_KEY && MERCHANT_ID);

  console.log(
    API_ENABLED
      ? `✅ Binance Pay: AUTO mode (merchant ${MERCHANT_ID.slice(0, 6)}…)`
      : `🔧 Binance Pay: MANUAL mode (admin approve)`
  );

  /* ================================================================ */
  /*  BINANCE PAY API HELPERS (only if enabled)                        */
  /* ================================================================ */
  function bpHeaders(bodyStr) {
    const ts = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString("hex").toUpperCase();
    const payload = `${ts}\n${nonce}\n${bodyStr}\n`;
    const sig = crypto
      .createHmac("sha512", SECRET_KEY)
      .update(payload)
      .digest("hex")
      .toUpperCase();
    return {
      "Content-Type": "application/json",
      "BinancePay-Timestamp": ts,
      "BinancePay-Nonce": nonce,
      "BinancePay-Certificate-SN": API_KEY,
      "BinancePay-Signature": sig,
    };
  }

  async function bpApi(path, body) {
    if (!API_ENABLED) throw new Error("Binance Pay API কনফিগার করা নেই");
    const bodyStr = JSON.stringify(body || {});
    const res = await axios.post(`${BP_BASE}${path}`, bodyStr, {
      headers: bpHeaders(bodyStr),
      timeout: 30000,
    });
    const r = res.data;
    if (r?.status !== "SUCCESS") {
      throw new Error(
        `Binance Pay: ${r?.code || "?"} ${r?.errorMessage || r?.status || "unknown"}`
      );
    }
    return r.data;
  }

  async function bpCreateOrder(merchantTradeNo, usdtAmount, description) {
    return bpApi("/binancepay/openapi/v3/order", {
      env: { terminalType: "APP" },
      merchantTradeNo,
      orderAmount: Number(usdtAmount),
      currency: "USDT",
      description: String(description || "ADQ Deposit"),
      goods: {
        goodsType: "02",
        goodsCategory: "Z000",
        referenceGoodsId: "DEPOSIT",
        goodsName: "ADQ Deposit",
      },
    });
  }

  async function bpQueryOrder(merchantTradeNo) {
    try {
      return await bpApi("/binancepay/openapi/v3/order/query", { merchantTradeNo });
    } catch (e) {
      return { _error: e.message };
    }
  }

  async function bpPayout(requestId, usdtAmount, binanceUid) {
    return bpApi("/binancepay/openapi/payout/transfer", {
      requestId,
      batchTransfer: false,
      transferDetailList: [
        {
          coin: "USDT",
          amount: Number(usdtAmount),
          receiver: { type: "BINANCE_ID", value: String(binanceUid) },
        },
      ],
    });
  }

  /* ================================================================ */
  /*  WEBHOOK HELPERS                                                  */
  /* ================================================================ */
  function readRawBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });
  }

  function verifyWebhook(headers, rawBody) {
    try {
      const ts = headers["binancepay-timestamp"];
      const nonce = headers["binancepay-nonce"];
      const sig = String(headers["binancepay-signature"] || "").toUpperCase();
      if (!ts || !nonce || !sig) return false;
      const payload = `${ts}\n${nonce}\n${rawBody}\n`;
      const expected = crypto
        .createHmac("sha512", WEBHOOK_SECRET)
        .update(payload)
        .digest("hex")
        .toUpperCase();
      if (expected.length === sig.length) {
        return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
      }
      return expected === sig;
    } catch {
      return false;
    }
  }

  /* ================================================================ */
  /*  CONFIG (settings/binance_config)                                 */
  /* ================================================================ */
  async function getBpCfg() {
    try {
      const s = await db.collection("settings").doc("binance_config").get();
      return s.exists ? s.data() : {};
    } catch {
      return {};
    }
  }
  async function setBpCfg(data) {
    await db.collection("settings").doc("binance_config").set(data, { merge: true });
  }
  async function getReceiveUid() {
    const c = await getBpCfg();
    return String(c.receiveUid || "").trim();
  }

  /* ================================================================ */
  /*  USER: Binance UID                                                */
  /* ================================================================ */
  async function askUid(ctx) {
    await setSession(ctx.from.id, { action: "bp_uid" });
    return ctx.reply(
      `${hd("🪙", "Binance UID সেট")}\n\n` +
        `Binance App → Wallet → Deposit → USDT → Binance ID\n` +
        `৬–২০ সংখ্যার UID দিন (যেমন <code>501234567</code>)\n\n` +
        `❌ বাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }

  async function setUid(ctx, uid) {
    await userRef(ctx.from.id).update({
      binanceUid: uid,
      "wallets.binance.number": uid,
    });
    await clearSession(ctx.from.id);
    return ctx.reply(
      `🟢 Binance UID সেভ হয়েছে: <code>${esc(uid)}</code>\n\n` +
        `এখন 💰 Deposit ও 🪙 Withdraw ব্যবহার করতে পারবেন।`,
      { parse_mode: "HTML" }
    );
  }

  /* ================================================================ */
  /*  USER: Hub                                                        */
  /* ================================================================ */
  async function openHub(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    const uid = u.binanceUid || "";
    const adminUid = await getReceiveUid();
    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;
    const mode = API_ENABLED ? "🟢 Auto (Binance Pay)" : "🔧 Manual (Admin Approve)";

    const rows = [
      [ib("💰 Deposit", "bp_dep", "success")],
      [ib("🪙 Withdraw (USDT)", "bp_wd", "primary")],
    ];
    if (!uid) rows.push([ib("✏️ Binance UID সেট করুন", "bp_uid_set", "danger")]);
    else rows.push([ib(`✏️ UID: ${uid}`, "bp_uid_set", "primary")]);
    rows.push([ib("🔄 স্ট্যাটাস চেক", "bp_history", "primary")]);

    return screen(
      ctx,
      `${hd("🪙", "Binance Pay")}\n` +
        `🪙 আপনার UID: <code>${esc(uid || "সেট নেই")}</code>\n` +
        `💰 Balance: <b>${tk(u.balance)}</b>\n` +
        `💱 1 USDT = ৳${r}\n` +
        `⚙️ Mode: ${mode}\n\n` +
        (API_ENABLED
          ? `📥 Deposit → Binance Pay checkout\n🪙 Withdraw → সরাসরি আপনার UID-তে USDT`
          : adminUid
          ? `📥 Deposit Admin UID: <code>${esc(adminUid)}</code>\n🪙 Withdraw → Admin approve করে পাঠাবে`
          : `⚠️ Admin receive UID সেট করেনি → Deposit বন্ধ`),
      Markup.inlineKeyboard(rows)
    );
  }

  /* ================================================================ */
  /*  USER: Deposit                                                    */
  /* ================================================================ */
  async function openDeposit(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    if (!u.binanceUid) return askUid(ctx);

    if (!API_ENABLED) {
      const adminUid = await getReceiveUid();
      if (!adminUid) {
        return ctx.reply(
          "🔴 Admin এখনো Binance receive UID সেট করেনি। পরে চেষ্টা করুন।"
        );
      }
    }

    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;

    await setSession(ctx.from.id, { action: "bp_dep_amt", usdtRate: r });

    if (API_ENABLED) {
      return ctx.reply(
        `${hd("💰", "Binance Pay Deposit")}\n` +
          `💱 1 USDT = ৳${r}\n📉 Min ৳100\n\n` +
          `কত <b>৳ BDT</b> ডিপোজিট করবেন? (শুধু সংখ্যা)\n\n` +
          `<i>পেমেন্ট Binance Pay checkout-এ হবে।</i>\n\n` +
          `❌ বাতিল: /menu`,
        { parse_mode: "HTML" }
      );
    }

    const adminUid = await getReceiveUid();
    return ctx.reply(
      `${hd("💰", "Binance Deposit (Manual)")}\n\n` +
        `📥 <b>Admin Binance UID:</b>\n<code>${esc(adminUid)}</code>\n\n` +
        `👉 উপরের UID-তে USDT পাঠান (Binance App → Send)\n` +
        `💱 Rate: 1 USDT = ৳${r}\n📉 Min: ৳100\n\n` +
        `পেমেন্ট করার পরে <b>কত ৳ BDT পাঠালেন</b> সেটা লিখুন।\n\n` +
        `❌ বাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }

  async function handleDepositAmount(ctx, bdt, sess) {
    const u = await getUser(ctx.from.id);
    if (!u) {
      await clearSession(ctx.from.id);
      return;
    }
    const r = sess.usdtRate || 130;
    const usdt = Math.round((bdt / r) * 100) / 100;
    await clearSession(ctx.from.id);

    if (API_ENABLED) {
      // 🔵 AUTO: Binance Pay order create
      const wait = await ctx.reply("⏳ Binance Pay অর্ডার তৈরি হচ্ছে…");
      try {
        const merchantTradeNo = `DEP${Date.now()}${String(u.id).slice(-4)}`;
        const data = await bpCreateOrder(merchantTradeNo, usdt, `ADQ Deposit ৳${bdt}`);
        const prepayId = data.prepayId;
        const checkoutUrl = data.checkoutUrl || data.universalUrl || data.deeplink;
        if (!prepayId || !checkoutUrl) throw new Error("checkout URL পাওয়া যায়নি");

        await db.collection("binancepay_orders").doc(prepayId).set({
          userId: String(u.id),
          username: u.username,
          binanceUid: u.binanceUid,
          bdtAmount: bdt,
          usdtAmount: usdt,
          usdtRate: r,
          merchantTradeNo,
          prepayId,
          checkoutUrl,
          mode: "auto",
          status: "pending",
          createdAt: Timestamp.now(),
        });

        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `${hd("💳", "Binance Pay চেকআউট")}\n` +
            `💰 ৳${bdt} ≈ <b>${usdt} USDT</b>\n` +
            `💱 Rate: 1 USDT = ৳${r}\n\n` +
            `👉 নিচের বাটনে চাপ দিয়ে Binance App-এ পেমেন্ট করুন।\n\n` +
            `✅ পেমেন্ট হলে balance <b>স্বয়ংক্রিয়ভাবে</b> যোগ হবে।\n` +
            `⏱ অর্ডার ১৫ মিনিট সক্রিয়।`,
          {
            parse_mode: "HTML",
            reply_markup: Markup.inlineKeyboard([
              [ib("💳 Binance App-এ পেমেন্ট", `bp_pay:${prepayId}`, "success")],
              [ib("🔄 স্ট্যাটাস চেক", `bp_check:${prepayId}`, "primary")],
              [ib("❌ বাতিল", "bp_cancel", "danger")],
            ]).reply_markup,
          }
        );

        // checkout URL সাথে পাঠাই যাতে ক্লিক করা যায়
        await ctx.reply(
          `🔗 <b>Checkout Link:</b>\n${checkoutUrl}`,
          { parse_mode: "HTML", disable_web_page_preview: true }
        );
      } catch (e) {
        console.error("bp deposit auto:", e.message);
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `❌ অর্ডার তৈরি ব্যর্থ: ${esc(e.message)}\n\nপরে আবার চেষ্টা করুন বা admin-এর সাথে যোগাযোগ করুন।`
        );
      }
      return;
    }

    // 🟡 MANUAL: pending order create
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
        `Admin যাচাই করে approve করলে balance যোগ হবে।\n\n` +
        `🆔 Request: <code>${ref.id.slice(0, 8)}</code>\n\n` +
        `<i>৫ মিনিটের মধ্যে না হলে admin-এর সাথে যোগাযোগ করুন।</i>`,
      { parse_mode: "HTML" }
    );
  }

  /* ================================================================ */
  /*  USER: Withdraw                                                   */
  /* ================================================================ */
  async function openWithdraw(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    if (!u.binanceUid) return askUid(ctx);

    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;
    const minU = cfg.binanceUsdt?.minUsdt ?? 10;
    const maxU = cfg.binanceUsdt?.maxUsdt ?? 1000;
    const minBdt = Math.round(minU * r);
    const maxBdt = Math.round(maxU * r);

    if ((Number(u.balance) || 0) < minBdt) {
      return ctx.reply(
        `🔴 Balance কম।\n\nMin ${minU} USDT ≈ ৳${minBdt}\nআপনার আছে: ${tk(u.balance)}`,
        { parse_mode: "HTML" }
      );
    }

    await setSession(ctx.from.id, {
      action: "bp_wd_amt",
      usdtRate: r,
      minU,
      maxU,
    });

    return ctx.reply(
      `${hd("🪙", "Binance Withdraw")}\n` +
        `🪙 UID: <code>${esc(u.binanceUid)}</code>\n` +
        `💰 Balance: <b>${tk(u.balance)}</b>\n` +
        `💱 1 USDT = ৳${r}\n\n` +
        `📉 Min: <b>${minU} USDT</b> (≈ ৳${minBdt})\n` +
        `📈 Max: <b>${maxU} USDT</b> (≈ ৳${maxBdt})\n\n` +
        `কত <b>৳ BDT</b> উইথড্র করবেন?\n\n` +
        (API_ENABLED
          ? `<i>🟢 Auto — সরাসরি আপনার UID-তে USDT যাবে।</i>`
          : `<i>🔧 Manual — Admin approve করে পাঠাবে।</i>`) +
        `\n\n❌ বাতিল: /menu`,
      { parse_mode: "HTML" }
    );
  }

  async function handleWithdrawAmount(ctx, bdt, sess) {
    const u = await getUser(ctx.from.id);
    if (!u || !u.binanceUid) {
      await clearSession(ctx.from.id);
      return ctx.reply("⚠️ আগে Binance UID সেট করুন।");
    }

    const r = sess.usdtRate || 130;
    const minU = sess.minU ?? 10;
    const maxU = sess.maxU ?? 1000;
    const usdt = Math.round((bdt / r) * 100) / 100;

    if (usdt < minU) {
      return ctx.reply(
        `🔴 Minimum ${minU} USDT ≈ ৳${Math.round(minU * r)}\nআপনি দিয়েছেন ${usdt} USDT`
      );
    }
    if (usdt > maxU) {
      return ctx.reply(
        `🔴 Maximum ${maxU} USDT ≈ ৳${Math.round(maxU * r)}\nআপনি দিয়েছেন ${usdt} USDT`
      );
    }
    if ((Number(u.balance) || 0) < bdt) {
      return ctx.reply("🔴 যথেষ্ট balance নেই।");
    }

    await clearSession(ctx.from.id);

    if (API_ENABLED) {
      // 🔵 AUTO: Payout API
      const wait = await ctx.reply("⏳ Binance-এ পাঠানো হচ্ছে…");
      try {
        const requestId = `WIT${Date.now()}${String(u.id).slice(-4)}`;
        const data = await bpPayout(requestId, usdt, u.binanceUid);

        // Balance কেটে নাও (transaction)
        await db.runTransaction(async (tx) => {
          const uref = userRef(ctx.from.id);
          const s = await tx.get(uref);
          if (!s.exists) throw new Error("NO_USER");
          const cur = Number(s.get("balance")) || 0;
          if (cur < bdt) throw new Error("LOW_BALANCE");
          tx.update(uref, { balance: round2(cur - bdt) });
          tx.set(db.collection("binancepay_payouts").doc(requestId), {
            userId: String(u.id),
            username: u.username,
            binanceUid: u.binanceUid,
            bdtAmount: bdt,
            usdtAmount: usdt,
            usdtRate: r,
            requestId,
            status: "completed",
            binanceData: data || {},
            createdAt: Timestamp.now(),
          });
        });

        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `${hd("✅", "Withdraw পাঠানো হয়েছে")}\n` +
            `💰 ৳${bdt}\n🪙 ${usdt} USDT\n` +
            `📱 Binance UID: <code>${esc(u.binanceUid)}</code>\n\n` +
            `<i>১–৫ মিনিটে Binance App-এ দেখতে পাবেন।</i>`,
          { parse_mode: "HTML" }
        );
      } catch (e) {
        console.error("bp withdraw auto:", e.message);
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `❌ Withdraw ব্যর্থ: ${esc(e.message)}\n\n` +
            `আবার চেষ্টা করুন বা admin-এর সাথে যোগাযোগ করুন।`
        );
      }
      return;
    }

    // 🟡 MANUAL: withdrawal record → admin approve → manually send
    const wref = db.collection("withdrawals").doc(`${ctx.from.id}_${Date.now()}`);
    try {
      await db.runTransaction(async (tx) => {
        const uref = userRef(ctx.from.id);
        const s = await tx.get(uref);
        if (!s.exists) throw new Error("NO_USER");
        const cur = Number(s.get("balance")) || 0;
        if (cur < bdt) throw new Error("LOW_BALANCE");
        tx.update(uref, { balance: round2(cur - bdt) });
        tx.set(wref, {
          userId: String(ctx.from.id),
          username: u.username,
          method: "binance",
          methodName: "Binance",
          amount: bdt,
          accountNum: u.binanceUid,
          usdtAmount: usdt,
          usdtRate: r,
          balanceType: "task",
          status: "pending",
          source: "binancepay_hub",
          requestedAt: Timestamp.now(),
        });
      });
    } catch (e) {
      if (e.message === "LOW_BALANCE")
        return ctx.reply("🔴 যথেষ্ট balance নেই।");
      throw e;
    }

    return ctx.reply(
      `${hd("✅", "Withdraw Submitted")}\n` +
        `💰 ৳${bdt}\n🪙 ${usdt} USDT\n` +
        `📱 Binance UID: <code>${esc(u.binanceUid)}</code>\n\n` +
        `🟡 Admin approve করার পরে USDT পাঠাবে।`,
      { parse_mode: "HTML" }
    );
  }

  /* ================================================================ */
  /*  USER: History (deposit/payout list)                              */
  /* ================================================================ */
  async function openHistory(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    const [depSnap, paySnap] = await Promise.all([
      db
        .collection("binancepay_orders")
        .where("userId", "==", String(u.id))
        .limit(10)
        .get()
        .catch(() => ({ docs: [] })),
      db
        .collection("binancepay_payouts")
        .where("userId", "==", String(u.id))
        .limit(10)
        .get()
        .catch(() => ({ docs: [] })),
    ]);

    const depLines = depSnap.docs
      .map((x) => x.data())
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 5)
      .map(
        (o) =>
          `• ৳${o.bdtAmount} (${o.usdtAmount} USDT) — ${
            o.status === "completed" || o.status === "approved"
              ? "✅"
              : o.status === "rejected"
              ? "❌"
              : "⏳"
          } ${o.status}`
      );

    const payLines = paySnap.docs
      .map((x) => x.data())
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 5)
      .map(
        (o) =>
          `• ৳${o.bdtAmount} (${o.usdtAmount} USDT) — ${
            o.status === "completed" ? "✅" : "⏳"
          } ${o.status}`
      );

    return screen(
      ctx,
      `${hd("📜", "Binance History")}\n\n` +
        `<b>📥 Deposits:</b>\n${depLines.join("\n") || "—"}\n\n` +
        `<b>🪙 Withdraws:</b>\n${payLines.join("\n") || "—"}`,
      Markup.inlineKeyboard([[ib("⬅️ Back", "bp_hub", "primary")]])
    );
  }

  /* ================================================================ */
  /*  CALLBACKS                                                        */
  /* ================================================================ */
  bot.action("bp_hub", safe(async (ctx) => { await ctx.answerCbQuery().catch(() => {}); return openHub(ctx); }));
  bot.action("bp_uid_set", safe(async (ctx) => { await ctx.answerCbQuery(); return askUid(ctx); }));
  bot.action("bp_dep", safe(async (ctx) => { await ctx.answerCbQuery(); return openDeposit(ctx); }));
  bot.action("bp_wd", safe(async (ctx) => { await ctx.answerCbQuery(); return openWithdraw(ctx); }));
  bot.action("bp_history", safe(async (ctx) => { await ctx.answerCbQuery(); return openHistory(ctx); }));

  bot.action(/^bp_pay:(.+)$/, safe(async (ctx) => {
    const prepayId = ctx.match[1];
    const snap = await db.collection("binancepay_orders").doc(prepayId).get();
    if (!snap.exists) return ctx.answerCbQuery("❌ অর্ডার পাওয়া যায়নি", { show_alert: true });
    const o = snap.data();
    return ctx.answerCbQuery(`🔗 ${o.checkoutUrl}`, { show_alert: true });
  }));

  bot.action(/^bp_check:(.+)$/, safe(async (ctx) => {
    const prepayId = ctx.match[1];
    const snap = await db.collection("binancepay_orders").doc(prepayId).get();
    if (!snap.exists) return ctx.answerCbQuery("❌ অর্ডার পাওয়া যায়নি", { show_alert: true });
    const o = snap.data();
    if (o.status === "completed" || o.status === "approved") {
      return ctx.answerCbQuery("✅ পেমেন্ট সম্পন্ন — Balance যোগ হয়েছে", { show_alert: true });
    }
    if (API_ENABLED && o.merchantTradeNo) {
      const q = await bpQueryOrder(o.merchantTradeNo);
      if (q && !q._error && q.status === "PAID") {
        return ctx.answerCbQuery("✅ Payment PAID — ৫-১০ সেকেন্ডে balance যোগ হবে", { show_alert: true });
      }
    }
    return ctx.answerCbQuery("⏳ এখনো pending", { show_alert: true });
  }));

  bot.action("bp_cancel", safe(async (ctx) => {
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    return edit(ctx, "🔴 বাতিল হয়েছে।");
  }));

  /* ================================================================ */
  /*  ADMIN UI — Settings থেকে button দিয়ে সব setup                    */
  /* ================================================================ */
  async function bpAdminHome(ctx) {
    const cfg = await getBpCfg();
    const adminUid = String(cfg.receiveUid || "").trim();
    let pendingCount = 0;
    try {
      const snap = await db.collection("binancepay_orders").where("status", "==", "pending").limit(50).get();
      pendingCount = snap.size;
    } catch {}

    const mode = API_ENABLED ? "🟢 Auto (Binance Pay)" : "🔧 Manual (Admin Approve)";
    const rows = [
      [ib(adminUid ? `✏️ Receive UID: ${adminUid}` : "📱 Receive UID সেট করুন", "bp_admin_setuid", adminUid ? "primary" : "danger")],
      [ib(`📥 Pending Deposits (${pendingCount})`, "bp_admin_pending", pendingCount > 0 ? "danger" : "primary")],
      [ib("🧪 API Mode চেক", "bp_admin_test", "success")],
      [ib("⬅️ Settings", "wl_back", "primary")],
    ];

    return screen(
      ctx,
      `${hd("🪙", "Binance Wallet Admin")}\n` +
        `⚙️ Mode: <b>${mode}</b>\n` +
        `📱 Receive UID: <code>${esc(adminUid || "সেট নেই")}</code>\n` +
        `📥 Pending Deposits: <b>${pendingCount}</b>\n\n` +
        (API_ENABLED
          ? `<i>🟢 Auto mode — deposit webhook-এ balance auto add হবে।</i>`
          : `<i>🔧 Manual mode — প্রতিটা deposit নিজে approve করতে হবে।</i>`),
      Markup.inlineKeyboard(rows)
    );
  }

  bot.action("bp_admin_home", adminCb(async (ctx) => {
    await ctx.answerCbQuery().catch(() => {});
    return bpAdminHome(ctx);
  }, "settings"));

  bot.action("bp_admin_setuid", adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "bp_admin_uid" });
    return edit(
      ctx,
      `${hd("📱", "Receive UID সেট")}\n\n` +
        `আপনার Binance UID দিন (৬-২০ সংখ্যা)\n` +
        `যেমন: <code>501234567</code>\n\n` +
        `ইউজার এই UID-তে USDT পাঠাবে (manual mode-এ)।\n\n` +
        `❌ বাতিল: /menu`,
      Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]])
    );
  }, "settings"));

  bot.action("bp_admin_pending", adminCb(async (ctx) => {
    await ctx.answerCbQuery("⏳ লোড হচ্ছে...");
    const snap = await db
      .collection("binancepay_orders")
      .where("status", "==", "pending")
      .limit(20)
      .get();

    if (snap.empty) {
      return edit(
        ctx,
        `${hd("📥", "Pending Deposits")}\n\n📭 কোনো pending deposit নেই।`,
        Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]])
      );
    }

    await edit(
      ctx,
      `${hd("📥", "Pending Deposits")}\n\nমোট <b>${snap.size}</b>টি — নিচে একটি একটি করে আসবে।`,
      Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]])
    );

    for (const doc of snap.docs.slice(0, 10)) {
      const o = doc.data();
      const kb = Markup.inlineKeyboard([
        [ib("✅ Approve", `bp_dep_ok:${doc.id}`, "success"), ib("❌ Reject", `bp_dep_no:${doc.id}`, "danger")],
      ]);
      await ctx.reply(
        `${hd("💰", "Pending Deposit")}\n` +
          `👤 ${esc(o.username)}\n🆔 User: <code>${o.userId}</code>\n` +
          `📱 Binance UID: <code>${esc(o.binanceUid)}</code>\n\n` +
          `💰 ৳${o.bdtAmount} ≈ ${o.usdtAmount} USDT\n` +
          `💱 Rate: ${o.usdtRate}\n` +
          `⚙️ Mode: ${o.mode || "manual"}\n\n` +
          (o.mode === "auto"
            ? `<i>Auto order — webhook এলে balance auto add হবে।</i>`
            : `<i>Binance-এ পেমেন্ট চেক করে approve করুন।</i>`),
        { parse_mode: "HTML", reply_markup: kb.reply_markup }
      );
    }
  }, "settings"));

  bot.action("bp_admin_test", adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const backKb = Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]]);

    if (!API_ENABLED) {
      return edit(
        ctx,
        `${hd("🧪", "API Mode")}\n\n` +
          `🔧 <b>MANUAL mode</b>\n\n` +
          `Render → Environment:\n` +
          `• BINANCE_PAY_API_KEY = false\n` +
          `• BINANCE_PAY_SECRET_KEY = false\n` +
          `• BINANCE_PAY_MERCHANT_ID = false\n\n` +
          `আসল key দিলে auto mode চালু হবে।`,
        backKb
      );
    }

    try {
      await bpQueryOrder("TEST0000000000");
      return edit(ctx, `${hd("🧪", "API Mode")}\n\n✅ <b>AUTO mode</b> — API response OK`, backKb);
    } catch (e) {
      const m = String(e.message || "");
      if (/ORDER_NOT_FOUND|order not found|does not exist/i.test(m)) {
        return edit(
          ctx,
          `${hd("🧪", "API Mode")}\n\n✅ <b>AUTO mode</b> — API ready\n(test order absent — স্বাভাবিক)`,
          backKb
        );
      }
      return edit(ctx, `${hd("🧪", "API Mode")}\n\n❌ AUTO mode API error:\n${esc(m)}`, backKb);
    }
  }, "settings"));

  /* ================================================================ */
  /*  ADMIN: Set receive UID, pending deposits, test                   */
  /* ================================================================ */
  bot.command(
    "bpsetuid",
    adminOnly(async (ctx) => {
      const parts = ctx.message.text.trim().split(/\s+/);
      const uid = (parts[1] || "").replace(/[^\d]/g, "");
      if (uid.length < 6 || uid.length > 20) {
        return ctx.reply(
          "⚠️ ব্যবহার: /bpsetuid <binance_uid>\nযেমন: /bpsetuid 501234567"
        );
      }
      await setBpCfg({ receiveUid: uid });
      return ctx.reply(`🟢 Admin receive UID সেট: <code>${uid}</code>`, {
        parse_mode: "HTML",
      });
    }, "settings")
  );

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
          [
            ib("✅ Approve", `bp_dep_ok:${doc.id}`, "success"),
            ib("❌ Reject", `bp_dep_no:${doc.id}`, "danger"),
          ],
        ]);
        await ctx.reply(
          `${hd("💰", "Pending Deposit")}\n` +
            `👤 ${esc(o.username)}\n🆔 User: <code>${o.userId}</code>\n` +
            `📱 Binance UID: <code>${esc(o.binanceUid)}</code>\n` +
            `⚙️ Mode: ${o.mode || "manual"}\n\n` +
            `💰 ৳${o.bdtAmount} ≈ ${o.usdtAmount} USDT\n` +
            `💱 Rate: ${o.usdtRate}\n\n` +
            (o.mode === "auto"
              ? `<i>Auto order — webhook এলে balance auto add হবে।</i>`
              : `<i>Binance-এ পেমেন্ট চেক করে approve করুন।</i>`),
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
          tx.update(ref, {
            status: "approved",
            approvedAt: Timestamp.now(),
            approvedBy: ctx.from.id,
          });
        });
      } catch (e) {
        if (e.message === "DONE" || e.message === "NOT_FOUND") {
          return ctx.answerCbQuery(
            e.message === "DONE" ? "⚠️ আগেই প্রসেস" : "❌ পাওয়া যায়নি",
            { show_alert: true }
          );
        }
        throw e;
      }
      await ctx.answerCbQuery("✅ Approved");
      await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n✅ APPROVED`).catch(() => {});
      await dm(
        o.userId,
        `✅ <b>ডিপোজিট Approved!</b>\n\n💰 ৳${o.bdtAmount}\n🪙 ${o.usdtAmount} USDT\n\nআপনার balance যোগ হয়েছে।`
      ).catch(() => {});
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
          tx.update(ref, {
            status: "rejected",
            rejectedAt: Timestamp.now(),
            rejectedBy: ctx.from.id,
          });
        });
      } catch (e) {
        if (e.message === "DONE" || e.message === "NOT_FOUND") {
          return ctx.answerCbQuery(
            e.message === "DONE" ? "⚠️ আগেই" : "❌ পাওয়া যায়নি",
            { show_alert: true }
          );
        }
        throw e;
      }
      await ctx.answerCbQuery("❌ Rejected");
      await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n❌ REJECTED`).catch(() => {});
      await dm(
        o.userId,
        `❌ <b>ডিপোজিট Rejected</b>\n\n৳${o.bdtAmount} approve হয়নি।\n\nAdmin-এর সাথে যোগাযোগ করুন।`
      ).catch(() => {});
    }, "settings")
  );

  bot.command(
    "bptest",
    adminOnly(async (ctx) => {
      if (!API_ENABLED) {
        return ctx.reply(
          "🔧 Binance Pay: MANUAL mode\n\n" +
            "Render → Environment:\n" +
            "• BINANCE_PAY_API_KEY = false\n" +
            "• BINANCE_PAY_SECRET_KEY = false\n" +
            "• BINANCE_PAY_MERCHANT_ID = false\n\n" +
            "আসল key দিলে auto mode চালু হবে।"
        );
      }
      try {
        await bpQueryOrder("TEST0000000000");
        return ctx.reply("✅ AUTO mode — API response OK");
      } catch (e) {
        const m = String(e.message || "");
        if (/ORDER_NOT_FOUND|order not found|does not exist/i.test(m)) {
          return ctx.reply("✅ AUTO mode — API ready (test order absent — এটা স্বাভাবিক)");
        }
        return ctx.reply(`❌ AUTO mode API error:\n${m}`);
      }
    }, "settings")
  );

  /* ================================================================ */
  /*  WEBHOOK                                                          */
  /* ================================================================ */
  async function handleWebhook(req, res) {
    if (!API_ENABLED) {
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("manual mode — webhook off");
    }
    try {
      const rawBody = await readRawBody(req);
      if (!verifyWebhook(req.headers, rawBody)) {
        res.writeHead(401);
        return res.end("bad signature");
      }
      const payload = JSON.parse(rawBody);
      const bizType = payload.bizType;
      const bizStatus = payload.bizStatus;

      if (bizType === "PAY" && bizStatus === "PAY_SUCCESS") {
        const d2 = payload.data || {};
        const prepayId = d2.prepayId;
        const mtno = d2.merchantTradeNo;
        if (prepayId) {
          const ref = db.collection("binancepay_orders").doc(prepayId);
          await db.runTransaction(async (tx) => {
            const s = await tx.get(ref);
            if (!s.exists) return;
            const o = s.data();
            if (o.status !== "pending") return; // idempotent
            const uref = userRef(o.userId);
            const us = await tx.get(uref);
            if (!us.exists) return;
            const cur = Number(us.get("balance")) || 0;
            tx.update(uref, { balance: round2(cur + Number(o.bdtAmount)) });
            tx.update(ref, {
              status: "completed",
              completedAt: Timestamp.now(),
              binanceTxnId: d2.transactionId || null,
            });
          });
          const o2 = (await ref.get()).data();
          if (o2?.status === "completed") {
            await dm(
              o2.userId,
              `✅ <b>ডিপোজিট সফল!</b>\n\n💰 ৳${o2.bdtAmount}\n🪙 ${o2.usdtAmount} USDT\n\nBalance যোগ হয়েছে।`
            ).catch(() => {});
          }
        } else if (mtno) {
          // Fallback: merchantTradeNo দিয়ে খোঁজা
          const snap = await db
            .collection("binancepay_orders")
            .where("merchantTradeNo", "==", mtno)
            .limit(1)
            .get();
          if (!snap.empty) {
            const doc = snap.docs[0];
            const o = doc.data();
            if (o.status === "pending") {
              await db.runTransaction(async (tx) => {
                const ref = doc.ref;
                const s = await tx.get(ref);
                if (!s.exists || s.data().status !== "pending") return;
                const uref = userRef(o.userId);
                const us = await tx.get(uref);
                if (!us.exists) return;
                const cur = Number(us.get("balance")) || 0;
                tx.update(uref, { balance: round2(cur + Number(o.bdtAmount)) });
                tx.update(ref, {
                  status: "completed",
                  completedAt: Timestamp.now(),
                  binanceTxnId: d2.transactionId || null,
                });
              });
            }
          }
        }
      }

      // Payout failure webhook — refund
      if (bizType === "PAYOUT" && (bizStatus === "PAYOUT_FAILED" || bizStatus === "PAYOUT_FAIL")) {
        const d2 = payload.data || {};
        const reqId = d2.requestId;
        if (reqId) {
          const pref = db.collection("binancepay_payouts").doc(reqId);
          const ps = await pref.get();
          if (ps.exists) {
            const p = ps.data();
            if (p.status === "completed") {
              await db.runTransaction(async (tx) => {
                const ps2 = await tx.get(pref);
                if (!ps2.exists || ps2.data().status !== "completed") return;
                const uref = userRef(p.userId);
                const us = await tx.get(uref);
                if (!us.exists) return;
                const cur = Number(us.get("balance")) || 0;
                tx.update(uref, { balance: round2(cur + Number(p.bdtAmount)) });
                tx.update(pref, {
                  status: "failed",
                  failedAt: Timestamp.now(),
                  failReason: d2.errorMessage || "PAYOUT_FAILED",
                });
              });
              await dm(
                p.userId,
                `❌ <b>Withdraw ব্যর্থ হয়েছে</b>\n\n৳${p.bdtAmount} আপনার balance-এ ফেরত দেওয়া হয়েছে।\n\nAdmin-এর সাথে যোগাযোগ করুন।`
              ).catch(() => {});
            }
          }
        }
      }

      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("ok");
    } catch (e) {
      console.error("BP webhook:", e.message);
      res.writeHead(500);
      return res.end("err");
    }
  }

  /* ================================================================ */
  /*  TEXT INPUT HANDLER (sessions)                                    */
  /* ================================================================ */
  async function handleText(ctx, s, text) {
    if (!s || !s.action) return false;

    // 🪙 Admin: receive UID সেট
    if (s.action === "bp_admin_uid") {
      if (!(await can(ctx.from.id, "settings"))) {
        await clearSession(ctx.from.id);
        return true;
      }
      const uid = String(text).replace(/[^\d]/g, "");
      if (uid.length < 6 || uid.length > 20) {
        await ctx.reply("⚠️ সঠিক Binance UID দিন (৬-২০ সংখ্যা)।");
        return true;
      }
      await setBpCfg({ receiveUid: uid });
      await clearSession(ctx.from.id);
      await ctx.reply(
        `🟢 Admin receive UID সেট: <code>${uid}</code>\n\n` +
          `এখন ইউজাররা এই UID-তে deposit করতে পারবে।`,
        {
          parse_mode: "HTML",
          reply_markup: Markup.inlineKeyboard([[ib("⬅️ Binance Wallet", "bp_admin_home", "primary")]]).reply_markup,
        }
      );
      return true;
    }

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

    if (s.action === "bp_wd_amt") {
      const n = Number(String(text).replace(/[^\d.]/g, ""));
      if (!Number.isFinite(n) || n <= 0) {
        await ctx.reply("⚠️ সঠিক পরিমাণ দিন।");
        return true;
      }
      await handleWithdrawAmount(ctx, n, s);
      return true;
    }

    return false;
  }

  /* ================================================================ */
  return {
    API_ENABLED,
    openHub,
    openDeposit,
    openWithdraw,
    handleWebhook,
    handleText,
  };
}
