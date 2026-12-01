/*
 ============================================================================
  shop.js — 🛍 ADQ-SHOP
   • ইউজার: Category → Product → Quantity → Purchase → Excel ফাইল পাবে
   • Shop Balance, Deposit (bKash/Nagad/Rocket/Binance USDT), Balance Transfer
   • Admin: Category/Product/Stock (Excel আপলোড), Deposit approve, Settings
   Stock: Excel-এর প্রতিটি row = ১টা item (Column A, Column B)
 ============================================================================
*/
import { NT } from "./i18n.js";

const CHUNK = 500; // এক ডকুমেন্টে সর্বোচ্চ কতটা row (Firestore ১MB সীমার নিচে)
const MAX_BUY = 1000;
const MAX_UPLOAD = 5 * 1024 * 1024;

export function createShop(d) {
  const {
    bot, db, FieldValue, Timestamp, Markup, ib, kbx, edit, screen, esc, tk, tkd, usdt, rate, round2, bn2en,
    userRef, getUser, needUser, can, adminCb, setSession, clearSession, safe, hd, fmtDate,
    dm, ExcelJS, XLSX, downloadTg, extOf,
  } = d;

  const BAL = {
    task: { field: "balance", name: "💰 Task Balance" },
    otp: { field: "otpBalance", name: "📱 OTP Balance" },
    shop: { field: "shopBalance", name: "🛍 Shop Balance" },
  };
  const METHOD_NAME = { bkash: "bKash", nagad: "Nagad", rocket: "Rocket", binance: "Binance (USDT)" };
  const back = (cb, label = "⬅️ Back") => [ib(label, cb, "primary")];
  const kb = (rows) => Markup.inlineKeyboard(rows);
  const ans = (ctx, t) => ctx.answerCbQuery(t).catch(() => {});

  /* ---------------- config ---------------- */
  const cfgRef = db.collection("settings").doc("shop_config");
  let cc = { at: 0, v: null };
  async function getCfg(force = false) {
    if (!force && cc.v && Date.now() - cc.at < 15000) return cc.v;
    const s = await cfgRef.get();
    const x = s.exists ? s.data() : {};
    const v = {
      shopEnabled: x.shopEnabled !== false,
      depositEnabled: x.depositEnabled !== false,
      transferEnabled: x.transferEnabled !== false,
      minDeposit: Number(x.minDeposit ?? 50),
      minTransfer: Number(x.minTransfer ?? 10),
      nums: { bkash: "", nagad: "", rocket: "", binance: "", ...(x.nums || {}) },
      fees: x.fees || {},
    };
    cc = { at: Date.now(), v };
    return v;
  }
  const saveCfg = async (patch) => { await cfgRef.set(patch, { merge: true }); cc.at = 0; };

  const slug = (t) => String(t || "file").replace(/\s+/g, "_").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30) || "file";
  const stamp = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Dhaka" }).replace(" ", "_").replace(/:/g, "").slice(0, 15);

  async function sheet(lines) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "ADQ-SHOP";
    const ws = wb.addWorksheet("Items");
    lines.forEach((l) => ws.addRow(String(l).split("\t")));
    ws.getColumn(1).width = 45;
    ws.getColumn(2).width = 45;
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /* ================================================================ */
  /*  USER: HOME                                                       */
  /* ================================================================ */
  async function homeText(u) {
    return (
      `${hd("🛍", "ADQ-SHOP")}\n🛍 Shop Balance: <b>${tkd(u.shopBalance)}</b>\n\n` +
      `<blockquote>🛒 Products — প্রোডাক্ট কিনুন\n💳 Deposit — Shop Balance যোগ করুন\n🔄 Transfer — Task / OTP / Shop ব্যালেন্সের মধ্যে পাঠান\n📦 My Orders — আগের কেনা ফাইল আবার নামান</blockquote>`
    );
  }
  const homeKb = () => kb([
    [ib("🛒 Products", "sh_cats", "success"), ib("💳 Deposit", "sh_dep", "primary")],
    [ib("🔄 Transfer", "sh_tr", "primary"), ib("📦 My Orders", "sh_o", "primary")],
  ]);
  async function open(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    await clearSession(ctx.from.id);
    return screen(ctx, await homeText(u), homeKb());
  }
  bot.action("sh_home", safe(async (ctx) => { await ans(ctx); return open(ctx); }));

  /* ================================================================ */
  /*  USER: PRODUCTS                                                   */
  /* ================================================================ */
  bot.action("sh_cats", safe(async (ctx) => {
    await ans(ctx);
    if (!(await needUser(ctx))) return;
    const cfg = await getCfg();
    if (!cfg.shopEnabled) return screen(ctx, "🔴 Shop এখন বন্ধ আছে।", kb([back("sh_home", "⬅️ Shop")]));
    const snap = await db.collection("shop_categories").where("active", "==", true).get();
    const cats = snap.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    if (!cats.length) return screen(ctx, "📭 এখনো কোনো প্রোডাক্ট নেই।", kb([back("sh_home", "⬅️ Shop")]));
    const btns = cats.slice(0, 40).map((c) => ib(`${NT}🗂 ${String(c.name).slice(0, 24)}`, `sh_c:${c.id}`, "primary"));
    const rows = [];
    for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
    rows.push(back("sh_home", "⬅️ Shop"));
    return screen(ctx, `${hd("🛒", "Items")}\nযেটা কিনতে চান সেটা বেছে নিন:`, kb(rows));
  }));

  bot.action(/^sh_c:(.+)$/, safe(async (ctx) => {
    await ans(ctx);
    const cid = ctx.match[1];
    const cs = await db.collection("shop_categories").doc(cid).get();
    if (!cs.exists || cs.data().active === false) return screen(ctx, "❌ পাওয়া যায়নি।", kb([back("sh_cats")]));
    const snap = await db.collection("shop_products").where("catId", "==", cid).get();
    const prods = snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((p) => p.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const rows = prods.slice(0, 40).map((p) => [ib(`${NT}${p.stock > 0 ? "🟢" : "❌"} ${String(p.name).slice(0, 22)} · ৳${p.price} · 📦${p.stock || 0}`, `sh_p:${p.id}`, p.stock > 0 ? "success" : "danger")]);
    rows.push(back("sh_cats"));
    return screen(ctx, `${hd("🗂", esc(cs.data().name))}\n${prods.length ? "প্রোডাক্ট বেছে নিন (📦 = স্টক):" : "📭 এই আইটেমে এখন কোনো প্রোডাক্ট নেই।"}`, kb(rows));
  }));

  const prodText = (p, u) =>
    `${hd("🛍", esc(p.name))}\n💰 দাম (প্রতিটি): <b>${tkd(p.price)}</b>\n📦 Stock: <b>${p.stock || 0}</b>\n\n🛍 আপনার Shop Balance: <b>${tkd(u.shopBalance)}</b>`;

  bot.action(/^sh_p:(.+)$/, safe(async (ctx) => {
    await ans(ctx);
    const u = await needUser(ctx);
    if (!u) return;
    const s = await db.collection("shop_products").doc(ctx.match[1]).get();
    if (!s.exists || s.data().active === false) return screen(ctx, "❌ প্রোডাক্ট পাওয়া যায়নি।", kb([back("sh_cats")]));
    const p = { id: s.id, ...s.data() };
    const rows = [];
    if (p.stock > 0) rows.push([ib("🛒 Purchase", `sh_q:${p.id}`, "success")]);
    else rows.push([ib("❌ Stock শেষ", "sh_noop", "danger")]);
    rows.push(back(`sh_c:${p.catId}`));
    return screen(ctx, prodText(p, u), kb(rows));
  }));
  bot.action("sh_noop", safe(async (ctx) => ans(ctx, "Stock নেই")));

  bot.action(/^sh_q:(.+)$/, safe(async (ctx) => {
    await ans(ctx);
    const u = await needUser(ctx);
    if (!u) return;
    const s = await db.collection("shop_products").doc(ctx.match[1]).get();
    if (!s.exists || s.data().active === false) return screen(ctx, "❌ প্রোডাক্ট পাওয়া যায়নি।", kb([back("sh_cats")]));
    const p = { id: s.id, ...s.data() };
    const max = Math.min(p.stock || 0, MAX_BUY);
    const opts = [1, 5, 10, 25, 50, 100].filter((n) => n <= max);
    const btns = opts.map((n) => ib(`${n}`, `sh_k:${p.id}:${n}`, "primary"));
    const rows = [];
    for (let i = 0; i < btns.length; i += 3) rows.push(btns.slice(i, i + 3));
    rows.push([ib("✏️ নিজে লিখুন", `sh_cq:${p.id}`, "success")]);
    rows.push(back(`sh_p:${p.id}`));
    return screen(ctx, `${prodText(p, u)}\n\n<b>কতগুলো কিনবেন?</b>`, kb(rows));
  }));

  bot.action(/^sh_cq:(.+)$/, safe(async (ctx) => {
    await ans(ctx);
    await setSession(ctx.from.id, { action: "shop_qty", pid: ctx.match[1] });
    return ctx.reply("✏️ কতগুলো কিনবেন? (শুধু সংখ্যা)\nবাতিল: /menu");
  }));

  async function confirmScreen(ctx, pid, qty) {
    const u = await needUser(ctx);
    if (!u) return;
    const s = await db.collection("shop_products").doc(pid).get();
    if (!s.exists || s.data().active === false) return screen(ctx, "❌ প্রোডাক্ট পাওয়া যায়নি।", kb([back("sh_cats")]));
    const p = { id: s.id, ...s.data() };
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BUY) return screen(ctx, `⚠️ ১ থেকে ${MAX_BUY}-এর মধ্যে সংখ্যা দিন।`, kb([back(`sh_q:${pid}`)]));
    if (qty > (p.stock || 0)) return screen(ctx, `⚠️ এত স্টক নেই। আছে: <b>${p.stock || 0}</b>`, kb([back(`sh_q:${pid}`)]));
    const total = round2(qty * Number(p.price));
    const bal = Number(u.shopBalance) || 0;
    const rows = [];
    let note = "";
    if (bal < total) {
      note = `\n\n🔴 ব্যালেন্স কম! আরও <b>${tk(round2(total - bal))}</b> লাগবে।\n💡 Deposit করুন অথবা Task/OTP ব্যালেন্স থেকে Transfer করুন।`;
      rows.push([ib("💳 Deposit", "sh_dep", "success"), ib("🔄 Transfer", "sh_tr", "primary")]);
    } else rows.push([ib("✅ Confirm Purchase", `sh_ok:${pid}:${qty}`, "success")]);
    rows.push(back(`sh_q:${pid}`));
    return screen(ctx,
      `${hd("🧾", "Order Confirm")}\n🛍 <b>${esc(p.name)}</b>\n🔢 পরিমাণ: <b>${qty}</b>\n💰 মোট: <b>${tkd(total)}</b>\n\n🛍 ব্যালেন্স: ${tk(bal)} ➜ <b>${tk(round2(bal - total))}</b>${note}`, kb(rows));
  }
  bot.action(/^sh_k:([^:]+):(\d+)$/, safe(async (ctx) => { await ans(ctx); return confirmScreen(ctx, ctx.match[1], Number(ctx.match[2])); }));

  // ---- আসল কেনা (transaction) ----
  async function buy(uid, user, pid, qty) {
    const pref = db.collection("shop_products").doc(pid);
    const uref = userRef(uid);
    return db.runTransaction(async (tx) => {
      const [ps, us] = await Promise.all([tx.get(pref), tx.get(uref)]);
      if (!ps.exists || ps.data().active === false) throw new Error("NO_PRODUCT");
      if (!us.exists) throw new Error("NO_USER");
      const p = ps.data();
      if ((p.stock || 0) < qty) throw new Error("NO_STOCK");
      const total = round2(qty * Number(p.price));
      const bal = Number(us.get("shopBalance")) || 0;
      if (bal < total) throw new Error("LOW_BALANCE");

      let need = qty, i = p.head || 0;
      const taken = [], touched = [];
      while (need > 0 && i < (p.chunks || 0)) {
        const ref = db.collection("shop_stock").doc(`${pid}__${i}`);
        const cs = await tx.get(ref);
        const rows = cs.exists ? cs.data().rows || [] : [];
        const use = rows.slice(0, need);
        taken.push(...use);
        need -= use.length;
        touched.push({ i, ref, remain: rows.slice(use.length) });
        i++;
      }
      if (need > 0) throw new Error("NO_STOCK");
      let newHead = i;
      for (const t of touched) {
        if (t.remain.length) { tx.update(t.ref, { rows: t.remain }); if (t.i < newHead) newHead = t.i; }
        else tx.delete(t.ref);
      }
      tx.update(pref, { stock: FieldValue.increment(-qty), sold: FieldValue.increment(qty), head: newHead });
      tx.update(uref, { shopBalance: round2(bal - total) });
      const oref = db.collection("shop_orders").doc();
      tx.set(oref, {
        userId: String(uid), username: user.username || "", productId: pid, productName: p.name, catId: p.catId || "",
        qty, unit: Number(p.price), total, data: taken.join("\n"), at: Timestamp.now(),
      });
      return { oid: oref.id, name: p.name, total, lines: taken, left: round2(bal - total) };
    });
  }

  bot.action(/^sh_ok:([^:]+):(\d+)$/, safe(async (ctx) => {
    const u = await needUser(ctx);
    if (!u) return;
    const [, pid, q] = ctx.match;
    const qty = Number(q);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BUY) return ans(ctx, "⚠️");
    const cfg = await getCfg();
    if (!cfg.shopEnabled) return ans(ctx, "🔴 Shop বন্ধ");
    await ans(ctx, "⏳");
    let r;
    try { r = await buy(ctx.from.id, u, pid, qty); }
    catch (e) {
      const m = { NO_STOCK: "⚠️ স্টক শেষ বা কম।", LOW_BALANCE: "🔴 Shop Balance কম।", NO_PRODUCT: "❌ প্রোডাক্ট নেই।", NO_USER: "⚠️ /start দিন।" }[e.message];
      if (m) return screen(ctx, m, kb([back("sh_cats", "⬅️ Items")]));
      throw e;
    }
    await screen(ctx, `${hd("✅", "Purchase সফল!")}\n🛍 <b>${esc(r.name)}</b> × ${qty}\n💰 কাটা হয়েছে: ${tk(r.total)}\n🛍 নতুন ব্যালেন্স: <b>${tkd(r.left)}</b>\n\n📎 ফাইল পাঠানো হচ্ছে…`, kb([back("sh_home", "⬅️ Shop")]));
    await sendOrderFile(ctx.from.id, r.name, r.lines, qty, r.oid);
  }));

  async function sendOrderFile(chatId, name, lines, qty, oid) {
    const fname = `${slug(name)}_${qty}pcs_${stamp()}.xlsx`;
    const cap = `✅ <b>${esc(name)}</b> × ${qty}\n📦 অর্ডার: <code>${oid}</code>\n\n<i>ফাইলটি সংরক্ষণ করুন। হারালে 📦 My Orders থেকে আবার নামাতে পারবেন।</i>`;
    let buf = null;
    try { buf = await sheet(lines); }
    catch (e) { console.error("sendOrderFile sheet:", e.message); }
    // ১) Excel ফাইল (ক্যাপশনসহ) ২) ক্যাপশন ছাড়া — একটা কাজ না করলে পরেরটা
    if (buf) {
      for (const extra of [{ caption: cap, parse_mode: "HTML" }, {}]) {
        try {
          await bot.telegram.sendDocument(chatId, { source: buf, filename: fname }, extra);
          return true;
        } catch (e) {
          console.error("sendOrderFile doc:", e.response?.description || e.description || e.message);
        }
      }
    }
    // ৩) শেষ ভরসা: লেখা আকারে পাঠানো — ইউজার যেন কেনা জিনিস অবশ্যই পায়
    try {
      let chunk = "";
      const flush = async () => { if (chunk) { await bot.telegram.sendMessage(chatId, `<pre>${esc(chunk)}</pre>`, { parse_mode: "HTML" }); chunk = ""; } };
      for (const l of lines) {
        if ((chunk + l + "\n").length > 3500) await flush();
        chunk += l + "\n";
      }
      await flush();
      await dm(chatId, `✅ <b>${esc(name)}</b> × ${qty} — ফাইল পাঠানো যায়নি, তাই ওপরে লেখা আকারে দেওয়া হলো।\n📦 অর্ডার: <code>${oid}</code>`);
      return true;
    } catch (e) {
      console.error("sendOrderFile text:", e.response?.description || e.message);
    }
    await dm(chatId, "⚠️ ফাইল পাঠাতে সমস্যা হয়েছে। 🛍 Shop → 📦 My Orders থেকে আবার নামান।");
    return false;
  }

  bot.action("sh_o", safe(async (ctx) => {
    await ans(ctx);
    if (!(await needUser(ctx))) return;
    const snap = await db.collection("shop_orders").where("userId", "==", String(ctx.from.id)).select("productName", "qty", "total", "at").get();
    const list = snap.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => (b.at?.toMillis?.() || 0) - (a.at?.toMillis?.() || 0)).slice(0, 10);
    if (!list.length) return screen(ctx, "📭 আপনি এখনো কিছু কেনেননি।", kb([back("sh_home", "⬅️ Shop")]));
    const rows = list.map((o) => [ib(`${NT}📥 ${String(o.productName).slice(0, 20)} ×${o.qty} · ${fmtDate(o.at).slice(0, 6)}`, `sh_dl:${o.id}`, "primary")]);
    rows.push(back("sh_home", "⬅️ Shop"));
    return screen(ctx, `${hd("📦", "My Orders")}\nসর্বশেষ ${list.length}টি অর্ডার — বাটনে চাপলে ফাইল আবার পাবেন:`, kb(rows));
  }));
  bot.action(/^sh_dl:(.+)$/, safe(async (ctx) => {
    const s = await db.collection("shop_orders").doc(ctx.match[1]).get();
    if (!s.exists || s.data().userId !== String(ctx.from.id)) return ans(ctx, "❌");
    await ans(ctx, "⏳");
    const o = s.data();
    if (!o.data) return ctx.reply("⚠️ এই অর্ডারের ডাটা আর নেই।");
    await sendOrderFile(ctx.from.id, o.productName, o.data.split("\n"), o.qty, s.id);
  }));

  /* ================================================================ */
  /*  USER: DEPOSIT                                                    */
  /* ================================================================ */
  bot.action("sh_dep", safe(async (ctx) => {
    await ans(ctx);
    if (!(await needUser(ctx))) return;
    const cfg = await getCfg();
    if (!cfg.depositEnabled) return screen(ctx, "🔴 Deposit এখন বন্ধ আছে।", kb([back("sh_home", "⬅️ Shop")]));
    const on = Object.keys(METHOD_NAME).filter((m) => cfg.nums[m]);
    if (!on.length) return screen(ctx, "⚠️ এখনো কোনো Deposit method চালু হয়নি। Admin-এর সাথে যোগাযোগ করুন।", kb([back("sh_home", "⬅️ Shop")]));
    const rows = on.map((m) => [ib(`${NT}${m === "binance" ? "🟡" : "📲"} ${METHOD_NAME[m]}`, `sh_dm:${m}`, "primary")]);
    rows.push(back("sh_home", "⬅️ Shop"));
    return screen(ctx, `${hd("💳", "Deposit")}\nকোন পদ্ধতিতে টাকা পাঠাবেন?\n📉 Minimum: <b>${tk(cfg.minDeposit)}</b>`, kb(rows));
  }));

  bot.action(/^sh_dm:(bkash|nagad|rocket|binance)$/, safe(async (ctx) => {
    await ans(ctx);
    const m = ctx.match[1];
    const cfg = await getCfg();
    if (!cfg.nums[m]) return ans(ctx, "❌");
    const isB = m === "binance";
    const text =
      `${hd("💳", METHOD_NAME[m])}\n${isB ? `🟡 Binance UID: <code>${esc(cfg.nums[m])}</code>\n\nএই UID-তে <b>USDT</b> পাঠান।${rate() > 0 ? `\n💱 ১ USDT = ৳${rate()}` : ""}`
        : `📲 ${METHOD_NAME[m]} নম্বর (Send Money): <code>${esc(cfg.nums[m])}</code>`}\n\n` +
      `<blockquote>১) উপরের ${isB ? "UID-তে" : "নম্বরে"} টাকা পাঠান\n২) নিচের বাটনে চেপে পরিমাণ ও Transaction ID দিন\n৩) Admin যাচাই করে Shop Balance-এ যোগ করবে</blockquote>`;
    return screen(ctx, text, kb([[ib("✅ পাঠিয়েছি — তথ্য দিন", `sh_dp:${m}`, "success")], back("sh_dep")]));
  }));

  bot.action(/^sh_dp:(bkash|nagad|rocket|binance)$/, safe(async (ctx) => {
    await ans(ctx);
    const m = ctx.match[1];
    await setSession(ctx.from.id, { action: "shop_dep_amt", method: m });
    return ctx.reply(m === "binance" ? "💰 কত <b>USDT</b> পাঠিয়েছেন? (শুধু সংখ্যা)\nবাতিল: /menu" : "💰 কত <b>টাকা</b> পাঠিয়েছেন? (শুধু সংখ্যা)\nবাতিল: /menu", { parse_mode: "HTML" });
  }));

  async function staffWith(perm) {
    const snap = await db.collection("users").where("role", "in", ["admin", "subadmin"]).get();
    return snap.docs.filter((x) => x.get("role") === "admin" || x.get(`perms.${perm}`) === true).map((x) => x.id);
  }
  async function notifyStaff(text, markup) {
    for (const id of await staffWith("shop")) {
      await bot.telegram.sendMessage(Number(id), text, { parse_mode: "HTML", reply_markup: markup?.reply_markup }).catch(() => {});
    }
  }
  const depCard = (x) =>
    `💳 <b>Shop Deposit Request</b>\n\n👤 ${esc(x.username)} (<code>${x.userId}</code>)\n💳 ${METHOD_NAME[x.method]}\n💰 ${x.currency === "USDT" ? `${x.amount} USDT` : tk(x.amount)}${x.currency === "USDT" && rate() > 0 ? ` ≈ ${tk(round2(x.amount * rate()))}` : ""}\n🧾 TrxID: <code>${esc(x.trx)}</code>\n🕐 ${fmtDate(x.at)}`;
  const depKb = (id) => kb([[ib("Approve", `sha_dok:${id}`, "success"), ib("Reject", `sha_dno:${id}`, "danger")]]);

  /* ================================================================ */
  /*  USER: TRANSFER                                                   */
  /* ================================================================ */
  const feeOf = (cfg, from, to) => Number(cfg.fees?.[`${from}>${to}`]) || 0;

  async function trHome(ctx) {
    const u = await needUser(ctx);
    if (!u) return;
    const cfg = await getCfg();
    if (!cfg.transferEnabled) return screen(ctx, "🔴 Transfer এখন বন্ধ আছে।", kb([back("sh_home", "⬅️ Shop")]));
    const rows = Object.keys(BAL).map((k) => [ib(`${BAL[k].name}: ${tk(u[BAL[k].field])}`, `sh_tf:${k}`, "primary")]);
    rows.push(back("sh_home", "⬅️ Shop"));
    return screen(ctx,
      `${hd("🔄", "Balance Transfer")}\nএক ব্যালেন্সের টাকা আরেক ব্যালেন্সে সরান — যেমন Task বা OTP ব্যালেন্স থেকে Shop ব্যালেন্সে নিয়ে প্রোডাক্ট কিনুন।\n\n<blockquote>💰 Task Balance — কাজ থেকে আয়\n📱 OTP Balance — OTP থেকে আয়\n🛍 Shop Balance — প্রোডাক্ট কেনার ব্যালেন্স</blockquote>\nকোন ব্যালেন্স থেকে পাঠাবেন?\n📉 Minimum: <b>${tk(cfg.minTransfer)}</b>`,
      kb(rows));
  }
  bot.action("sh_tr", safe(async (ctx) => { await ans(ctx); return trHome(ctx); }));
  bot.action(/^sh_tf:(task|otp|shop)$/, safe(async (ctx) => {
    await ans(ctx);
    const from = ctx.match[1];
    const cfg = await getCfg();
    const rows = Object.keys(BAL).filter((k) => k !== from).map((to) => {
      const f = feeOf(cfg, from, to);
      return [ib(`➡️ ${BAL[to].name}${f ? ` (ফি ${f}%)` : " (ফি নেই)"}`, `sh_tt:${from}:${to}`, "success")];
    });
    rows.push(back("sh_tr"));
    return screen(ctx, `${hd("🔄", "Transfer")}\n${BAL[from].name} ➜ কোথায়?`, kb(rows));
  }));
  bot.action(/^sh_tt:(task|otp|shop):(task|otp|shop)$/, safe(async (ctx) => {
    await ans(ctx);
    const [, from, to] = ctx.match;
    if (from === to) return;
    await setSession(ctx.from.id, { action: "shop_tr_amt", from, to });
    const f = feeOf(await getCfg(), from, to);
    return ctx.reply(`💱 ${BAL[from].name} ➜ ${BAL[to].name}\n${f ? `ফি: <b>${f}%</b> কাটা হবে\n` : ""}\nকত টাকা পাঠাবেন? (শুধু সংখ্যা)\nবাতিল: /menu`, { parse_mode: "HTML" });
  }));
  bot.action("sh_tok", safe(async (ctx) => {
    const { getSession } = d;
    const s = await getSession(ctx.from.id);
    if (!s || s.action !== "shop_tr_cf") return ans(ctx, "⚠️ সেশন শেষ। আবার শুরু করুন।");
    await ans(ctx, "⏳");
    await clearSession(ctx.from.id);
    const { from, to, amount } = s;
    const cfg = await getCfg(true);
    if (!cfg.transferEnabled) return screen(ctx, "🔴 Transfer বন্ধ।", kb([back("sh_home", "⬅️ Shop")]));
    const fee = round2(amount * feeOf(cfg, from, to) / 100);
    const recv = round2(amount - fee);
    const otpCfg = (await db.collection("settings").doc("otp_config").get()).data() || {};
    const minOtp = Number(otpCfg.minOtp ?? 100);
    const uref = userRef(ctx.from.id);
    try {
      await db.runTransaction(async (tx) => {
        const us = await tx.get(uref);
        if (!us.exists) throw new Error("NO_USER");
        if (us.get("otpBanned") && (from === "otp" || to === "otp")) throw new Error("BANNED");
        if (from === "otp" && (Number(us.get("otpCount")) || 0) < minOtp) throw new Error("LOCKED");
        const fb = Number(us.get(BAL[from].field)) || 0;
        if (fb < amount) throw new Error("LOW");
        const tb = Number(us.get(BAL[to].field)) || 0;
        tx.update(uref, { [BAL[from].field]: round2(fb - amount), [BAL[to].field]: round2(tb + recv) });
        tx.set(db.collection("transfers").doc(), { userId: String(ctx.from.id), from, to, amount, fee, recv, at: Timestamp.now() });
      });
    } catch (e) {
      const m = { LOW: "🔴 যথেষ্ট ব্যালেন্স নেই।", LOCKED: `🔒 OTP Balance থেকে পাঠাতে কমপক্ষে ${minOtp}টি OTP লাগবে।`, BANNED: "🚫 আপনার Number Panel অ্যাক্সেস বন্ধ।", NO_USER: "⚠️ /start দিন।" }[e.message];
      if (m) return screen(ctx, m, kb([back("sh_tr")]));
      throw e;
    }
    return screen(ctx, `${hd("✅", "Transfer সফল!")}\n${BAL[from].name} ➜ ${BAL[to].name}\n💸 কাটা: ${tk(amount)}${fee ? `\n🧾 ফি: ${tk(fee)}` : ""}\n✅ যোগ হয়েছে: <b>${tk(recv)}</b>`, kb([back("sh_home", "⬅️ Shop")]));
  }));

  /* ================================================================ */
  /*  ADMIN                                                            */
  /* ================================================================ */
  const A = (re, fn) => bot.action(re, adminCb(async (ctx) => { await ans(ctx); return fn(ctx); }, "shop"));
  const aBack = back("sha_home", "⬅️ Shop Admin");

  async function adminHome(ctx) {
    return screen(ctx, `${hd("🛍", "Shop Admin")}\nপ্রোডাক্ট, ডিপোজিট ও সেটিংস এখান থেকে।`, kb([
      [ib("📂 Items & Products", "sha_cats", "success"), ib("💳 Deposits", "sha_deps", "primary")],
      [ib("⚙️ Settings", "sha_set", "primary"), ib("📈 Sales", "sha_sales", "primary")],
      [ib("💱 USDT Rate", "ur_home", "primary")],
      [ib("⬅️ Admin Panel", "ap_hub", "primary")],
    ]));
  }
  A("sha_home", adminHome);

  A("sha_sales", async (ctx) => {
    const snap = await db.collection("shop_orders").select("total", "qty").get();
    let rev = 0, qty = 0;
    snap.forEach((x) => { rev += Number(x.get("total")) || 0; qty += Number(x.get("qty")) || 0; });
    const users = await db.collection("users").select("shopBalance").get();
    let bal = 0;
    users.forEach((x) => { bal += Number(x.get("shopBalance")) || 0; });
    return screen(ctx, `${hd("📈", "Sales")}\n🧾 মোট অর্ডার: <b>${snap.size}</b>\n📦 বিক্রি হয়েছে: <b>${qty}</b>টি\n💰 মোট বিক্রি: <b>${tkd(round2(rev))}</b>\n🛍 ইউজারদের Shop Balance মোট: <b>${tkd(round2(bal))}</b>`, kb([aBack]));
  });

  /* ---- categories ---- */
  async function catList(ctx) {
    const snap = await db.collection("shop_categories").where("active", "==", true).get();
    const cats = snap.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const rows = cats.slice(0, 40).map((c) => [ib(`${NT}🗂 ${String(c.name).slice(0, 28)}`, `sha_cat:${c.id}`, "primary")]);
    rows.push([ib("➕ নতুন Item (Category)", "sha_cadd", "success")]);
    rows.push(aBack);
    return screen(ctx, `${hd("📂", "Items")}\nএকটা Item বেছে নিন বা নতুন বানান।\n<i>Item-এর ভেতরে আলাদা আলাদা প্রোডাক্ট ও দাম দেওয়া যায়।</i>`, kb(rows));
  }
  A("sha_cats", catList);
  A("sha_cadd", async (ctx) => {
    await setSession(ctx.from.id, { action: "shop_catname" });
    return ctx.reply("➕ নতুন Item-এর নাম লিখুন (যেমন: Facebook Account):\nবাতিল: /menu");
  });

  async function catAdmin(ctx, cid) {
    const cs = await db.collection("shop_categories").doc(cid).get();
    if (!cs.exists || cs.data().active === false) return catList(ctx);
    const snap = await db.collection("shop_products").where("catId", "==", cid).get();
    const prods = snap.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const rows = prods.slice(0, 40).map((p) => [ib(`${NT}${p.active === false ? "🙈" : "📦"} ${String(p.name).slice(0, 20)} · ৳${p.price} · ${p.stock || 0}`, `sha_p:${p.id}`, "primary")]);
    rows.push([ib("➕ প্রোডাক্ট যোগ", `sha_padd:${cid}`, "success")]);
    rows.push([ib("✏️ নাম বদলান", `sha_crn:${cid}`, "primary"), ib("🗑 Item মুছুন", `sha_cdel:${cid}`, "danger")]);
    rows.push([ib("⬅️ Items", "sha_cats", "primary")]);
    return screen(ctx, `${hd("🗂", esc(cs.data().name))}\nপ্রোডাক্ট: <b>${prods.length}</b>`, kb(rows));
  }
  A(/^sha_cat:(.+)$/, (ctx) => catAdmin(ctx, ctx.match[1]));
  A(/^sha_crn:(.+)$/, async (ctx) => {
    await setSession(ctx.from.id, { action: "shop_catrn", cid: ctx.match[1] });
    return ctx.reply("✏️ নতুন নাম লিখুন:\nবাতিল: /menu");
  });
  A(/^sha_cdel:(.+)$/, (ctx) => screen(ctx, "⚠️ এই Item ইউজারদের কাছ থেকে সরে যাবে (ভেতরের প্রোডাক্টও দেখা যাবে না)। নিশ্চিত?",
    kb([[ib("হ্যাঁ, মুছুন", `sha_cdok:${ctx.match[1]}`, "danger"), ib("বাতিল", `sha_cat:${ctx.match[1]}`, "primary")]])));
  A(/^sha_cdok:(.+)$/, async (ctx) => {
    await db.collection("shop_categories").doc(ctx.match[1]).update({ active: false });
    return catList(ctx);
  });

  /* ---- products ---- */
  A(/^sha_padd:(.+)$/, async (ctx) => {
    await setSession(ctx.from.id, { action: "shop_pname", cid: ctx.match[1] });
    return ctx.reply("➕ প্রোডাক্টের <b>নাম</b> লিখুন:\nবাতিল: /menu", { parse_mode: "HTML" });
  });

  async function prodAdmin(ctx, pid) {
    const s = await db.collection("shop_products").doc(pid).get();
    if (!s.exists) return catList(ctx);
    const p = s.data();
    return screen(ctx,
      `${hd("📦", esc(p.name))}\n💰 দাম: <b>${tk(p.price)}</b> (প্রতিটি)\n📦 Stock: <b>${p.stock || 0}</b>\n🧾 বিক্রি: <b>${p.sold || 0}</b>\n👁 অবস্থা: <b>${p.active === false ? "🙈 লুকানো" : "🟢 চালু"}</b>`,
      kb([
        [ib("➕ Stock যোগ (Excel)", `sha_stk:${pid}`, "success")],
        [ib("✏️ নাম", `sha_pn:${pid}`, "primary"), ib("💰 দাম", `sha_pp:${pid}`, "primary")],
        [ib(p.active === false ? "👁 চালু করুন" : "🙈 লুকান", `sha_pv:${pid}`, "primary"), ib("🗑 মুছুন", `sha_pd:${pid}`, "danger")],
        [ib("⬅️ Item", `sha_cat:${p.catId}`, "primary")],
      ]));
  }
  A(/^sha_p:(.+)$/, (ctx) => prodAdmin(ctx, ctx.match[1]));
  A(/^sha_stk:(.+)$/, async (ctx) => {
    await setSession(ctx.from.id, { action: "shop_stock", pid: ctx.match[1] });
    return ctx.reply("📎 Stock-এর Excel ফাইল পাঠান (.xlsx/.xls/.csv/.txt)\nপ্রতি row = ১টা item (Column A, Column B)\nবাতিল: /menu");
  });
  A(/^sha_pn:(.+)$/, async (ctx) => { await setSession(ctx.from.id, { action: "shop_pedit", pid: ctx.match[1], field: "name" }); return ctx.reply("✏️ নতুন নাম লিখুন:\nবাতিল: /menu"); });
  A(/^sha_pp:(.+)$/, async (ctx) => { await setSession(ctx.from.id, { action: "shop_pedit", pid: ctx.match[1], field: "price" }); return ctx.reply("💰 নতুন দাম লিখুন (৳ প্রতিটি):\nবাতিল: /menu"); });
  A(/^sha_pv:(.+)$/, async (ctx) => {
    const ref = db.collection("shop_products").doc(ctx.match[1]);
    const s = await ref.get();
    if (s.exists) await ref.update({ active: s.data().active === false });
    return prodAdmin(ctx, ctx.match[1]);
  });
  A(/^sha_pd:(.+)$/, (ctx) => screen(ctx, "⚠️ প্রোডাক্ট ও তার সব Stock মুছে যাবে। নিশ্চিত?",
    kb([[ib("হ্যাঁ, মুছুন", `sha_pdok:${ctx.match[1]}`, "danger"), ib("বাতিল", `sha_p:${ctx.match[1]}`, "primary")]])));
  A(/^sha_pdok:(.+)$/, async (ctx) => {
    const pid = ctx.match[1];
    const s = await db.collection("shop_products").doc(pid).get();
    if (!s.exists) return catList(ctx);
    const p = s.data();
    const ops = [];
    for (let i = 0; i < (p.chunks || 0); i++) ops.push((b) => b.delete(db.collection("shop_stock").doc(`${pid}__${i}`)));
    ops.push((b) => b.delete(s.ref));
    await d.commitOps(ops);
    return catAdmin(ctx, p.catId);
  });

  function parseStock(buf, ext) {
    let rows;
    if (ext === "xlsx" || ext === "xls" || ext === "csv") {
      const wb = XLSX.read(buf, { type: "buffer" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false }) : [];
    } else rows = buf.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => [l]);
    return rows
      .map((r) => [String(r[0] ?? "").trim(), String(r[1] ?? "").trim()])
      .filter((r) => r[0] || r[1])
      .map((r) => (r[1] ? `${r[0]}\t${r[1]}` : r[0]));
  }

  // নতুন row গুলো chunk করে সেভ
  async function addStock(pid, lines) {
    const pref = db.collection("shop_products").doc(pid);
    const ps = await pref.get();
    let idx = ps.data().chunks || 0;
    const ops = [];
    for (let i = 0; i < lines.length; i += CHUNK) {
      ops.push((b) => b.set(db.collection("shop_stock").doc(`${pid}__${idx}`), { pid, rows: lines.slice(i, i + CHUNK) }));
      idx++;
    }
    ops.push((b) => b.update(pref, { chunks: idx, stock: FieldValue.increment(lines.length) }));
    await d.commitOps(ops);
    return lines.length;
  }

  async function handleDocument(ctx, s) {
    const id = ctx.from.id;
    if (!(await can(id, "shop"))) { await clearSession(id); return ctx.reply("❌ Unknown command."); }
    const doc = ctx.message.document;
    const ext = extOf(doc.file_name);
    if (!["xlsx", "xls", "csv", "txt", "tsv"].includes(ext)) return ctx.reply("❌ শুধু .xlsx, .xls, .csv বা .txt ফাইল দিন।");
    if ((doc.file_size || 0) > MAX_UPLOAD) return ctx.reply("❌ ফাইল ৫MB-এর বেশি হতে পারবে না।");
    const wait = await ctx.reply("⏳ ফাইল পড়া হচ্ছে...");
    const lines = parseStock(await downloadTg(ctx, doc.file_id), ext);
    ctx.telegram.deleteMessage(ctx.chat.id, wait.message_id).catch(() => {});
    if (!lines.length) return ctx.reply("❌ ফাইলে কোনো row পাওয়া যায়নি। আবার পাঠান (বাতিল: /menu)");
    if (lines.length > 20000) return ctx.reply("❌ একবারে সর্বোচ্চ ২০,০০০ row। ফাইল ভাগ করে দিন।");
    await clearSession(id);
    let pid = s.pid;
    if (s.action === "shop_pfile") {
      const ref = await db.collection("shop_products").add({
        catId: s.cid, name: s.name, price: s.price, stock: 0, sold: 0, chunks: 0, head: 0, active: true, createdAt: Timestamp.now(),
      });
      pid = ref.id;
    }
    const n = await addStock(pid, lines);
    await ctx.reply(`✅ ${n}টি item যোগ হয়েছে।`);
    return prodAdmin(ctx, pid);
  }

  /* ---- deposits (admin) ---- */
  A("sha_deps", async (ctx) => {
    const snap = await db.collection("shop_deposits").where("status", "==", "pending").get();
    if (snap.empty) return screen(ctx, "📭 কোনো pending Shop deposit নেই।", kb([aBack]));
    const docs = snap.docs.sort((a, b) => (a.get("at")?.toMillis?.() || 0) - (b.get("at")?.toMillis?.() || 0)).slice(0, 10);
    for (const x of docs) await ctx.reply(depCard(x.data()), { parse_mode: "HTML", reply_markup: depKb(x.id).reply_markup });
    if (snap.size > docs.length) await ctx.reply(`… আরও ${snap.size - docs.length}টি pending আছে।`);
  });
  bot.action(/^sha_dok:(.+)$/, adminCb(async (ctx) => {
    const ref = db.collection("shop_deposits").doc(ctx.match[1]);
    let x, credit;
    try {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists) throw new Error("NOT_FOUND");
        x = s.data();
        if (x.status !== "pending") throw new Error("DONE");
        credit = x.currency === "USDT" ? round2(Number(x.amount) * rate()) : Number(x.amount);
        if (!(credit > 0)) throw new Error("NO_RATE");
        const uref = userRef(x.userId);
        const us = await tx.get(uref);
        if (!us.exists) throw new Error("NO_USER");
        tx.update(uref, { shopBalance: round2((Number(us.get("shopBalance")) || 0) + credit) });
        tx.update(ref, { status: "approved", creditTk: credit, approvedAt: Timestamp.now(), approvedBy: ctx.from.id });
      });
    } catch (e) {
      const m = { NOT_FOUND: "❌ পাওয়া যায়নি।", DONE: "⚠️ আগেই প্রসেস হয়েছে।", NO_RATE: "⚠️ USDT রেট নেই — আগে রেট সেট করুন।", NO_USER: "❌ ইউজার নেই।" }[e.message];
      if (m) return ctx.answerCbQuery(m, { show_alert: true });
      throw e;
    }
    await ctx.answerCbQuery("🟢 Approved");
    await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n🟢 APPROVED (${tk(credit)})`).catch(() => {});
    await dm(x.userId, `✅ <b>Deposit Approved!</b>\n\n🛍 Shop Balance-এ যোগ হয়েছে: <b>${tk(credit)}</b>\nধন্যবাদ! 🎉`);
    if (d.proof) d.proof.postDeposit(x, credit).catch((e) => console.error("proof:", e.message));
  }, "shop"));
  bot.action(/^sha_dno:(.+)$/, adminCb(async (ctx) => {
    const ref = db.collection("shop_deposits").doc(ctx.match[1]);
    const s = await ref.get();
    if (!s.exists) return ctx.answerCbQuery("❌ পাওয়া যায়নি।", { show_alert: true });
    if (s.data().status !== "pending") return ctx.answerCbQuery("⚠️ আগেই প্রসেস হয়েছে।", { show_alert: true });
    await ref.update({ status: "rejected", rejectedAt: Timestamp.now(), rejectedBy: ctx.from.id });
    await ctx.answerCbQuery("🔴 Rejected");
    await ctx.editMessageText(`${ctx.callbackQuery.message.text}\n\n🔴 REJECTED`).catch(() => {});
    await dm(s.data().userId, "🔴 <b>Deposit Rejected</b>\n\nআপনার Deposit অনুরোধ যাচাইয়ে মেলেনি। প্রশ্ন থাকলে Admin-এর সাথে যোগাযোগ করুন।");
  }, "shop"));

  /* ---- settings (admin) ---- */
  async function setScreen(ctx) {
    const c = await getCfg(true);
    const onoff = (v) => (v ? "ON ✅" : "OFF ❌");
    const rows = [
      [ib(`🛒 Shop: ${onoff(c.shopEnabled)}`, "sha_t:shopEnabled", c.shopEnabled ? "success" : "danger"), ib(`💳 Deposit: ${onoff(c.depositEnabled)}`, "sha_t:depositEnabled", c.depositEnabled ? "success" : "danger")],
      [ib(`🔄 Transfer: ${onoff(c.transferEnabled)}`, "sha_t:transferEnabled", c.transferEnabled ? "success" : "danger")],
      [ib(`📲 bKash: ${c.nums.bkash || "—"}`, "sha_e:n_bkash", "primary"), ib(`📲 Nagad: ${c.nums.nagad || "—"}`, "sha_e:n_nagad", "primary")],
      [ib(`📲 Rocket: ${c.nums.rocket || "—"}`, "sha_e:n_rocket", "primary"), ib(`🟡 Binance UID: ${c.nums.binance || "—"}`, "sha_e:n_binance", "primary")],
      [ib(`📉 Min Deposit: ${c.minDeposit}`, "sha_e:minDeposit", "primary"), ib(`📉 Min Transfer: ${c.minTransfer}`, "sha_e:minTransfer", "primary")],
      [ib("🧾 Transfer ফি (%)", "sha_fees", "success")],
      aBack,
    ];
    return screen(ctx, `${hd("⚙️", "Shop Settings")}\nনম্বর/UID ফাঁকা থাকলে সেই Deposit method ইউজাররা দেখবে না।`, kb(rows));
  }
  A("sha_set", setScreen);
  A(/^sha_t:(shopEnabled|depositEnabled|transferEnabled)$/, async (ctx) => {
    const c = await getCfg(true);
    await saveCfg({ [ctx.match[1]]: !c[ctx.match[1]] });
    return setScreen(ctx);
  });
  A("sha_fees", async (ctx) => {
    const c = await getCfg(true);
    const rows = [];
    for (const f of Object.keys(BAL)) for (const t of Object.keys(BAL)) {
      if (f !== t) rows.push([ib(`${BAL[f].name} ➜ ${BAL[t].name}: ${feeOf(c, f, t)}%`, `sha_e:f_${f}>${t}`, "primary")]);
    }
    rows.push([ib("⬅️ Settings", "sha_set", "primary")]);
    return screen(ctx, `${hd("🧾", "Transfer ফি")}\nযে রুটের ফি বদলাবেন সেটায় চাপুন। ফি % হিসেবে কাটা হয় (০ = ফি নেই)।`, kb(rows));
  });
  A(/^sha_e:(.+)$/, async (ctx) => {
    const key = ctx.match[1];
    await setSession(ctx.from.id, { action: "shop_set", key });
    const hint = key.startsWith("n_") ? "নতুন নম্বর/UID লিখুন (মুছতে - লিখুন)" : key.startsWith("f_") ? "ফি কত % হবে? (০–১০০)" : "নতুন মান লিখুন (সংখ্যা)";
    return ctx.reply(`✏️ ${hint}\nবাতিল: /menu`);
  });

  /* ================================================================ */
  /*  TEXT SESSIONS                                                    */
  /* ================================================================ */
  const num = (t) => Number(bn2en(String(t)).trim().replace(/,/g, ""));
  async function handleText(ctx, s, text) {
    const id = ctx.from.id;
    const isA = s.action.startsWith("shop_") && ["shop_catname", "shop_catrn", "shop_pname", "shop_pprice", "shop_pfile", "shop_stock", "shop_pedit", "shop_set"].includes(s.action);
    if (isA && !(await can(id, "shop"))) { await clearSession(id); return ctx.reply("❌ Unknown command."); }

    switch (s.action) {
      case "shop_qty": {
        const q = num(text);
        await clearSession(id);
        return confirmScreen(ctx, s.pid, Math.floor(q));
      }
      case "shop_dep_amt": {
        const amt = num(text);
        const cfg = await getCfg();
        const isB = s.method === "binance";
        if (!Number.isFinite(amt) || amt <= 0) return ctx.reply("⚠️ শুধু সংখ্যা লিখুন।");
        if (!isB && amt < cfg.minDeposit) return ctx.reply(`🔴 Minimum ${tk(cfg.minDeposit)}।`);
        if (isB && rate() > 0 && amt * rate() < cfg.minDeposit) return ctx.reply(`🔴 Minimum ${tk(cfg.minDeposit)} (≈ ${(cfg.minDeposit / rate()).toFixed(2)} USDT)।`);
        await setSession(id, { action: "shop_dep_trx", method: s.method, amount: round2(amt) });
        return ctx.reply(`🧾 Transaction ID (TrxID) লিখুন${isB ? " (Binance Order/Txn ID)" : ""}:\nবাতিল: /menu`);
      }
      case "shop_dep_trx": {
        const trx = text.trim();
        if (trx.length < 6 || trx.length > 80) return ctx.reply("⚠️ সঠিক Transaction ID লিখুন।");
        const dup = await db.collection("shop_deposits").where("trx", "==", trx).get();
        if (dup.docs.some((x) => x.get("status") !== "rejected")) return ctx.reply("🔴 এই Transaction ID আগেই ব্যবহার হয়েছে।");
        const u = await getUser(id);
        if (!u) return ctx.reply("⚠️ /start দিন।");
        const x = {
          userId: String(id), username: u.username || "", method: s.method, amount: s.amount, currency: s.method === "binance" ? "USDT" : "BDT",
          trx, status: "pending", at: Timestamp.now(),
        };
        const ref = await db.collection("shop_deposits").add(x);
        await clearSession(id);
        await notifyStaff(depCard(x), depKb(ref.id));
        return ctx.reply(`${hd("✅", "অনুরোধ জমা হয়েছে")}\n💰 ${x.currency === "USDT" ? `${x.amount} USDT` : tk(x.amount)}\n🧾 <code>${esc(trx)}</code>\n\n🟡 Admin যাচাই করে Shop Balance-এ যোগ করবে।`, { parse_mode: "HTML" });
      }
      case "shop_tr_amt": {
        const amt = num(text);
        const cfg = await getCfg();
        const u = await getUser(id);
        if (!u) return ctx.reply("⚠️ /start দিন।");
        if (!Number.isFinite(amt) || amt <= 0) return ctx.reply("⚠️ শুধু সংখ্যা লিখুন।");
        if (amt < cfg.minTransfer) return ctx.reply(`🔴 Minimum ${tk(cfg.minTransfer)}।`);
        if (amt > (Number(u[BAL[s.from].field]) || 0)) return ctx.reply(`🔴 যথেষ্ট ব্যালেন্স নেই। আছে ${tk(u[BAL[s.from].field])}।`);
        const a = round2(amt);
        const pct = feeOf(cfg, s.from, s.to);
        const fee = round2(a * pct / 100);
        await setSession(id, { action: "shop_tr_cf", from: s.from, to: s.to, amount: a });
        return ctx.reply(
          `${hd("🔄", "Transfer Confirm")}\n${BAL[s.from].name} ➜ ${BAL[s.to].name}\n💸 কাটা হবে: <b>${tk(a)}</b>\n🧾 ফি (${pct}%): ${tk(fee)}\n✅ পাবেন: <b>${tk(round2(a - fee))}</b>`,
          kbx(kb([[ib("Confirm", "sh_tok", "success"), ib("Cancel", "sh_home", "danger")]])));
      }
      case "shop_tr_cf":
        return ctx.reply("☝️ উপরের Confirm বা Cancel বাটন চাপুন। বাতিল: /menu");

      case "shop_catname": {
        if (!text) return;
        const ref = await db.collection("shop_categories").add({ name: text.slice(0, 40), active: true, createdAt: Timestamp.now() });
        await clearSession(id);
        await ctx.reply("✅ Item তৈরি হয়েছে।");
        return catAdmin(ctx, ref.id);
      }
      case "shop_catrn": {
        if (!text) return;
        await db.collection("shop_categories").doc(s.cid).update({ name: text.slice(0, 40) });
        await clearSession(id);
        return catAdmin(ctx, s.cid);
      }
      case "shop_pname": {
        if (!text) return;
        await setSession(id, { action: "shop_pprice", cid: s.cid, name: text.slice(0, 60) });
        return ctx.reply("💰 প্রতিটি item-এর <b>দাম</b> লিখুন (৳):", { parse_mode: "HTML" });
      }
      case "shop_pprice": {
        const v = num(text);
        if (!Number.isFinite(v) || v <= 0) return ctx.reply("⚠️ সঠিক দাম লিখুন।");
        await setSession(id, { action: "shop_pfile", cid: s.cid, name: s.name, price: v });
        return ctx.reply("📎 এখন Stock-এর <b>Excel ফাইল</b> পাঠান (.xlsx/.xls/.csv/.txt)\nপ্রতি row = ১টা item (Column A, Column B)", { parse_mode: "HTML" });
      }
      case "shop_pfile":
      case "shop_stock":
        return ctx.reply("📎 এখন Excel ফাইল পাঠান। বাতিল করতে /menu দিন।");
      case "shop_pedit": {
        const ref = db.collection("shop_products").doc(s.pid);
        if (s.field === "name") { if (!text) return; await ref.update({ name: text.slice(0, 60) }); }
        else {
          const v = num(text);
          if (!Number.isFinite(v) || v <= 0) return ctx.reply("⚠️ সঠিক দাম লিখুন।");
          await ref.update({ price: v });
        }
        await clearSession(id);
        return prodAdmin(ctx, s.pid);
      }
      case "shop_set": {
        const k = s.key;
        if (k.startsWith("n_")) {
          await saveCfg({ nums: { [k.slice(2)]: text === "-" ? "" : text.slice(0, 40) } });
        } else if (k.startsWith("f_")) {
          const v = num(text);
          if (!Number.isFinite(v) || v < 0 || v > 100) return ctx.reply("⚠️ ০ থেকে ১০০-এর মধ্যে লিখুন।");
          await saveCfg({ fees: { [k.slice(2)]: v } });
        } else {
          const v = num(text);
          if (!Number.isFinite(v) || v < 0) return ctx.reply("⚠️ সঠিক সংখ্যা লিখুন।");
          await saveCfg({ [k]: v });
        }
        await clearSession(id);
        return setScreen(ctx);
      }
      default:
        return ctx.reply("⚠️ /menu দিন।");
    }
  }

  return { open, openTransfer: trHome, handleText, handleDocument, adminHome };
}
