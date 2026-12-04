/*
 ============================================================================
  subbots.js — 🤖 SUB BOTS  (শুধু Number Panel-এর কপি বট)
   • Admin Panel → 🤖 Sub Bots → Token + OTP Group দিলেই নতুন বট চালু
   • Sub bot-এ শুধু 📱 NUMBER PANEL + 🌐 Language চলে (বাকি সব মূল বটে)
   • একই user/balance/rate — কিন্তু OTP আসে যে বট থেকে নাম্বার নেওয়া হয়েছে সেই বটেই
   • OTP যায়:  ১) ইউজারের Sub bot inbox  ২) Sub bot-এর Group  ৩) মূল Group (FORWARD_GROUP_ID)
 ============================================================================
*/
import https from "https";
import { Telegraf, Composer } from "telegraf";

const TOKEN_RE = /^\d{6,12}:[A-Za-z0-9_-]{30,}$/;
const CB_OK = /^(np_|np3_|n1_|n2_|lang:)/; // সাব বটে শুধু এই callback চলবে
const CMDS = [
  { command: "start", description: "শুরু / Start" },
  { command: "menu", description: "মেনু / Menu" },
  { command: "number", description: "📱 Number Panel" },
  { command: "language", description: "🌐 Language" },
];
const mask = (t) => String(t || "").replace(/^(\d+):(.{4}).*(.{3})$/, "$1:$2••••••$3");

