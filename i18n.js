/*
 ============================================================================
  i18n.js — 🌐 Complete Language System (NO API required)
  All translations in-file. 15+ languages. Easy to extend.
 ============================================================================
*/
export const NT = ""; // No translation icon needed

// ═══════════════════════════════════════════════════════════
// LANGUAGE LIST
// ═══════════════════════════════════════════════════════════
export const LANGS = [
  ["en", "🇬🇧", "English"],
  ["bn", "🇧🇩", "বাংলা"],
  ["hi", "🇮🇳", "हिन्दी"],
  ["ur", "🇵🇰", "اردو"],
  ["ar", "🇸🇦", "العربية"],
  ["id", "🇮🇩", "Bahasa Indonesia"],
  ["ms", "🇲🇾", "Bahasa Melayu"],
  ["tr", "🇹🇷", "Türkçe"],
  ["ru", "🇷🇺", "Русский"],
  ["es", "🇪🇸", "Español"],
  ["fr", "🇫🇷", "Français"],
  ["de", "🇩🇪", "Deutsch"],
  ["pt", "🇧🇷", "Português"],
  ["vi", "🇻🇳", "Tiếng Việt"],
  ["th", "🇹🇭", "ภาษาไทย"],
  ["zh", "🇨🇳", "中文"],
  ["ja", "🇯🇵", "日本語"],
  ["ko", "🇰🇷", "한국어"],
];
export const LANG_CODES = new Set(LANGS.map(([c]) => c));

