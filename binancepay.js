/*
 ============================================================================
  binancepay.js — 🪙 Binance Pay (Manual + Auto)
  Design: Professional · Clean · Consistent
  Entry points:
    - openDeposit(ctx)   ← Shop থেকে call হবে (deposit only)
    - openWithdrawSetup(ctx) ← Withdraw → Binance থেকে call হবে (UID setup)
    - openHistory(ctx)   ← history button
 ============================================================================
*/
import crypto from "crypto";
import axios from "axios";

const BP_BASE = "https://bpay.binanceapi.com";
const SEP = "━━━━━━━━━━━━━━━━━━━━━━";
const SEP_THIN = "┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄";

export function createBinancePay(d) {
  const {
    bot, db, Markup, ib, edit, screen, esc, tk, tkd, can, adminCb, adminOnly,
    Timestamp, setSession, clearSession, getSession, safe, round2,
    userRef, getUser, needUser, dm, getWdConfig,
  } = d;

  /* ═══════════════════════════════════════════════════════════ */
  /*  ENV DETECTION                                             */
  /* ═══════════════════════════════════════════════════════════ */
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

  const modeBadge = API_ENABLED ? "🟢 Auto" : "🔧 Manual";

  /* ═══════════════════════════════════════════════════════════ */
  /*  API HELPERS                                               */
  /* ═══════════════════════════════════════════════════════════ */
  function bpHeaders(bodyStr) {
    const ts = Date.now().toString();
    const nonce = crypto.randomBytes(16).toString("hex").toUpperCase();
    const payload = `${ts}\n${nonce}\n${bodyStr}\n`;
    const sig = crypto.createHmac("sha512", SECRET_KEY).update(payload).digest("hex").toUpperCase();
    return {
      "Content-Type": "application/json",
      "BinancePay-Timestamp": ts,
      "BinancePay-Nonce": nonce,
      "BinancePay-Certificate-SN": API_KEY,
      "BinancePay-Signature": sig,
    };
  }

  async function bpApi(path, body) {
    if (!API_ENABLED) throw new Error("Binance Pay API configured নয়");
    const bodyStr = JSON.stringify(body || {});
    const res = await axios.post(`${BP_BASE}${path}`, bodyStr, {
      headers: bpHeaders(bodyStr),
      timeout: 30000,
    });
    const r = res.data;
    if (r?.status !== "SUCCESS") {
      throw new Error(`Binance Pay: ${r?.code || "?"} ${r?.errorMessage || r?.status}`);
    }
    return r.data;
  }

  const bpCreateOrder = (mtno, amt, desc) =>
    bpApi("/binancepay/openapi/v3/order", {
      env: { terminalType: "APP" },
      merchantTradeNo: mtno,
      orderAmount: Number(amt),
      currency: "USDT",
      description: String(desc || "ADQ Deposit"),
      goods: { goodsType: "02", goodsCategory: "Z000", referenceGoodsId: "DEPOSIT", goodsName: "ADQ Deposit" },
    });

  const bpQueryOrder = async (mtno) => {
    try {
      return await bpApi("/binancepay/openapi/v3/order/query", { merchantTradeNo: mtno });
    } catch (e) {
      return { _error: e.message };
    }
  };

  const bpPayout = (reqId, amt, uid) =>
    bpApi("/binancepay/openapi/payout/transfer", {
      requestId: reqId,
      batchTransfer: false,
      transferDetailList: [
        { coin: "USDT", amount: Number(amt), receiver: { type: "BINANCE_ID", value: String(uid) } },
      ],
    });

  /* ═══════════════════════════════════════════════════════════ */
  /*  CONFIG                                                    */
  /* ═══════════════════════════════════════════════════════════ */
  const getBpCfg = async () => {
    try {
      const s = await db.collection("settings").doc("binance_config").get();
      return s.exists ? s.data() : {};
    } catch { return {}; }
  };
  const setBpCfg = (data) => db.collection("settings").doc("binance_config").set(data, { merge: true });
  const getReceiveUid = async () => String((await getBpCfg()).receiveUid || "").trim();

  /* ═══════════════════════════════════════════════════════════ */
  /*  UI: DEPOSIT (Shop থেকে call)                              */
  /* ═══════════════════════════════════════════════════════════ */
  async function openDeposit(ctx) {
    const u = await needUser(ctx);
    if (!u) return;

    // UID নেই — সেট করতে বলি
    if (!u.binanceUid) {
      await setSession(ctx.from.id, { action: "bp_uid", then: "deposit" });
      return ctx.reply(
        `╭───「 🪙 <b>Binance Deposit</b> 」\n│\n` +
          `│  📱 প্রথমে আপনার Binance UID দিন\n` +
          `│  ⚙️ Mode: <b>${modeBadge}</b>\n` +
          `│\n` +
          `│  <b>UID কোথায় পাবেন:</b>\n` +
          `│  Binance App → Wallet → Deposit\n` +
          `│  → USDT → Binance ID\n` +
          `│\n` +
          `│  📝 ৬–২০ সংখ্যার UID\n` +
          `│  💡 উদাহরণ: <code>501234567</code>\n` +
          `╰──────────────────────────\n\n` +
          `❌ বাতিল: /menu`,
        { parse_mode: "HTML" }
      );
    }

    // Admin receive UID check (manual mode)
    if (!API_ENABLED) {
      const adminUid = await getReceiveUid();
      if (!adminUid) {
        return ctx.reply(
          `╭───「 ⚠️ <b>Deposit এখনো চালু নয়</b> 」\n│\n` +
            `│  Admin এখনো Binance receive\n` +
            `│  UID সেট করেনি।\n` +
            `│\n` +
            `│  🙏 পরে আবার চেষ্টা করুন।\n` +
            `╰──────────────────────────\n`,
          { parse_mode: "HTML" }
        );
      }
    }

    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;
    const minBdt = 100;

    await setSession(ctx.from.id, { action: "bp_dep_amt", usdtRate: r });

    const adminUid = !API_ENABLED ? await getReceiveUid() : null;
    const info = API_ENABLED
      ? `│  💳 Binance Pay checkout-এ\n│     পেমেন্ট হবে\n│\n│  ✅ পেমেন্ট হলে balance\n│     <b>স্বয়ংক্রিয়</b> যোগ হবে`
      : `│  📥 <b>Admin Binance UID:</b>\n│  <code>${esc(adminUid)}</code>\n│\n│  👉 উপরের UID-তে USDT পাঠান\n│  📤 তারপর BDT পরিমাণ লিখুন\n│\n│  🟡 Admin approve করলে\n│     balance যোগ হবে`;

    return ctx.reply(
      `╭───「 💰 <b>Binance Deposit</b> 」\n` +
        `│\n` +
        `│  🪙 UID: <code>${esc(u.binanceUid)}</code>\n` +
        `│  💱 Rate: <b>1 USDT = ৳${r}</b>\n` +
        `│  📉 Minimum: ৳${minBdt}\n` +
        `│  ⚙️ Mode: <b>${modeBadge}</b>\n` +
        `│\n` +
        info +
        `\n│\n` +
        `│  <b>কত ৳ BDT ডিপোজিট করবেন?</b>\n` +
        `│  (শুধু সংখ্যা)\n` +
        `╰──────────────────────────\n\n` +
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

    /* ─── AUTO MODE ─── */
    if (API_ENABLED) {
      const wait = await ctx.reply("⏳ <i>Binance Pay অর্ডার তৈরি হচ্ছে...</i>", { parse_mode: "HTML" });
      try {
        const mtno = `DEP${Date.now()}${String(u.id).slice(-4)}`;
        const data = await bpCreateOrder(mtno, usdt, `ADQ Deposit ৳${bdt}`);
        const prepayId = data.prepayId;
        const url = data.checkoutUrl || data.universalUrl || data.deeplink;
        if (!prepayId || !url) throw new Error("checkout URL পাওয়া যায়নি");

        await db.collection("binancepay_orders").doc(prepayId).set({
          userId: String(u.id),
          username: u.username,
          binanceUid: u.binanceUid,
          bdtAmount: bdt,
          usdtAmount: usdt,
          usdtRate: r,
          merchantTradeNo: mtno,
          prepayId,
          checkoutUrl: url,
          mode: "auto",
          status: "pending",
          createdAt: Timestamp.now(),
        });

        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `╭───「 💳 <b>Binance Pay Checkout</b> 」\n` +
            `│\n` +
            `│  💰 <b>৳${bdt}</b>  ≈  <b>${usdt} USDT</b>\n` +
            `│  💱 Rate: 1 USDT = ৳${r}\n` +
            `│\n` +
            `│  👇 নিচের লিংকে চাপ দিয়ে\n` +
            `│     Binance App-এ পেমেন্ট করুন\n` +
            `│\n` +
            `│  ⏱ অর্ডার ১৫ মিনিট সক্রিয়\n` +
            `│  ✅ পেমেন্ট হলে balance\n` +
            `│     স্বয়ংক্রিয়ভাবে যোগ হবে\n` +
            `╰──────────────────────────\n\n` +
            `🔗 <b>Checkout Link:</b>\n${url}`,
          {
            parse_mode: "HTML",
            disable_web_page_preview: false,
            reply_markup: Markup.inlineKeyboard([
              [ib("💳 Binance App-এ খুলুন", `bp_pay:${prepayId}`, "success")],
              [ib("🔄 স্ট্যাটাস চেক", `bp_check:${prepayId}`, "primary")],
              [ib("❌ বাতিল", "bp_cancel", "danger")],
            ]).reply_markup,
          }
        );
      } catch (e) {
        console.error("bp deposit auto:", e.message);
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `╭───「 ❌ <b>অর্ডার ব্যর্থ</b> 」\n│\n│  ${esc(e.message)}\n│\n│  🙏 পরে আবার চেষ্টা করুন\n╰──────────────────────────`,
          { parse_mode: "HTML" }
        );
      }
      return;
    }

    /* ─── MANUAL MODE ─── */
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
      `╭───「 ⏳ <b>ডিপোজিট অপেক্ষমাণ</b> 」\n` +
        `│\n` +
        `│  💰 ৳${bdt}  ≈  ${usdt} USDT\n` +
        `│  📱 UID: <code>${esc(u.binanceUid)}</code>\n` +
        `│  🆔 Request: <code>${ref.id.slice(0, 8)}</code>\n` +
        `│\n` +
        `│  🟡 Admin যাচাই করে approve\n` +
        `│     করলে balance যোগ হবে\n` +
        `│\n` +
        `│  ⏱ ৫–১০ মিনিট অপেক্ষা করুন\n` +
        `╰──────────────────────────\n\n` +
        `<i>জলদি না হলে admin-এর সাথে যোগাযোগ করুন।</i>`,
      { parse_mode: "HTML" }
    );
  }

  /* ═══════════════════════════════════════════════════════════ */
  /*  UI: WITHDRAW UID SETUP (Withdraw → Binance থেকে)          */
  /* ═══════════════════════════════════════════════════════════ */
  async function openWithdrawSetup(ctx) {
    const u = await needUser(ctx);
    if (!u) return;

    if (!u.binanceUid) {
      await setSession(ctx.from.id, { action: "bp_uid", then: "withdraw" });
      return ctx.reply(
        `╭───「 🪙 <b>Binance UID সেট</b> 」\n│\n` +
          `│  Withdraw করার আগে\n` +
          `│  আপনার Binance UID দিন\n` +
          `│\n` +
          `│  📝 ৬–২০ সংখ্যা\n` +
          `│  💡 <code>501234567</code>\n` +
          `╰──────────────────────────\n\n` +
          `❌ বাতিল: /menu`,
        { parse_mode: "HTML" }
      );
    }

    // UID আছে — withdrawal flow এগিয়ে যাবে
    const cfg = await getWdConfig();
    const r = cfg.usdtRate || 130;
    const minU = cfg.binanceUsdt?.minUsdt ?? 10;
    const maxU = cfg.binanceUsdt?.maxUsdt ?? 1000;
    const minBdt = Math.round(minU * r);
    const maxBdt = Math.round(maxU * r);

    if ((Number(u.balance) || 0) < minBdt) {
      return ctx.reply(
        `╭───「 ⚠️ <b>Balance কম</b> 」\n│\n` +
          `│  📉 Minimum: ${minU} USDT (≈ ৳${minBdt})\n` +
          `│  💰 আপনার আছে: <b>${tk(u.balance)}</b>\n` +
          `╰──────────────────────────`,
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
      `╭───「 🪙 <b>Binance Withdraw</b> 」\n` +
        `│\n` +
        `│  🪙 UID: <code>${esc(u.binanceUid)}</code>\n` +
        `│  💰 Balance: <b>${tk(u.balance)}</b>\n` +
        `│  💱 Rate: <b>1 USDT = ৳${r}</b>\n` +
        `│  ⚙️ Mode: <b>${modeBadge}</b>\n` +
        `│\n` +
        `│  📉 Min: <b>${minU} USDT</b> (≈ ৳${minBdt})\n` +
        `│  📈 Max: <b>${maxU} USDT</b> (≈ ৳${maxBdt})\n` +
        `│\n` +
        `│  <b>কত ৳ BDT উইথড্র করবেন?</b>\n` +
        `│  (শুধু সংখ্যা)\n` +
        `╰──────────────────────────\n\n` +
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
        `╭───「 ⚠️ <b>Minimum সীমা</b> 」\n│\n` +
          `│  📉 Minimum: ${minU} USDT ≈ ৳${Math.round(minU * r)}\n` +
          `│  📊 আপনি দিয়েছেন: ${usdt} USDT\n` +
          `╰──────────────────────────`,
        { parse_mode: "HTML" }
      );
    }
    if (usdt > maxU) {
      return ctx.reply(
        `╭───「 ⚠️ <b>Maximum সীমা</b> 」\n│\n` +
          `│  📈 Maximum: ${maxU} USDT ≈ ৳${Math.round(maxU * r)}\n` +
          `│  📊 আপনি দিয়েছেন: ${usdt} USDT\n` +
          `╰──────────────────────────`,
        { parse_mode: "HTML" }
      );
    }
    if ((Number(u.balance) || 0) < bdt) {
      return ctx.reply("⚠️ যথেষ্ট balance নেই।");
    }

    await clearSession(ctx.from.id);

    /* ─── AUTO: Payout ─── */
    if (API_ENABLED) {
      const wait = await ctx.reply("⏳ <i>Binance-এ পাঠানো হচ্ছে...</i>", { parse_mode: "HTML" });
      try {
        const reqId = `WIT${Date.now()}${String(u.id).slice(-4)}`;
        const data = await bpPayout(reqId, usdt, u.binanceUid);

        await db.runTransaction(async (tx) => {
          const uref = userRef(ctx.from.id);
          const s = await tx.get(uref);
          if (!s.exists) throw new Error("NO_USER");
          const cur = Number(s.get("balance")) || 0;
          if (cur < bdt) throw new Error("LOW_BALANCE");
          tx.update(uref, { balance: round2(cur - bdt) });
          tx.set(db.collection("binancepay_payouts").doc(reqId), {
            userId: String(u.id),
            username: u.username,
            binanceUid: u.binanceUid,
            bdtAmount: bdt,
            usdtAmount: usdt,
            usdtRate: r,
            requestId: reqId,
            status: "completed",
            binanceData: data || {},
            createdAt: Timestamp.now(),
          });
        });

        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `╭───「 ✅ <b>Withdraw সফল</b> 」\n│\n` +
            `│  💰 ৳${bdt}\n` +
            `│  🪙 ${usdt} USDT\n` +
            `│  📱 UID: <code>${esc(u.binanceUid)}</code>\n` +
            `│\n` +
            `│  ⏱ ১–৫ মিনিটে Binance App-এ\n` +
            `│     দেখতে পাবেন\n` +
            `╰──────────────────────────`,
          { parse_mode: "HTML" }
        );
      } catch (e) {
        console.error("bp withdraw auto:", e.message);
        await ctx.telegram.editMessageText(
          ctx.chat.id,
          wait.message_id,
          undefined,
          `╭───「 ❌ <b>Withdraw ব্যর্থ</b> 」\n│\n│  ${esc(e.message)}\n│\n│  🙏 আবার চেষ্টা করুন\n╰──────────────────────────`,
          { parse_mode: "HTML" }
        );
      }
      return;
    }

    /* ─── MANUAL: record ─── */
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
          source: "binance_withdraw",
          requestedAt: Timestamp.now(),
        });
      });
    } catch (e) {
      if (e.message === "LOW_BALANCE") return ctx.reply("⚠️ যথেষ্ট balance নেই।");
      throw e;
    }

    return ctx.reply(
      `╭───「 ✅ <b>Withdraw Submitted</b> 」\n│\n` +
        `│  💰 ৳${bdt}\n` +
        `│  🪙 ${usdt} USDT\n` +
        `│  📱 UID: <code>${esc(u.binanceUid)}</code>\n` +
        `│\n` +
        `│  🟡 Admin approve করার পরে\n` +
        `│     USDT পাঠানো হবে\n` +
        `╰──────────────────────────`,
      { parse_mode: "HTML" }
    );
  }

  /* ═══════════════════════════════════════════════════════════ */
  /*  UI: HISTORY                                               */
  /* ═══════════════════════════════════════════════════════════ */
  async function openHistory(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    const [depSnap, paySnap] = await Promise.all([
      db.collection("binancepay_orders").where("userId", "==", String(u.id)).limit(10).get().catch(() => ({ docs: [] })),
      db.collection("binancepay_payouts").where("userId", "==", String(u.id)).limit(10).get().catch(() => ({ docs: [] })),
    ]);

    const fmt = (o) => {
      const date = o.createdAt?.toDate?.()?.toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" }) || "—";
      const badge = (o.status === "completed" || o.status === "approved") ? "✅" : o.status === "rejected" ? "❌" : "⏳";
      return `│  ${badge} ৳${o.bdtAmount} · ${o.usdtAmount}U · ${date}`;
    };

    const depLines = depSnap.docs
      .map((x) => x.data())
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 5).map(fmt);

    const payLines = paySnap.docs
      .map((x) => x.data())
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      .slice(0, 5).map(fmt);

    return screen(
      ctx,
      `╭───「 📜 <b>Binance History</b> 」\n│\n` +
        `│  <b>📥 Deposits</b>\n${depLines.length ? depLines.join("\n") : "│  —"}\n│\n` +
        `│  <b>🪙 Withdraws</b>\n${payLines.length ? payLines.join("\n") : "│  —"}\n` +
        `╰──────────────────────────`,
      Markup.inlineKeyboard([[ib("⬅️ Back", "bp_hub_back", "primary")]])
    );
  }

  /* ═══════════════════════════════════════════════════════════ */
  /*  UID SETUP HANDLER                                         */
  /* ═══════════════════════════════════════════════════════════ */
  async function setUid(ctx, uid, then) {
    await userRef(ctx.from.id).update({
      binanceUid: uid,
      "wallets.binance.number": uid,
    });
    await clearSession(ctx.from.id);

    await ctx.reply(
      `╭───「 ✅ <b>UID সেভ হয়েছে</b> 」\n│\n` +
        `│  🪙 <code>${esc(uid)}</code>\n│\n` +
        `│  ${then === "withdraw" ? "এখন withdraw করতে পারবেন" : "এখন deposit করতে পারবেন"}\n` +
        `╰──────────────────────────`,
      { parse_mode: "HTML" }
    );

    // Flow এগিয়ে যাও
    if (then === "withdraw") {
      await openWithdrawSetup(ctx);
    } else {
      await openDeposit(ctx);
    }
  }

  /* ═══════════════════════════════════════════════════════════ */
  /*  CALLBACKS                                                 */
  /* ═══════════════════════════════════════════════════════════ */
  bot.action("bp_dep", safe(async (ctx) => { await ctx.answerCbQuery(); return openDeposit(ctx); }));
  bot.action("bp_wd", safe(async (ctx) => { await ctx.answerCbQuery(); return openWithdrawSetup(ctx); }));
  bot.action("bp_history", safe(async (ctx) => { await ctx.answerCbQuery(); return openHistory(ctx); }));

  bot.action(/^bp_pay:(.+)$/, safe(async (ctx) => {
    const snap = await db.collection("binancepay_orders").doc(ctx.match[1]).get();
    if (!snap.exists) return ctx.answerCbQuery("❌ অর্ডার পাওয়া যায়নি", { show_alert: true });
    return ctx.answerCbQuery(`🔗 ${snap.data().checkoutUrl}`, { show_alert: true });
  }));

  bot.action(/^bp_check:(.+)$/, safe(async (ctx) => {
    const snap = await db.collection("binancepay_orders").doc(ctx.match[1]).get();
    if (!snap.exists) return ctx.answerCbQuery("❌ অর্ডার পাওয়া যায়নি", { show_alert: true });
    const o = snap.data();
    if (o.status === "completed" || o.status === "approved") {
      return ctx.answerCbQuery("✅ পেমেন্ট সম্পন্ন — Balance যোগ হয়েছে", { show_alert: true });
    }
    return ctx.answerCbQuery("⏳ এখনো pending", { show_alert: true });
  }));

  bot.action("bp_cancel", safe(async (ctx) => {
    await ctx.answerCbQuery();
    await clearSession(ctx.from.id);
    return edit(ctx, "🔴 বাতিল হয়েছে।");
  }));

  /* ═══════════════════════════════════════════════════════════ */
  /*  ADMIN UI                                                  */
  /* ═══════════════════════════════════════════════════════════ */
  async function bpAdminHome(ctx) {
    const cfg = await getBpCfg();
    const adminUid = String(cfg.receiveUid || "").trim();
    let pendingCount = 0;
    try {
      const snap = await db.collection("binancepay_orders").where("status", "==", "pending").limit(50).get();
      pendingCount = snap.size;
    } catch {}

    const rows = [
      [ib(adminUid ? `✏️ Receive UID: ${adminUid}` : "📱 Receive UID সেট করুন", "bp_admin_setuid", adminUid ? "primary" : "danger")],
      [ib(`📥 Pending Deposits (${pendingCount})`, "bp_admin_pending", pendingCount > 0 ? "danger" : "primary")],
      [ib("🧪 API Mode চেক", "bp_admin_test", "success")],
      [ib("⬅️ Settings", "wl_back", "primary")],
    ];

    return screen(
      ctx,
      `╭───「 🪙 <b>Binance Wallet Admin</b> 」\n│\n` +
        `│  ⚙️ Mode: <b>${modeBadge}</b>\n` +
        `│  📱 Receive UID: <code>${esc(adminUid || "সেট নেই")}</code>\n` +
        `│  📥 Pending: <b>${pendingCount}</b>\n│\n` +
        (API_ENABLED
          ? `│  🟢 Auto mode — webhook-এ\n│     balance auto add\n`
          : `│  🔧 Manual — approve করতে হবে\n`) +
        `╰──────────────────────────`,
      Markup.inlineKeyboard(rows)
    );
  }

  bot.action("bp_admin_home", adminCb(async (ctx) => { await ctx.answerCbQuery().catch(() => {}); return bpAdminHome(ctx); }, "settings"));

  bot.action("bp_admin_setuid", adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    await setSession(ctx.from.id, { action: "bp_admin_uid" });
    return edit(
      ctx,
      `╭───「 📱 <b>Receive UID সেট</b> 」\n│\n` +
        `│  আপনার Binance UID দিন\n` +
        `│  (৬–২০ সংখ্যা)\n│\n` +
        `│  💡 <code>501234567</code>\n` +
        `│\n` +
        `│  ইউজাররা এখানে USDT পাঠাবে\n` +
        `╰──────────────────────────\n\n` +
        `❌ বাতিল: /menu`,
      Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]])
    );
  }, "settings"));

  bot.action("bp_admin_pending", adminCb(async (ctx) => {
    await ctx.answerCbQuery("⏳ লোড হচ্ছে...");
    const snap = await db.collection("binancepay_orders").where("status", "==", "pending").limit(20).get();

    if (snap.empty) {
      return edit(
        ctx,
        `╭───「 📥 <b>Pending Deposits</b> 」\n│\n│  📭 কোনো pending নেই\n╰──────────────────────────`,
        Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]])
      );
    }

    await edit(
      ctx,
      `╭───「 📥 <b>Pending Deposits</b> 」\n│\n│  মোট <b>${snap.size}</b>টি\n│  নিচে একটি একটি করে আসবে\n╰──────────────────────────`,
      Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]])
    );

    for (const doc of snap.docs.slice(0, 10)) {
      const o = doc.data();
      const kb = Markup.inlineKeyboard([
        [ib("✅ Approve", `bp_dep_ok:${doc.id}`, "success"), ib("❌ Reject", `bp_dep_no:${doc.id}`, "danger")],
      ]);
      await ctx.reply(
        `╭───「 💰 <b>Pending Deposit</b> 」\n│\n` +
          `│  👤 ${esc(o.username)}\n` +
          `│  🆔 <code>${o.userId}</code>\n` +
          `│  📱 UID: <code>${esc(o.binanceUid)}</code>\n│\n` +
          `│  💰 ৳${o.bdtAmount} ≈ ${o.usdtAmount}U\n` +
          `│  💱 Rate: ${o.usdtRate}\n` +
          `│  ⚙️ ${o.mode || "manual"}\n│\n` +
          `│  ${o.mode === "auto" ? "🟢 webhook auto" : "🟡 verify করে approve করুন"}\n` +
          `╰──────────────────────────`,
        { parse_mode: "HTML", reply_markup: kb.reply_markup }
      );
    }
  }, "settings"));

  bot.action("bp_admin_test", adminCb(async (ctx) => {
    await ctx.answerCbQuery();
    const back = Markup.inlineKeyboard([[ib("⬅️ Back", "bp_admin_home", "primary")]]);
    if (!API_ENABLED) {
      return edit(
        ctx,
        `╭───「 🧪 <b>API Mode</b> 」\n│\n│  🔧 <b>MANUAL</b>\n│\n│  Render Environment:\n│  • BINANCE_PAY_API_KEY = false\n│  • BINANCE_PAY_SECRET_KEY = false\n│  • BINANCE_PAY_MERCHANT_ID = false\n│\n│  আসল key দিলে AUTO চালু হবে\n╰──────────────────────────`,
        back
      );
    }
    try {
      await bpQueryOrder("TEST0000000000");
      return edit(ctx, `╭───「 🧪 API Mode 」\n│\n│  ✅ <b>AUTO mode</b>\n│  API response OK\n╰──────────────────────────`, back);
    } catch (e) {
      const m = String(e.message || "");
      if (/ORDER_NOT_FOUND|order not found|does not exist/i.test(m)) {
        return edit(ctx, `╭───「 🧪 API Mode 」\n│\n│  ✅ <b>AUTO mode</b>\n│  API ready (test order absent)\n╰──────────────────────────`, back);
      }
      return edit(ctx, `╭───「 🧪 API Mode 」\n│\n│  ❌ Error: ${esc(m)}\n╰──────────────────────────`, back);
    }
  }, "settings"));

  /* ═══════════════════════════════════════════════════════════ */
  /*  DEPOSIT APPROVAL                                          */
  /* ═══════════════════════════════════════════════════════════ */
  bot.action(/^bp_dep_ok:(.+)$/, adminCb(async (ctx) => {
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
        return ctx.answerCbQuery(e.message === "DONE" ? "⚠️ আগেই" : "❌ পাওয়া যায়নি", { show_alert: true });
      }
      throw e;
    }
    await ctx.answerCbQuery("✅ Approved");
    await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n✅ <b>APPROVED</b>`, { parse_mode: "HTML" }).catch(() => {});
    await dm(o.userId, `╭───「 ✅ <b>ডিপোজিট Approved</b> 」\n│\n│  💰 ৳${o.bdtAmount}\n│  🪙 ${o.usdtAmount} USDT\n│\n│  Balance যোগ হয়েছে ✅\n╰──────────────────────────`).catch(() => {});
  }, "settings"));

  bot.action(/^bp_dep_no:(.+)$/, adminCb(async (ctx) => {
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
    await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n❌ <b>REJECTED</b>`, { parse_mode: "HTML" }).catch(() => {});
    await dm(o.userId, `╭───「 ❌ <b>ডিপোজিট Rejected</b> 」\n│\n│  ৳${o.bdtAmount} approve হয়নি\n│\n│  Admin-এর সাথে যোগাযোগ করুন\n╰──────────────────────────`).catch(() => {});
  }, "settings"));

  /* ═══════════════════════════════════════════════════════════ */
  /*  WEBHOOK                                                   */
  /* ═══════════════════════════════════════════════════════════ */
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
      const expected = crypto.createHmac("sha512", WEBHOOK_SECRET).update(payload).digest("hex").toUpperCase();
      return expected.length === sig.length ? crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig)) : expected === sig;
    } catch { return false; }
  }

  async function handleWebhook(req, res) {
    if (!API_ENABLED) { res.writeHead(200); return res.end("manual mode"); }
    try {
      const rawBody = await readRawBody(req);
      if (!verifyWebhook(req.headers, rawBody)) { res.writeHead(401); return res.end("bad sig"); }
      const payload = JSON.parse(rawBody);

      if (payload.bizType === "PAY" && payload.bizStatus === "PAY_SUCCESS") {
        const d2 = payload.data || {};
        const prepayId = d2.prepayId;
        const mtno = d2.merchantTradeNo;
        let ref = prepayId ? db.collection("binancepay_orders").doc(prepayId) : null;
        if (!ref && mtno) {
          const snap = await db.collection("binancepay_orders").where("merchantTradeNo", "==", mtno).limit(1).get();
          if (!snap.empty) ref = snap.docs[0].ref;
        }
        if (ref) {
          let creditedUser = null;
          await db.runTransaction(async (tx) => {
            const s = await tx.get(ref);
            if (!s.exists) return;
            const o = s.data();
            if (o.status !== "pending") return;
            const uref = userRef(o.userId);
            const us = await tx.get(uref);
            if (!us.exists) return;
            const cur = Number(us.get("balance")) || 0;
            tx.update(uref, { balance: round2(cur + Number(o.bdtAmount)) });
            tx.update(ref, { status: "completed", completedAt: Timestamp.now(), binanceTxnId: d2.transactionId || null });
            creditedUser = o;
          });
          if (creditedUser) {
            await dm(creditedUser.userId, `╭───「 ✅ <b>ডিপোজিট সফল</b> 」\n│\n│  💰 ৳${creditedUser.bdtAmount}\n│  🪙 ${creditedUser.usdtAmount} USDT\n│\n│  Balance যোগ হয়েছে ✅\n╰──────────────────────────`).catch(() => {});
          }
        }
      }

      if (payload.bizType === "PAYOUT" && /PAYOUT_FAIL/i.test(payload.bizStatus || "")) {
        const d2 = payload.data || {};
        const reqId = d2.requestId;
        if (reqId) {
          const pref = db.collection("binancepay_payouts").doc(reqId);
          let refunded = null;
          await db.runTransaction(async (tx) => {
            const ps = await tx.get(pref);
            if (!ps.exists) return;
            const p = ps.data();
            if (p.status !== "completed") return;
            const uref = userRef(p.userId);
            const us = await tx.get(uref);
            if (!us.exists) return;
            const cur = Number(us.get("balance")) || 0;
            tx.update(uref, { balance: round2(cur + Number(p.bdtAmount)) });
            tx.update(pref, { status: "failed", failedAt: Timestamp.now() });
            refunded = p;
          });
          if (refunded) {
            await dm(refunded.userId, `╭───「 ❌ <b>Withdraw ব্যর্থ</b> 」\n│\n│  ৳${refunded.bdtAmount} ফেরত দেওয়া হয়েছে\n│\n│  Admin-এর সাথে যোগাযোগ করুন\n╰──────────────────────────`).catch(() => {});
          }
        }
      }

      res.writeHead(200); return res.end("ok");
    } catch (e) {
      console.error("BP webhook:", e.message);
      res.writeHead(500); return res.end("err");
    }
  }

  /* ═══════════════════════════════════════════════════════════ */
  /*  TEXT HANDLER                                              */
  /* ═══════════════════════════════════════════════════════════ */
  async function handleText(ctx, s, text) {
    if (!s || !s.action) return false;

    if (s.action === "bp_uid") {
      const uid = String(text).replace(/[^\d]/g, "");
      if (uid.length < 6 || uid.length > 20) {
        await ctx.reply("⚠️ সঠিক Binance UID দিন (৬–২০ সংখ্যা)।");
        return true;
      }
      await setUid(ctx, uid, s.then || "deposit");
      return true;
    }

    if (s.action === "bp_admin_uid") {
      if (!(await can(ctx.from.id, "settings"))) { await clearSession(ctx.from.id); return true; }
      const uid = String(text).replace(/[^\d]/g, "");
      if (uid.length < 6 || uid.length > 20) {
        await ctx.reply("⚠️ সঠিক Binance UID দিন (৬–২০ সংখ্যা)।");
        return true;
      }
      await setBpCfg({ receiveUid: uid });
      await clearSession(ctx.from.id);
      await ctx.reply(
        `╭───「 ✅ <b>Receive UID সেট</b> 」\n│\n│  📱 <code>${uid}</code>\n│\n│  ইউজাররা এখানে deposit করবে\n╰──────────────────────────`,
        {
          parse_mode: "HTML",
          reply_markup: Markup.inlineKeyboard([[ib("⬅️ Binance Wallet", "bp_admin_home", "primary")]]).reply_markup,
        }
      );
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

  return {
    API_ENABLED,
    openDeposit,
    openWithdrawSetup,
    openHistory,
    handleWebhook,
    handleText,
  };
}