function normalizeChatId(v) {
  const x = String(v || "").trim().replace(/^['"]|['"]$/g, "");
  if (!x) return "";
  let m = x.match(/t\.me\/c\/(\d+)/i);
  if (m) return `-100${m[1]}`;
  if (/t\.me\/(joinchat\/|\+)/i.test(x)) return "";
  m = x.match(/t\.me\/([A-Za-z0-9_]{4,})/i);
  if (m) return `@${m[1]}`;
  if (/^@[A-Za-z0-9_]{4,}$/.test(x)) return x;
  if (/^-?\d+$/.test(x)) return x;
  return "";
}

export function createSubBots(d) {
  const {
    bot, db, Markup, ib, kbBtn, BTN, esc, hd, screen, adminCb, setSession, clearSession, getSession,
    ensureUser, I18N, isOwner, tkd, fmtDate, Timestamp, mainToken, openPanel,
  } = d;

  const col = db.collection("sub_bots");
  const run = new Map(); // botId → { cfg, inst, err }
  const kb = (rows) => Markup.inlineKeyboard(rows);
  const ans = (ctx, t, o) => ctx.answerCbQuery(t, o).catch(() => {});
  const backBtn = [ib("⬅️ Sub Bots", "sb_home", "primary")];

  const subKb = () => ({
    parse_mode: "HTML",
    reply_markup: Markup.keyboard([[kbBtn(BTN.number)], [kbBtn(BTN.lang)]]).resize().reply_markup,
  });
  const menu = (ctx, note) => ctx.reply(`${note ? note + "\n\n" : ""}📱 <b>মেইন মেনু</b>`, subKb());

  /* ================================================================ */
  /*  SUB BOT-এর ভেতরের দারোয়ান: শুধু Number Panel ঢুকতে দেয়            */
  /* ================================================================ */
  async function start(ctx, raw) {
    const f = ctx.from;
    await clearSession(f.id).catch(() => {});
    const payload = (raw.split(/\s+/)[1] || "").trim();
    const { u, created } = await ensureUser(f, payload);
    await ctx.reply(
      `${hd("📱", "NUMBER PANEL")}\n👋 ${created ? "স্বাগতম" : "আবার স্বাগতম"}, <b>${esc(u.username)}</b>!\n\n` +
        `💰 OTP Balance: <b>${tkd(u.otpBalance)}</b>\n🔑 মোট OTP: <b>${Number(u.otpCount) || 0}</b>\n\n` +
        `<blockquote>📞 সার্ভিস → দেশ → রেঞ্জ বেছে নাম্বার নিন।\n🔑 OTP এলে এই বটেই পাবেন, সাথে আয়ও যোগ হবে।</blockquote>`,
      subKb()
    );
    return openPanel(ctx);
  }

  const makeGate = (id) => async (ctx, next) => {
    const cfg = run.get(id)?.cfg;
    ctx.subBot = { id, username: cfg?.username || "" };
    if (ctx.chat && ctx.chat.type !== "private") return;
    const uid = ctx.from?.id;
    if (!uid) return;

    if (cfg && cfg.active === false) {
      if (ctx.callbackQuery) return ans(ctx, "🔴 এই বট এখন বন্ধ আছে।", { show_alert: true });
      return ctx.reply("🔴 এই বট এখন বন্ধ আছে।").catch(() => {});
    }

    if (ctx.callbackQuery) {
      if (CB_OK.test(String(ctx.callbackQuery.data || ""))) return next();
      return ans(ctx, "🔒 এই ফিচার শুধু মূল বটে পাওয়া যায়।", { show_alert: true });
    }

    const m = ctx.message;
    if (!m || typeof m.text !== "string") return; // ফাইল/ছবি এখানে লাগে না
    const raw = m.text.trim();

    if (raw.startsWith("/")) {
      const cmd = raw.split(/[\s@]/)[0].toLowerCase();
      if (cmd === "/start") return start(ctx, raw);
      if (cmd === "/menu") { await clearSession(uid).catch(() => {}); return menu(ctx); }
      if (cmd === "/number" || cmd === "/language") { await clearSession(uid).catch(() => {}); return next(); }
      return menu(ctx, "🔒 এই কমান্ড শুধু মূল বটে চলে।");
    }

    const lang = await I18N.rawLang(uid);
    const t = I18N.fromLocal(raw, lang);
    if (t === BTN.number || t === BTN.lang) { await clearSession(uid).catch(() => {}); return next(); }

    const s = await getSession(uid).catch(() => null);
    if (s && /^np(?!a_)/.test(String(s.action || ""))) return next(); // withdraw/search/range ইনপুট
    return menu(ctx);
  };

  /* ================================================================ */
  /*  চালু / বন্ধ                                                      */
  /* ================================================================ */
  async function stopOne(id) {
    const e = run.get(id);
    if (!e) return;
    try { e.inst.stop("sub-restart"); } catch { /* চলছিল না */ }
    run.delete(id);
  }
  async function launch(cfg) {
    await stopOne(cfg.id);
    const inst = new Telegraf(cfg.token, {
      handlerTimeout: Infinity,
      telegram: { agent: new https.Agent({ keepAlive: true, maxSockets: 20, family: 4 }) },
    });
    inst.catch((e) => console.error(`[sub @${cfg.username}]`, e?.message || e));
    // সব হ্যান্ডলার মূল বটের — শুধু আগে দারোয়ান
    inst.middleware = () => Composer.compose([makeGate(cfg.id), bot.middleware()]);
    const entry = { cfg, inst, err: "" };
    run.set(cfg.id, entry);
    try {
      inst.botInfo = await inst.telegram.getMe();
      inst.telegram.setMyCommands(CMDS).catch(() => {});
      inst.telegram.setChatMenuButton({ menu_button: { type: "commands" } }).catch(() => {});
      inst.launch({ dropPendingUpdates: true }).catch((e) => {
        entry.err = e.description || e.message;
        console.error(`❌ sub @${cfg.username} launch:`, entry.err);
      });
      console.log(`✅ Sub bot চালু: @${cfg.username}`);
    } catch (e) {
      entry.err = e.description || e.message;
      console.error(`❌ Sub bot @${cfg.username}:`, entry.err);
    }
    return entry;
  }
  async function startAll() {
    const snap = await col.get();
    for (const x of snap.docs) {
      await launch({ id: x.id, ...x.data() });
      await new Promise((r) => setTimeout(r, 400));
    }
    console.log(`✅ Sub bots: ${snap.size}টি`);
  }
  const stop = () => { for (const e of run.values()) { try { e.inst.stop("SIGTERM"); } catch { /* ignore */ } } };

  /* ================================================================ */
  /*  NUMBER PANEL-এর জন্য সহায়ক                                      */
  /* ================================================================ */
  const tgOf = (id) => run.get(String(id))?.inst?.telegram || null;
  const groupOf = (id) => run.get(String(id))?.cfg?.groupId || "";
  const userOf = (id) => run.get(String(id))?.cfg?.username || "";

  /* ================================================================ */
  /*  ADMIN UI (শুধু মূল Admin)                                       */
  /* ================================================================ */
  async function home(ctx) {
    const snap = await col.get();
    const list = snap.docs.map((x) => ({ id: x.id, ...x.data() }));
    const rows = list.slice(0, 40).map((c) => [
      ib(`${c.active === false ? "🔴" : "🟢"} @${c.username}${c.groupId ? " · 👥" : ""}`, `sb_v:${c.id}`, c.active === false ? "danger" : "success"),
    ]);
    rows.push([ib("➕ নতুন Sub Bot যোগ করুন", "sb_add", "success")]);
    rows.push([ib("⬅️ Admin Panel", "ap_hub", "primary")]);
    return screen(ctx,
      `${hd("🤖", "Sub Bots")}\nমোট: <b>${list.length}</b>টি\n\n` +
        `<blockquote>🔹 প্রতিটা Sub Bot-এ শুধু 📱 NUMBER PANEL থাকে\n🔹 ইউজার ও ব্যালেন্স মূল বটের সাথেই এক\n🔹 OTP যায়: Sub Bot ইনবক্স + Sub Bot Group + মূল Group</blockquote>`,
      kb(rows));
  }

  async function view(ctx, id) {
    const sn = await col.doc(String(id)).get();
    if (!sn.exists) return home(ctx);
    const c = { id: String(id), ...sn.data() };
    const r = run.get(c.id);
    const on = c.active !== false;
    const state = !on ? "🔴 বন্ধ" : r && !r.err ? "🟢 চালু (polling)" : `⚠️ ${esc(r?.err || "চলছে না")}`;
    return screen(ctx,
      `${hd("🤖", `@${esc(c.username)}`)}\n` +
        `🆔 Bot ID: <code>${c.id}</code>\n🔑 Token: <code>${esc(mask(c.token))}</code>\n` +
        `👥 OTP Group: ${c.groupId ? `<code>${esc(c.groupId)}</code>` : "❌ সেট নেই"}\n` +
        `⚙️ অবস্থা: <b>${state}</b>\n📅 যোগ: ${fmtDate(c.createdAt)}\n\n` +
        `<blockquote>🔗 t.me/${esc(c.username)}</blockquote>`,
      kb([
        [ib(on ? "🔴 বন্ধ করুন" : "🟢 চালু করুন", `sb_t:${c.id}`, on ? "danger" : "success"), ib("🔄 Restart", `sb_r:${c.id}`, "primary")],
        [ib("👥 OTP Group বদলান", `sb_g:${c.id}`, "primary"), ib("🔑 Token বদলান", `sb_k:${c.id}`, "primary")],
        [ib("🧪 Group-এ Test", `sb_x:${c.id}`, "success"), ib("🗑 মুছুন", `sb_d:${c.id}`, "danger")],
        backBtn,
      ]));
  }

  const A = (re, fn) => bot.action(re, adminCb(async (ctx) => { await ans(ctx); return fn(ctx); }));
  A("sb_home", home);
  A(/^sb_v:(\d+)$/, (ctx) => view(ctx, ctx.match[1]));

  A("sb_add", async (ctx) => {
    await setSession(ctx.from.id, { action: "sb_token" });
    return ctx.reply(
      `${hd("➕", "নতুন Sub Bot")}\n1️⃣ @BotFather থেকে নতুন বট বানান\n2️⃣ তার <b>Bot Token</b> এখানে পাঠান\n\n<i>🔒 নিরাপত্তার জন্য আপনার পাঠানো টোকেন মেসেজ মুছে দেওয়া হবে।</i>\nবাতিল: /menu`,
      { parse_mode: "HTML" });
  });
  A(/^sb_t:(\d+)$/, async (ctx) => {
    const id = ctx.match[1];
    const sn = await col.doc(id).get();
    if (!sn.exists) return home(ctx);
    const on = sn.data().active === false;
    await col.doc(id).update({ active: on });
    const e = run.get(id);
    if (e) e.cfg.active = on;
    return view(ctx, id);
  });
  A(/^sb_r:(\d+)$/, async (ctx) => {
    const sn = await col.doc(ctx.match[1]).get();
    if (sn.exists) await launch({ id: sn.id, ...sn.data() });
    return view(ctx, ctx.match[1]);
  });
  A(/^sb_g:(\d+)$/, async (ctx) => {
    await setSession(ctx.from.id, { action: "sb_gedit", bid: ctx.match[1] });
    return ctx.reply("👥 নতুন OTP Group-এর ID / @username / t.me লিংক পাঠান।\nযেমন: <code>-1001234567890</code>\n⚠️ Sub Bot-কে আগে ওই Group-এ Admin করুন।\nGroup মুছতে <code>-</code> লিখুন।\nবাতিল: /menu", { parse_mode: "HTML" });
  });
  A(/^sb_k:(\d+)$/, async (ctx) => {
    await setSession(ctx.from.id, { action: "sb_tedit", bid: ctx.match[1] });
    return ctx.reply("🔑 একই বটের নতুন Token পাঠান (BotFather → Revoke করার পর)।\nবাতিল: /menu");
  });
  A(/^sb_x:(\d+)$/, async (ctx) => {
    const id = ctx.match[1];
    const tg = tgOf(id), gid = groupOf(id);
    if (!tg || !gid) return ans(ctx, "❌ বট চালু নেই বা Group সেট নেই", { show_alert: true });
    try {
      await tg.sendMessage(gid, `🧪 <b>Test</b> — @${esc(userOf(id))} → OTP Group সংযোগ ঠিক আছে ✅`, { parse_mode: "HTML" });
      return ans(ctx, "✅ Group-এ Test মেসেজ গেছে", { show_alert: true });
    } catch (e) {
      return ans(ctx, `❌ ${String(e.description || e.message).slice(0, 160)}`, { show_alert: true });
    }
  });
  A(/^sb_d:(\d+)$/, (ctx) => screen(ctx, "⚠️ এই Sub Bot মুছে ফেললে বন্ধ হয়ে যাবে (ইউজারের ব্যালেন্স ঠিক থাকবে)। নিশ্চিত?",
    kb([[ib("হ্যাঁ, মুছুন", `sb_dok:${ctx.match[1]}`, "danger"), ib("বাতিল", `sb_v:${ctx.match[1]}`, "primary")]])));
  A(/^sb_dok:(\d+)$/, async (ctx) => {
    await stopOne(ctx.match[1]);
    await col.doc(ctx.match[1]).delete();
    return home(ctx);
  });

  /* ================================================================ */
  /*  TEXT ইনপুট (Admin session)                                      */
  /* ================================================================ */
  async function checkGroup(token, botId, gid) {
    const tg = new Telegraf(token).telegram;
    const chat = await tg.getChat(gid);
    const cm = await tg.getChatMember(gid, Number(botId));
    if (!["administrator", "creator", "member"].includes(cm.status)) throw new Error("Sub Bot ওই Group-এ নেই");
    return chat.title || chat.username || String(gid);
  }

  async function handleText(ctx, s, text) {
    const id = ctx.from.id;
    if (!(await isOwner(id))) { await clearSession(id); return ctx.reply("❌ Unknown command."); }

    if (s.action === "sb_token" || s.action === "sb_tedit") {
      const tok = text.trim();
      ctx.deleteMessage().catch(() => {});
      if (!TOKEN_RE.test(tok)) return ctx.reply("❌ টোকেন ঠিক নেই। BotFather-এর দেওয়া পুরো টোকেন পাঠান (123456:ABC…)।");
      if (tok === mainToken) return ctx.reply("❌ এটা মূল বটের টোকেন। নতুন বটের টোকেন দিন।");
      let me;
      try { me = await new Telegraf(tok).telegram.getMe(); }
      catch (e) { return ctx.reply(`❌ টোকেন কাজ করছে না: ${e.description || e.message}`); }
      const bid = String(me.id);
      if (s.action === "sb_tedit") {
        if (bid !== String(s.bid)) return ctx.reply("❌ এটা অন্য বটের টোকেন। একই বটের নতুন টোকেন দিন।");
        await col.doc(bid).update({ token: tok, username: me.username });
        const sn = await col.doc(bid).get();
        await launch({ id: bid, ...sn.data() });
        await clearSession(id);
        await ctx.reply("✅ Token আপডেট হয়েছে।");
        return view(ctx, bid);
      }
      if ((await col.doc(bid).get()).exists) return ctx.reply("⚠️ এই বট আগেই যোগ করা আছে।");
      await setSession(id, { action: "sb_group", token: tok, bid, username: me.username, name: me.first_name });
      return ctx.reply(
        `✅ বট পাওয়া গেছে: <b>@${esc(me.username)}</b>\n\n` +
          `এখন এই বটের <b>OTP Group</b> দিন (ID / @username / t.me লিংক)।\nযেমন: <code>-1001234567890</code>\n\n` +
          `⚠️ আগে @${esc(me.username)}-কে ওই Group-এ <b>Admin</b> করুন।\nGroup ছাড়া চালাতে <code>-</code> লিখুন।\nবাতিল: /menu`,
        { parse_mode: "HTML" });
    }

    if (s.action === "sb_group" || s.action === "sb_gedit") {
      const isNew = s.action === "sb_group";
      const bid = String(s.bid);
      const token = isNew ? s.token : run.get(bid)?.cfg?.token || (await col.doc(bid).get()).data()?.token;
      let gid = "";
      if (text.trim() !== "-") {
        gid = normalizeChatId(text);
        if (!gid) return ctx.reply("❌ বুঝতে পারিনি। <code>-100…</code> ID অথবা @username দিন।", { parse_mode: "HTML" });
        try { await checkGroup(token, bid, gid); }
        catch (e) { return ctx.reply(`❌ Group-এ পৌঁছানো যাচ্ছে না: ${e.description || e.message}\nবটকে Group-এ Admin করে আবার পাঠান।`); }
      }
      if (isNew) {
        const cfg = { id: bid, token, username: s.username, name: s.name || "", groupId: gid, active: true, createdAt: Timestamp.now(), addedBy: String(id) };
        await col.doc(bid).set({ token, username: cfg.username, name: cfg.name, groupId: gid, active: true, createdAt: cfg.createdAt, addedBy: cfg.addedBy });
        await clearSession(id);
        await launch(cfg);
        await ctx.reply(`🎉 <b>@${esc(cfg.username)}</b> চালু হয়েছে!\nএখন t.me/${esc(cfg.username)} এ গিয়ে /start দিন।`, { parse_mode: "HTML" });
        return view(ctx, bid);
      }
      await col.doc(bid).update({ groupId: gid });
      const e = run.get(bid);
      if (e) e.cfg.groupId = gid;
      await clearSession(id);
      await ctx.reply("✅ OTP Group আপডেট হয়েছে।");
      return view(ctx, bid);
    }
    return ctx.reply("⚠️ /menu দিন।");
  }

  return { start: startAll, stop, handleText, menu, tgOf, groupOf, userOf, home };
}