// ═══════════════════════════════════════════════════════════
// ALL UI STRINGS (keys = English; values = per-language)
// ═══════════════════════════════════════════════════════════
// Button labels — must match BTN/ABTN in bot.js EXACTLY
const T = {
  // ─── User Menu ───
  "📋 Task Submit": {
    en: "📋 Task Submit", bn: "📋 টাস্ক সাবমিট", hi: "📋 टास्क सबमिट", ur: "📋 ٹاسک جمع کریں",
    ar: "📋 إرسال المهمة", id: "📋 Kirim Tugas", ms: "📋 Hantar Tugasan", tr: "📋 Görev Gönder",
    ru: "📋 Отправить задание", es: "📋 Enviar tarea", fr: "📋 Soumettre tâche", de: "📋 Aufgabe einreichen",
    pt: "📋 Enviar tarefa", vi: "📋 Gửi nhiệm vụ", th: "📋 ส่งงาน", zh: "📋 提交任务",
    ja: "📋 タスク提出", ko: "📋 작업 제출",
  },
  "💰 Balance": {
    en: "💰 Balance", bn: "💰 ব্যালেন্স", hi: "💰 बैलेंस", ur: "💰 بیلنس",
    ar: "💰 الرصيد", id: "💰 Saldo", ms: "💰 Baki", tr: "💰 Bakiye",
    ru: "💰 Баланс", es: "💰 Saldo", fr: "💰 Solde", de: "💰 Guthaben",
    pt: "💰 Saldo", vi: "💰 Số dư", th: "💰 ยอดเงิน", zh: "💰 余额",
    ja: "💰 残高", ko: "💰 잔액",
  },
  "💸 Withdraw": {
    en: "💸 Withdraw", bn: "💸 উইথড্র", hi: "💸 निकासी", ur: "💸 نکلوائیں",
    ar: "💸 سحب", id: "💸 Tarik", ms: "💸 Pengeluaran", tr: "💸 Para Çek",
    ru: "💸 Вывод", es: "💸 Retirar", fr: "💸 Retirer", de: "💸 Abheben",
    pt: "💸 Sacar", vi: "💸 Rút tiền", th: "💰 ถอนเงิน", zh: "💸 提现",
    ja: "💸 引き出し", ko: "💸 출금",
  },
  "🏆 Leaderboard": {
    en: "🏆 Leaderboard", bn: "🏆 লিডারবোর্ড", hi: "🏆 लीडरबोर्ड", ur: "🏆 لیڈر بورڈ",
    ar: "🏆 لوحة الصدارة", id: "🏆 Peringkat", ms: "🏆 Papan Pendahulu", tr: "🏆 Liderlik Tablosu",
    ru: "🏆 Рейтинг", es: "🏆 Clasificación", fr: "🏆 Classement", de: "🏆 Rangliste",
    pt: "🏆 Classificação", vi: "🏆 Bảng xếp hạng", th: "🏆 ผู้นำ", zh: "🏆 排行榜",
    ja: "🏆 リーダーボード", ko: "🏆 리더보드",
  },
  "👤 Profile": {
    en: "👤 Profile", bn: "👤 প্রোফাইল", hi: "👤 प्रोफ़ाइल", ur: "👤 پروفائل",
    ar: "👤 الملف الشخصي", id: "👤 Profil", ms: "👤 Profil", tr: "👤 Profil",
    ru: "👤 Профиль", es: "👤 Perfil", fr: "👤 Profil", de: "👤 Profil",
    pt: "👤 Perfil", vi: "👤 Hồ sơ", th: "👤 โปรไฟล์", zh: "👤 资料",
    ja: "👤 プロフィール", ko: "👤 프로필",
  },
  "📜 History": {
    en: "📜 History", bn: "📜 হিস্টোরি", hi: "📜 इतिहास", ur: "📜 تاریخ",
    ar: "📜 السجل", id: "📜 Riwayat", ms: "📜 Sejarah", tr: "📜 Geçmiş",
    ru: "📜 История", es: "📜 Historial", fr: "📜 Historique", de: "📜 Verlauf",
    pt: "📜 Histórico", vi: "📜 Lịch sử", th: "📜 ประวัติ", zh: "📜 历史",
    ja: "📜 履歴", ko: "📜 기록",
  },
  "🎁 Refer": {
    en: "🎁 Refer", bn: "🎁 রেফার", hi: "🎁 रेफर", ur: "🎁 حوالہ",
    ar: "🎁 إحالة", id: "🎁 Referal", ms: "🎁 Rujukan", tr: "🎁 Davet",
    ru: "🎁 Реферал", es: "🎁 Referir", fr: "🎁 Parrainer", de: "🎁 Empfehlen",
    pt: "🎁 Indicar", vi: "🎁 Giới thiệu", th: "🎁 แนะนำ", zh: "🎁 推荐",
    ja: "🎁 紹介", ko: "🎁 추천",
  },
  "📱 NUMBER PANEL": {
    en: "📱 NUMBER PANEL", bn: "📱 নাম্বার প্যানেল", hi: "📱 नंबर पैनल", ur: "📱 نمبر پینل",
    ar: "📱 لوحة الأرقام", id: "📱 Panel Nomor", ms: "📱 Panel Nombor", tr: "📱 Numara Paneli",
    ru: "📱 Панель номеров", es: "📱 Panel de números", fr: "📱 Panneau numéros", de: "📱 Nummernpanel",
    pt: "📱 Painel de números", vi: "📱 Bảng số", th: "📱 แผงหมายเลข", zh: "📱 号码面板",
    ja: "📱 番号パネル", ko: "📱 번호 패널",
  },
  "🛍 ADQ-SHOP": {
    en: "🛍 ADQ-SHOP", bn: "🛍 ADQ-শপ", hi: "🛍 ADQ-शॉप", ur: "🛍 ADQ-شاپ",
    ar: "🛍 متجر ADQ", id: "🛍 ADQ-SHOP", ms: "🛍 ADQ-SHOP", tr: "🛍 ADQ-SHOP",
    ru: "🛍 ADQ-МАГАЗИН", es: "🛍 ADQ-TIENDA", fr: "🛍 ADQ-BOUTIQUE", de: "🛍 ADQ-SHOP",
    pt: "🛍 ADQ-LOJA", vi: "🛍 ADQ-SHOP", th: "🛍 ADQ-SHOP", zh: "🛍 ADQ-商店",
    ja: "🛍 ADQ-ショップ", ko: "🛍 ADQ-샵",
  },
  "🔄 Balance Transfer": {
    en: "🔄 Balance Transfer", bn: "🔄 ব্যালেন্স ট্রান্সফার", hi: "🔄 बैलेंस ट्रांसफर", ur: "🔄 بیلنس ٹرانسفر",
    ar: "🔄 تحويل الرصيد", id: "🔄 Transfer Saldo", ms: "🔄 Pindahan Baki", tr: "🔄 Bakiye Transferi",
    ru: "🔄 Перевод баланса", es: "🔄 Transferencia", fr: "🔄 Transfert", de: "🔄 Guthaben übertragen",
    pt: "🔄 Transferência", vi: "🔄 Chuyển số dư", th: "🔄 โอนยอด", zh: "🔄 余额转账",
    ja: "🔄 残高振替", ko: "🔄 잔액 이체",
  },
  "🌐 Language": {
    en: "🌐 Language", bn: "🌐 ভাষা", hi: "🌐 भाषा", ur: "🌐 زبان",
    ar: "🌐 اللغة", id: "🌐 Bahasa", ms: "🌐 Bahasa", tr: "🌐 Dil",
    ru: "🌐 Язык", es: "🌐 Idioma", fr: "🌐 Langue", de: "🌐 Sprache",
    pt: "🌐 Idioma", vi: "🌐 Ngôn ngữ", th: "🌐 ภาษา", zh: "🌐 语言",
    ja: "🌐 言語", ko: "🌐 언어",
  },
  // ─── Admin Menu ───
  "📊 Stats": {
    en: "📊 Stats", bn: "📊 স্ট্যাটস", hi: "📊 आंकड़े", ur: "📊 اعداد و شمار",
    ar: "📊 إحصائيات", id: "📊 Statistik", ms: "📊 Statistik", tr: "📊 İstatistik",
    ru: "📊 Статистика", es: "📊 Estadísticas", fr: "📊 Statistiques", de: "📊 Statistiken",
    pt: "📊 Estatísticas", vi: "📊 Thống kê", th: "📊 สถิติ", zh: "📊 统计",
    ja: "📊 統計", ko: "📊 통계",
  },
  "👥 Users": {
    en: "👥 Users", bn: "👥 ইউজার", hi: "👥 उपयोगकर्ता", ur: "👥 صارفین",
    ar: "👥 المستخدمون", id: "👥 Pengguna", ms: "👥 Pengguna", tr: "👥 Kullanıcılar",
    ru: "👥 Пользователи", es: "👥 Usuarios", fr: "👥 Utilisateurs", de: "👥 Benutzer",
    pt: "👥 Usuários", vi: "👥 Người dùng", th: "👥 ผู้ใช้", zh: "👥 用户",
    ja: "👥 ユーザー", ko: "👥 사용자",
  },
  "📥 All Files": {
    en: "📥 All Files", bn: "📥 সব ফাইল", hi: "📥 सभी फाइलें", ur: "📥 تمام فائلیں",
    ar: "📥 كل الملفات", id: "📥 Semua File", ms: "📥 Semua Fail", tr: "📥 Tüm Dosyalar",
    ru: "📥 Все файлы", es: "📥 Todos los archivos", fr: "📥 Tous les fichiers", de: "📥 Alle Dateien",
    pt: "📥 Todos os arquivos", vi: "📥 Tất cả tệp", th: "📥 ไฟล์ทั้งหมด", zh: "📥 所有文件",
    ja: "📥 すべてのファイル", ko: "📥 모든 파일",
  },
  "📢 Broadcast": {
    en: "📢 Broadcast", bn: "📢 ব্রডকাস্ট", hi: "📢 प्रसारण", ur: "📢 نشریات",
    ar: "📢 بث", id: "📢 Siaran", ms: "📢 Siaran", tr: "📢 Yayın",
    ru: "📢 Рассылка", es: "📢 Difusión", fr: "📢 Diffusion", de: "📢 Übertragung",
    pt: "📢 Transmissão", vi: "📢 Phát sóng", th: "📢 ประกาศ", zh: "📢 广播",
    ja: "📢 一斉配信", ko: "📢 방송",
  },
  "⚙️ Settings": {
    en: "⚙️ Settings", bn: "⚙️ সেটিংস", hi: "⚙️ सेटिंग्स", ur: "⚙️ ترتیبات",
    ar: "⚙️ الإعدادات", id: "⚙️ Pengaturan", ms: "⚙️ Tetapan", tr: "⚙️ Ayarlar",
    ru: "⚙️ Настройки", es: "⚙️ Ajustes", fr: "⚙️ Paramètres", de: "⚙️ Einstellungen",
    pt: "⚙️ Configurações", vi: "⚙️ Cài đặt", th: "⚙️ ตั้งค่า", zh: "⚙️ 设置",
    ja: "⚙️ 設定", ko: "⚙️ 설정",
  },
  "🎯 Tasks": {
    en: "🎯 Tasks", bn: "🎯 টাস্ক", hi: "🎯 कार्य", ur: "🎯 کام",
    ar: "🎯 المهام", id: "🎯 Tugas", ms: "🎯 Tugasan", tr: "🎯 Görevler",
    ru: "🎯 Задания", es: "🎯 Tareas", fr: "🎯 Tâches", de: "🎯 Aufgaben",
    pt: "🎯 Tarefas", vi: "🎯 Nhiệm vụ", th: "🎯 งาน", zh: "🎯 任务",
    ja: "🎯 タスク", ko: "🎯 작업",
  },
  "👤 User Manage": {
    en: "👤 User Manage", bn: "👤 ইউজার ম্যানেজ", hi: "👤 उपयोगकर्ता प्रबंधन", ur: "👤 صارف کا انتظام",
    ar: "👤 إدارة المستخدمين", id: "👤 Kelola Pengguna", ms: "👤 Urus Pengguna", tr: "👤 Kullanıcı Yönetimi",
    ru: "👤 Управление", es: "👤 Gestionar usuarios", fr: "👤 Gérer utilisateurs", de: "👤 Benutzer verwalten",
    pt: "👤 Gerenciar usuários", vi: "👤 Quản lý người dùng", th: "👤 จัดการผู้ใช้", zh: "👤 用户管理",
    ja: "👤 ユーザー管理", ko: "👤 사용자 관리",
  },
  "🔙 User Menu": {
    en: "🔙 User Menu", bn: "🔙 ইউজার মেনু", hi: "🔙 यूज़र मेनू", ur: "🔙 صارف مینو",
    ar: "🔙 قائمة المستخدم", id: "🔙 Menu Pengguna", ms: "🔙 Menu Pengguna", tr: "🔙 Kullanıcı Menüsü",
    ru: "🔙 Меню пользователя", es: "🔙 Menú usuario", fr: "🔙 Menu utilisateur", de: "🔙 Benutzermenü",
    pt: "🔙 Menu usuário", vi: "🔙 Menu người dùng", th: "🔙 เมนูผู้ใช้", zh: "🔙 用户菜单",
    ja: "🔙 ユーザーメニュー", ko: "🔙 사용자 메뉴",
  },
  "🛠️ Admin Panel": {
    en: "🛠️ Admin Panel", bn: "🛠️ অ্যাডমিন প্যানেল", hi: "🛠️ एडमिन पैनल", ur: "🛠️ ایڈمن پینل",
    ar: "🛠️ لوحة الإدارة", id: "🛠️ Panel Admin", ms: "🛠️ Panel Admin", tr: "🛠️ Yönetici Paneli",
    ru: "🛠️ Админ-панель", es: "🛠️ Panel Admin", fr: "🛠️ Panneau admin", de: "🛠️ Admin-Panel",
    pt: "🛠️ Painel Admin", vi: "🛠️ Bảng quản trị", th: "🛠️ แผงผู้ดูแล", zh: "🛠️ 管理面板",
    ja: "🛠️ 管理パネル", ko: "🛠️ 관리자 패널",
  },
  "📱 OTP Admin": {
    en: "📱 OTP Admin", bn: "📱 OTP অ্যাডমিন", hi: "📱 OTP एडमिन", ur: "📱 OTP ایڈمن",
    ar: "📱 OTP إدارة", id: "📱 Admin OTP", ms: "📱 Admin OTP", tr: "📱 OTP Yönetici",
    ru: "📱 OTP Админ", es: "📱 Admin OTP", fr: "📱 Admin OTP", de: "📱 OTP-Admin",
    pt: "📱 Admin OTP", vi: "📱 Quản trị OTP", th: "📱 ผู้ดูแล OTP", zh: "📱 OTP 管理",
    ja: "📱 OTP管理", ko: "📱 OTP 관리자",
  },
  "👮 Sub Admins": {
    en: "👮 Sub Admins", bn: "👮 সাব অ্যাডমিন", hi: "👮 उप एडमिन", ur: "👮 ذیلی ایڈمن",
    ar: "👮 مشرفون فرعيون", id: "👮 Sub Admin", ms: "👮 Sub Admin", tr: "👮 Alt Yönetici",
    ru: "👮 Субадмины", es: "👮 Sub Admins", fr: "👮 Sous-admins", de: "👮 Sub-Admins",
    pt: "👮 Sub Admins", vi: "👮 Quản trị phụ", th: "👮 ผู้ดูแลย่อย", zh: "👮 子管理员",
    ja: "👮 サブ管理者", ko: "👮 하위 관리자",
  },
  // ─── Common UI ───
  "⬅️ Back": {
    en: "⬅️ Back", bn: "⬅️ ফিরে যান", hi: "⬅️ वापस", ur: "⬅️ واپس",
    ar: "⬅️ رجوع", id: "⬅️ Kembali", ms: "⬅️ Kembali", tr: "⬅️ Geri",
    ru: "⬅️ Назад", es: "⬅️ Atrás", fr: "⬅️ Retour", de: "⬅️ Zurück",
    pt: "⬅️ Voltar", vi: "⬅️ Quay lại", th: "⬅️ กลับ", zh: "⬅️ 返回",
    ja: "⬅️ 戻る", ko: "⬅️ 뒤로",
  },
  "✅ Confirm": {
    en: "✅ Confirm", bn: "✅ নিশ্চিত", hi: "✅ पुष्टि", ur: "✅ تصدیق",
    ar: "✅ تأكيد", id: "✅ Konfirmasi", ms: "✅ Sahkan", tr: "✅ Onayla",
    ru: "✅ Подтвердить", es: "✅ Confirmar", fr: "✅ Confirmer", de: "✅ Bestätigen",
    pt: "✅ Confirmar", vi: "✅ Xác nhận", th: "✅ ยืนยัน", zh: "✅ 确认",
    ja: "✅ 確認", ko: "✅ 확인",
  },
  "❌ Cancel": {
    en: "❌ Cancel", bn: "❌ বাতিল", hi: "❌ रद्द", ur: "❌ منسوخ",
    ar: "❌ إلغاء", id: "❌ Batal", ms: "❌ Batal", tr: "❌ İptal",
    ru: "❌ Отмена", es: "❌ Cancelar", fr: "❌ Annuler", de: "❌ Abbrechen",
    pt: "❌ Cancelar", vi: "❌ Hủy", th: "❌ ยกเลิก", zh: "❌ 取消",
    ja: "❌ キャンセル", ko: "❌ 취소",
  },
  "🔄 Refresh": {
    en: "🔄 Refresh", bn: "🔄 রিফ্রেশ", hi: "🔄 रिफ्रेश", ur: "🔄 ریفریش",
    ar: "🔄 تحديث", id: "🔄 Segarkan", ms: "🔄 Muat semula", tr: "🔄 Yenile",
    ru: "🔄 Обновить", es: "🔄 Actualizar", fr: "🔄 Actualiser", de: "🔄 Aktualisieren",
    pt: "🔄 Atualizar", vi: "🔄 Làm mới", th: "🔄 รีเฟรช", zh: "🔄 刷新",
    ja: "🔄 更新", ko: "🔄 새로고침",
  },
};

// ═══════════════════════════════════════════════════════════
// ENGINE
// ═══════════════════════════════════════════════════════════
export function createI18n({ db, labels }) {
  const cache = new Map(); // uid → lang
  const reverse = new Map(); // lang → Map(translatedLabel → englishLabel)
  const labelsSet = labels || new Set(Object.keys(T));

  function buildReverse(lang) {
    const m = new Map();
    for (const [en, tr] of Object.entries(T)) {
      const v = tr[lang];
      if (v && v !== en) m.set(v, en);
    }
    reverse.set(lang, m);
  }

  const getLang = async (id) => {
    if (cache.has(id)) return cache.get(id);
    try {
      const s = await db.collection("users").doc(String(id)).get();
      const l = (s.exists && s.data().lang) || "en";
      cache.set(id, l);
      return l;
    } catch {
      return "en";
    }
  };

  const setLang = (id, l) => {
    if (LANG_CODES.has(l)) cache.set(String(id), l);
  };

  // Translate a single string
  const t = (key, lang = "en") => {
    const entry = T[key];
    if (!entry) return key;
    return entry[lang] || entry.en || key;
  };

  // Translate all known menu labels in a text
  const tText = (text, lang = "en") => {
    if (lang === "en") return text;
    if (!reverse.has(lang)) buildReverse(lang);
    const rmap = reverse.get(lang);
    // Replace translated back to english so handlers work
    let out = text;
    for (const [translated, en] of rmap) {
      if (out.includes(translated)) out = out.split(translated).join(en);
    }
    return out;
  };

  // Middleware: translate incoming buttons (translated → english)
  const middleware = async (ctx, next) => {
    if (ctx.message?.text) {
      const lang = await getLang(ctx.from?.id);
      if (lang !== "en") {
        const orig = ctx.message.text;
        const trans = tText(orig, lang);
        if (trans !== orig) ctx.message.text = trans;
      }
    }
    return next();
  };

  const diag = async () => ({
    totalLangs: LANGS.length,
    totalStrings: Object.keys(T).length,
    officialKey: false,
    en: "in-file",
    hi: "in-file",
    lastErr: null,
  });

  return { t, tText, getLang, setLang, middleware, diag, T, LANGS };
}

// ═══════════════════════════════════════════════════════════
// LANGUAGE PICKER KEYBOARD
// ═══════════════════════════════════════════════════════════
import { Markup } from "telegraf";
export function langKb(currentLang = "en") {
  const ib = (text, data, style) => ({ text, callback_data: data, style });
  const btns = LANGS.map(([code, flag, name]) =>
    ib(
      `${flag} ${name}${code === currentLang ? " ✓" : ""}`,
      `lang:${code}`,
      code === "en" || code === "bn" ? "success" : "primary"
    )
  );
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  return Markup.inlineKeyboard(rows);
}

export const langPickerText = (current = "en") =>
  `╭───「 🌐 <b>Language · ভাষা</b> 」\n│\n` +
  `│  🎯 Choose your language\n` +
  `│  🌍 ${LANGS.length} languages available\n` +
  `│  📌 Current: <b>${{ en: "English" }[current] || current}</b>\n` +
  `╰──────────────────────────`;
