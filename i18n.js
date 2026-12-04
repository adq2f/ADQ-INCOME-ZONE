/*
 ============================================================================
  i18n.js — 🌐 ONE-FILE LANGUAGE SYSTEM  (কোনো API / ইন্টারনেট লাগে না)
  • ১৮টি ভাষা: en bn hi ur ar id ms tr ru es fr de pt vi th zh ja ko
  • বটের পাঠানো প্রতিটা মেসেজ/বাটন Telegram-এ যাওয়ার ঠিক আগে এখান থেকে অনুবাদ হয়
  • ইউজারের পাঠানো (অনুবাদ করা) মেনু বাটন আবার আসল বাটনে ফিরিয়ে দেওয়া হয়
  • নতুন লেখা যোগ করতে নিচে LABEL_ROWS / PHRASE_ROWS-এ একটা লাইন বসান
  • কোন লেখা এখনো অনুবাদ হয়নি দেখতে: /i18nmiss (Admin)

  সারির ফরম্যাট (১৮টা ঘর, | দিয়ে আলাদা, এই ক্রমে):
  en|bn|hi|ur|ar|id|ms|tr|ru|es|fr|de|pt|vi|th|zh|ja|ko
  ফাঁকা ঘর = আসল লেখাই থাকবে। PHRASE-এর ক্ষেত্রে ফাঁকা হলে English ব্যবহার হয়।
 ============================================================================
*/
import { AsyncLocalStorage } from "node:async_hooks";
import { Telegram, Markup } from "telegraf";

export const NT = "";

export const LANGS = [
  ["en", "🇬🇧", "English"], ["bn", "🇧🇩", "বাংলা"], ["hi", "🇮🇳", "हिन्दी"], ["ur", "🇵🇰", "اردو"],
  ["ar", "🇸🇦", "العربية"], ["id", "🇮🇩", "Bahasa Indonesia"], ["ms", "🇲🇾", "Bahasa Melayu"], ["tr", "🇹🇷", "Türkçe"],
  ["ru", "🇷🇺", "Русский"], ["es", "🇪🇸", "Español"], ["fr", "🇫🇷", "Français"], ["de", "🇩🇪", "Deutsch"],
  ["pt", "🇧🇷", "Português"], ["vi", "🇻🇳", "Tiếng Việt"], ["th", "🇹🇭", "ภาษาไทย"], ["zh", "🇨🇳", "中文"],
  ["ja", "🇯🇵", "日本語"], ["ko", "🇰🇷", "한국어"],
];
export const LANG_CODES = new Set(LANGS.map(([c]) => c));
const ORDER = LANGS.map(([c]) => c);

/* ════════════════════════════════════════════════════════════════════
   ১) বাটনের শব্দ  (key = English; emoji আলাদা থাকে, শুধু শব্দ অনুবাদ হয়)
   ════════════════════════════════════════════════════════════════════ */
const LABEL_ROWS = [
  ["Task Submit", "|টাস্ক সাবমিট|टास्क सबमिट|ٹاسک جمع کریں|إرسال المهمة|Kirim Tugas|Hantar Tugasan|Görev Gönder|Отправить задание|Enviar tarea|Soumettre une tâche|Aufgabe einreichen|Enviar tarefa|Gửi nhiệm vụ|ส่งงาน|提交任务|タスク提出|작업 제출"],
  ["Balance", "|ব্যালেন্স|बैलेंस|بیلنس|الرصيد|Saldo|Baki|Bakiye|Баланс|Saldo|Solde|Guthaben|Saldo|Số dư|ยอดเงิน|余额|残高|잔액"],
  ["Withdraw", "|উইথড্র|निकासी|نکلوائیں|سحب|Tarik|Pengeluaran|Para Çek|Вывод|Retirar|Retirer|Abheben|Sacar|Rút tiền|ถอนเงิน|提现|引き出し|출금"],
  ["Leaderboard", "|লিডারবোর্ড|लीडरबोर्ड|لیڈر بورڈ|لوحة الصدارة|Peringkat|Papan Pendahulu|Liderlik Tablosu|Рейтинг|Clasificación|Classement|Rangliste|Classificação|Bảng xếp hạng|ผู้นำ|排行榜|リーダーボード|리더보드"],
  ["Profile", "|প্রোফাইল|प्रोफ़ाइल|پروفائل|الملف الشخصي|Profil|Profil|Profil|Профиль|Perfil|Profil|Profil|Perfil|Hồ sơ|โปรไฟล์|资料|プロフィール|프로필"],
  ["History", "|হিস্টোরি|इतिहास|تاریخ|السجل|Riwayat|Sejarah|Geçmiş|История|Historial|Historique|Verlauf|Histórico|Lịch sử|ประวัติ|历史|履歴|기록"],
  ["Refer", "|রেফার|रेफर|حوالہ|إحالة|Referal|Rujukan|Davet|Реферал|Referir|Parrainer|Empfehlen|Indicar|Giới thiệu|แนะนำ|推荐|紹介|추천"],
  ["NUMBER PANEL", "|নাম্বার প্যানেল|नंबर पैनल|نمبر پینل|لوحة الأرقام|Panel Nomor|Panel Nombor|Numara Paneli|Панель номеров|Panel de números|Panneau numéros|Nummernpanel|Painel de números|Bảng số|แผงหมายเลข|号码面板|番号パネル|번호 패널"],
  ["ADQ-SHOP", "|ADQ-শপ|ADQ-शॉप|ADQ-شاپ|متجر ADQ|ADQ-SHOP|ADQ-SHOP|ADQ-SHOP|ADQ-МАГАЗИН|ADQ-TIENDA|ADQ-BOUTIQUE|ADQ-SHOP|ADQ-LOJA|ADQ-SHOP|ADQ-SHOP|ADQ-商店|ADQ-ショップ|ADQ-샵"],
  ["Balance Transfer", "|ব্যালেন্স ট্রান্সফার|बैलेंस ट्रांसफर|بیلنس ٹرانسفر|تحويل الرصيد|Transfer Saldo|Pindahan Baki|Bakiye Transferi|Перевод баланса|Transferencia|Transfert|Guthaben übertragen|Transferência|Chuyển số dư|โอนยอด|余额转账|残高振替|잔액 이체"],
  ["Language", "|ভাষা|भाषा|زبان|اللغة|Bahasa|Bahasa|Dil|Язык|Idioma|Langue|Sprache|Idioma|Ngôn ngữ|ภาษา|语言|言語|언어"],
  ["Admin Panel", "|অ্যাডমিন প্যানেল|एडमिन पैनल|ایڈمن پینل|لوحة الإدارة|Panel Admin|Panel Admin|Yönetici Paneli|Админ-панель|Panel Admin|Panneau admin|Admin-Panel|Painel Admin|Bảng quản trị|แผงผู้ดูแล|管理面板|管理パネル|관리자 패널"],
  ["Back", "|ফিরে যান|वापस|واپس|رجوع|Kembali|Kembali|Geri|Назад|Atrás|Retour|Zurück|Voltar|Quay lại|กลับ|返回|戻る|뒤로"],
  ["Cancel", "|বাতিল|रद्द करें|منسوخ|إلغاء|Batal|Batal|İptal|Отмена|Cancelar|Annuler|Abbrechen|Cancelar|Hủy|ยกเลิก|取消|キャンセル|취소"],
  ["Confirm", "|নিশ্চিত করুন|पुष्टि करें|تصدیق کریں|تأكيد|Konfirmasi|Sahkan|Onayla|Подтвердить|Confirmar|Confirmer|Bestätigen|Confirmar|Xác nhận|ยืนยัน|确认|確認|확인"],
  ["Refresh", "|রিফ্রেশ|रिफ्रेश|ریفریش|تحديث|Segarkan|Muat semula|Yenile|Обновить|Actualizar|Actualiser|Aktualisieren|Atualizar|Làm mới|รีเฟรช|刷新|更新|새로고침"],
  ["Products", "|প্রোডাক্ট|उत्पाद|مصنوعات|المنتجات|Produk|Produk|Ürünler|Товары|Productos|Produits|Produkte|Produtos|Sản phẩm|สินค้า|商品|商品|상품"],
  ["Deposit", "|ডিপোজিট|जमा करें|ڈپازٹ|إيداع|Deposit|Deposit|Para Yatır|Пополнить|Depositar|Dépôt|Einzahlen|Depositar|Nạp tiền|ฝากเงิน|充值|入金|입금"],
  ["Transfer", "|ট্রান্সফার|ट्रांसफर|ٹرانسفر|تحويل|Transfer|Pindah|Transfer|Перевод|Transferir|Transférer|Übertragen|Transferir|Chuyển|โอน|转账|振替|이체"],
  ["My Orders", "|আমার অর্ডার|मेरे ऑर्डर|میرے آرڈرز|طلباتي|Pesanan Saya|Pesanan Saya|Siparişlerim|Мои заказы|Mis pedidos|Mes commandes|Meine Bestellungen|Meus pedidos|Đơn hàng của tôi|คำสั่งซื้อของฉัน|我的订单|注文履歴|내 주문"],
  ["Get Number", "|নাম্বার নিন|नंबर लें|نمبر حاصل کریں|احصل على رقم|Ambil Nomor|Dapatkan Nombor|Numara Al|Получить номер|Obtener número|Obtenir un numéro|Nummer holen|Obter número|Lấy số|รับหมายเลข|获取号码|番号を取得|번호 받기"],
  ["Custom Range", "|কাস্টম রেঞ্জ|कस्टम रेंज|کسٹم رینج|نطاق مخصص|Rentang Kustom|Julat Tersuai|Özel Aralık|Свой диапазон|Rango propio|Plage perso|Eigener Bereich|Faixa própria|Dải tùy chỉnh|ช่วงกำหนดเอง|自定义号段|カスタムレンジ|사용자 범위"],
  ["Search OTP", "|OTP খুঁজুন|OTP खोजें|OTP تلاش کریں|بحث OTP|Cari OTP|Cari OTP|OTP Ara|Поиск OTP|Buscar OTP|Chercher OTP|OTP suchen|Buscar OTP|Tìm OTP|ค้นหา OTP|搜索 OTP|OTP検索|OTP 검색"],
  ["Live Traffic", "|লাইভ ট্রাফিক|लाइव ट्रैफ़िक|لائیو ٹریفک|حركة مباشرة|Lalu Lintas Langsung|Trafik Langsung|Canlı Trafik|Живой трафик|Tráfico en vivo|Trafic en direct|Live-Traffic|Tráfego ao vivo|Lưu lượng trực tiếp|ทราฟฟิกสด|实时流量|ライブトラフィック|실시간 트래픽"],
  ["OTP Withdraw", "|OTP উইথড্র|OTP निकासी|OTP نکلوائیں|سحب OTP|Tarik OTP|Pengeluaran OTP|OTP Çek|Вывод OTP|Retirar OTP|Retrait OTP|OTP abheben|Sacar OTP|Rút OTP|ถอน OTP|OTP 提现|OTP出金|OTP 출금"],
  ["Change Number", "|নাম্বার বদলান|नंबर बदलें|نمبر بدلیں|تغيير الرقم|Ganti Nomor|Tukar Nombor|Numarayı Değiştir|Сменить номер|Cambiar número|Changer de numéro|Nummer ändern|Trocar número|Đổi số|เปลี่ยนหมายเลข|更换号码|番号を変更|번호 변경"],
  ["Change Country", "|দেশ বদলান|देश बदलें|ملک بدلیں|تغيير الدولة|Ganti Negara|Tukar Negara|Ülkeyi Değiştir|Сменить страну|Cambiar país|Changer de pays|Land ändern|Trocar país|Đổi quốc gia|เปลี่ยนประเทศ|更换国家|国を変更|국가 변경"],
  ["Try Again", "|আবার চেষ্টা|फिर कोशिश करें|دوبارہ کوشش کریں|حاول مجددًا|Coba Lagi|Cuba Lagi|Tekrar Dene|Повторить|Reintentar|Réessayer|Erneut versuchen|Tentar de novo|Thử lại|ลองอีกครั้ง|重试|再試行|다시 시도"],
  ["Retry", "|আবার চেষ্টা|फिर कोशिश करें|دوبارہ کوشش کریں|حاول مجددًا|Coba Lagi|Cuba Lagi|Tekrar Dene|Повторить|Reintentar|Réessayer|Erneut versuchen|Tentar de novo|Thử lại|ลองอีกครั้ง|重试|再試行|다시 시도"],
  ["Shop", "|শপ|शॉप|شاپ|المتجر|Toko|Kedai|Mağaza|Магазин|Tienda|Boutique|Shop|Loja|Cửa hàng|ร้านค้า|商店|ショップ|상점"],
  ["Items", "|আইটেম|आइटम|آئٹمز|العناصر|Item|Item|Öğeler|Товары|Artículos|Articles|Artikel|Itens|Mục|รายการ|项目|アイテム|항목"],
  ["Purchase", "|কিনুন|खरीदें|خریدیں|شراء|Beli|Beli|Satın Al|Купить|Comprar|Acheter|Kaufen|Comprar|Mua|ซื้อ|购买|購入|구매"],
  ["Confirm Purchase", "|কেনা নিশ্চিত করুন|खरीद की पुष्टि करें|خریداری کی تصدیق|تأكيد الشراء|Konfirmasi Pembelian|Sahkan Pembelian|Satın Almayı Onayla|Подтвердить покупку|Confirmar compra|Confirmer l'achat|Kauf bestätigen|Confirmar compra|Xác nhận mua|ยืนยันการซื้อ|确认购买|購入を確認|구매 확인"],
];

/* ════════════════════════════════════════════════════════════════════
   ২) বাক্য / লেখার অংশ  (key = বাংলা; একাধিক রূপ ~ দিয়ে)
   বড় বাক্য আগে মেলে, ছোট শব্দ পরে — তাই ছোটগুলো নিরাপদে রাখা যায়।
   ════════════════════════════════════════════════════════════════════ */
const PHRASE_ROWS = [
  ["আগে /start দিয়ে অ্যাকাউন্ট তৈরি করুন।", "Please create your account with /start first.||पहले /start से अकाउंट बनाएं।|پہلے /start سے اکاؤنٹ بنائیں۔|أنشئ حسابك أولاً عبر /start.|Buat akun dulu dengan /start.|Buat akaun dahulu dengan /start.|Önce /start ile hesap oluşturun.|Сначала создайте аккаунт через /start.|Primero crea tu cuenta con /start.|Créez d'abord votre compte avec /start.|Erstelle zuerst ein Konto mit /start.|Crie sua conta primeiro com /start.|Hãy tạo tài khoản bằng /start trước.|สร้างบัญชีด้วย /start ก่อน|请先用 /start 创建账户。|まず /start でアカウントを作成してください。|먼저 /start 로 계정을 만드세요."],
  ["কিছু একটা সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।", "Something went wrong. Please try again shortly.||कुछ गड़बड़ हुई। थोड़ी देर बाद फिर कोशिश करें।|کچھ غلط ہو گیا۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔|حدث خطأ. حاول مرة أخرى بعد قليل.|Terjadi masalah. Coba lagi sebentar lagi.|Berlaku masalah. Cuba sebentar lagi.|Bir sorun oluştu. Biraz sonra tekrar deneyin.|Что-то пошло не так. Повторите позже.|Algo salió mal. Inténtalo de nuevo en un momento.|Un problème est survenu. Réessayez plus tard.|Etwas ist schiefgelaufen. Bitte später erneut versuchen.|Algo deu errado. Tente novamente em breve.|Đã xảy ra lỗi. Vui lòng thử lại sau.|เกิดข้อผิดพลาด โปรดลองใหม่ภายหลัง|出错了，请稍后再试。|問題が発生しました。しばらくしてからもう一度お試しください。|문제가 발생했습니다. 잠시 후 다시 시도하세요."],
  ["বুঝতে পারিনি। নিচের মেনু ব্যবহার করুন অথবা /menu দিন।", "Sorry, I didn't understand. Use the menu below or send /menu.||समझ नहीं आया। नीचे का मेनू इस्तेमाल करें या /menu भेजें।|سمجھ نہیں آیا۔ نیچے مینو استعمال کریں یا /menu بھیجیں۔|لم أفهم. استخدم القائمة أدناه أو أرسل /menu.|Saya tidak mengerti. Gunakan menu di bawah atau kirim /menu.|Saya tidak faham. Gunakan menu di bawah atau hantar /menu.|Anlayamadım. Aşağıdaki menüyü kullanın veya /menu gönderin.|Не понял. Используйте меню ниже или отправьте /menu.|No entendí. Usa el menú de abajo o envía /menu.|Je n'ai pas compris. Utilisez le menu ci-dessous ou envoyez /menu.|Das habe ich nicht verstanden. Nutze das Menü unten oder sende /menu.|Não entendi. Use o menu abaixo ou envie /menu.|Mình chưa hiểu. Hãy dùng menu bên dưới hoặc gửi /menu.|ไม่เข้าใจ โปรดใช้เมนูด้านล่างหรือส่ง /menu|没听懂。请使用下方菜单或发送 /menu。|理解できませんでした。下のメニューを使うか /menu を送ってください。|이해하지 못했어요. 아래 메뉴를 사용하거나 /menu 를 보내세요."],
  ["শীঘ্রই পেমেন্ট পাবেন। ধন্যবাদ!", "You will receive your payment soon. Thank you!||जल्द ही भुगतान मिलेगा। धन्यवाद!|جلد ادائیگی مل جائے گی۔ شکریہ!|ستستلم دفعتك قريبًا. شكرًا!|Pembayaran segera diterima. Terima kasih!|Bayaran akan diterima tidak lama lagi. Terima kasih!|Ödemeniz yakında gelecek. Teşekkürler!|Вы скоро получите выплату. Спасибо!|Recibirás tu pago pronto. ¡Gracias!|Vous recevrez bientôt votre paiement. Merci !|Du erhältst deine Zahlung bald. Danke!|Você receberá o pagamento em breve. Obrigado!|Bạn sẽ sớm nhận được tiền. Cảm ơn!|คุณจะได้รับเงินเร็ว ๆ นี้ ขอบคุณ!|您很快会收到付款，谢谢！|まもなくお支払いします。ありがとうございます！|곧 결제가 완료됩니다. 감사합니다!"],
  ["বন্ধুকে আপনার লিংক দিন — সে Good Account দিলে বা OTP নিলে আপনি কমিশন পাবেন!", "Share your link with a friend — you earn a commission when they submit good accounts or receive OTPs!||दोस्त को अपना लिंक दें — वह गुड अकाउंट दे या OTP ले तो आपको कमीशन मिलेगा!|دوست کو اپنا لنک دیں — وہ اچھے اکاؤنٹ دے یا OTP لے تو آپ کو کمیشن ملے گا!|شارك رابطك مع صديق — تحصل على عمولة عندما يرسل حسابات جيدة أو يستلم OTP!|Bagikan tautanmu ke teman — kamu dapat komisi saat dia mengirim akun bagus atau menerima OTP!|Kongsi pautan anda dengan rakan — dapat komisen bila dia hantar akaun baik atau terima OTP!|Linkini arkadaşınla paylaş — iyi hesap gönderdiğinde veya OTP aldığında komisyon kazanırsın!|Поделитесь ссылкой с другом — вы получите комиссию, когда он сдаст хорошие аккаунты или получит OTP!|Comparte tu enlace con un amigo — ganas comisión cuando envíe cuentas buenas o reciba OTP.|Partagez votre lien avec un ami — vous gagnez une commission quand il envoie de bons comptes ou reçoit des OTP !|Teile deinen Link mit einem Freund — du erhältst Provision, wenn er gute Konten einreicht oder OTPs erhält!"],
  ["নাম্বার আনা হচ্ছে, একটু অপেক্ষা করুন…", "Getting your number, please wait…||नंबर लाया जा रहा है, कृपया प्रतीक्षा करें…|نمبر لایا جا رہا ہے، انتظار کریں…|جارٍ جلب الرقم، انتظر قليلًا…|Mengambil nomor, mohon tunggu…|Mengambil nombor, sila tunggu…|Numara alınıyor, lütfen bekleyin…|Получаем номер, подождите…|Obteniendo tu número, espera…|Récupération du numéro, patientez…|Nummer wird geholt, bitte warten…|Obtendo o número, aguarde…|Đang lấy số, vui lòng đợi…|กำลังรับหมายเลข โปรดรอ…|正在获取号码，请稍候…|番号を取得中です。お待ちください…|번호를 가져오는 중입니다…"],
  ["নাম্বারে ট্যাপ করলেই কপি হবে", "Tap a number to copy it||नंबर पर टैप करके कॉपी करें|نمبر پر ٹیپ کر کے کاپی کریں|اضغط على الرقم لنسخه|Ketuk nomor untuk menyalin|Ketik nombor untuk salin|Kopyalamak için numaraya dokunun|Нажмите на номер, чтобы скопировать|Toca un número para copiarlo|Touchez un numéro pour le copier|Tippe auf eine Nummer zum Kopieren|Toque em um número para copiar|Chạm vào số để sao chép|แตะหมายเลขเพื่อคัดลอก|点击号码即可复制|番号をタップしてコピー|번호를 탭하면 복사됩니다"],
  ["রেঞ্জে চাপলেই নাম্বার পাবেন", "Tap a range to get a number||रेंज पर टैप करें, नंबर मिल जाएगा|رینج پر ٹیپ کریں، نمبر مل جائے گا|اضغط على النطاق لتحصل على رقم|Ketuk rentang untuk dapat nomor|Ketik julat untuk dapat nombor|Numara için bir aralığa dokunun|Нажмите на диапазон, чтобы получить номер|Toca un rango para obtener un número|Touchez une plage pour obtenir un numéro|Tippe auf einen Bereich für eine Nummer|Toque numa faixa para obter um número|Chạm vào dải để lấy số|แตะช่วงเพื่อรับหมายเลข|点击号段即可获取号码|レンジをタップして番号を取得|범위를 탭하면 번호를 받습니다"],
  ["এই রেঞ্জে এখন নাম্বার নেই।", "There are no numbers in this range right now.||इस रेंज में अभी नंबर नहीं हैं।|اس رینج میں ابھی نمبر نہیں ہیں۔|لا توجد أرقام في هذا النطاق الآن.|Tidak ada nomor di rentang ini saat ini.|Tiada nombor dalam julat ini sekarang.|Bu aralıkta şu an numara yok.|В этом диапазоне сейчас нет номеров.|No hay números en este rango ahora.|Aucun numéro dans cette plage pour l'instant.|Derzeit keine Nummern in diesem Bereich.|Não há números nesta faixa agora.|Hiện không có số nào trong dải này.|ตอนนี้ไม่มีหมายเลขในช่วงนี้|该号段暂无号码。|このレンジには現在番号がありません。|이 범위에는 지금 번호가 없습니다."],
  ["OTP-র অপেক্ষায়…", "Waiting for OTP…||OTP का इंतज़ार…|OTP کا انتظار…|بانتظار OTP…|Menunggu OTP…|Menunggu OTP…|OTP bekleniyor…|Ожидание OTP…|Esperando OTP…|En attente de l'OTP…|Warte auf OTP…|Aguardando OTP…|Đang chờ OTP…|กำลังรอ OTP…|等待 OTP…|OTP待機中…|OTP 대기 중…"],
  ["এই প্যানেল এখন বন্ধ আছে।", "This panel is currently closed.||यह पैनल अभी बंद है।|یہ پینل ابھی بند ہے۔|هذه اللوحة مغلقة حاليًا.|Panel ini sedang ditutup.|Panel ini sedang ditutup.|Bu panel şu an kapalı.|Эта панель сейчас закрыта.|Este panel está cerrado ahora.|Ce panneau est fermé pour le moment.|Dieses Panel ist derzeit geschlossen.|Este painel está fechado no momento.|Bảng này đang đóng.|แผงนี้ปิดอยู่|此面板暂时关闭。|このパネルは現在閉鎖中です。|이 패널은 현재 닫혀 있습니다."],
  ["Number Panel এখন বন্ধ আছে।", "Number Panel is currently closed.||नंबर पैनल अभी बंद है।|نمبر پینل ابھی بند ہے۔|لوحة الأرقام مغلقة حاليًا.|Panel Nomor sedang ditutup.|Panel Nombor sedang ditutup.|Numara Paneli şu an kapalı.|Панель номеров сейчас закрыта.|El panel de números está cerrado.|Le panneau numéros est fermé.|Das Nummernpanel ist geschlossen.|O painel de números está fechado.|Bảng số đang đóng.|แผงหมายเลขปิดอยู่|号码面板暂时关闭。|番号パネルは現在閉鎖中です。|번호 패널이 닫혀 있습니다."],
  ["আপনার Number Panel অ্যাক্সেস বন্ধ করা হয়েছে।", "Your Number Panel access has been disabled.||आपका नंबर पैनल एक्सेस बंद कर दिया गया है।|آپ کا نمبر پینل رسائی بند کر دی گئی ہے۔|تم إيقاف وصولك إلى لوحة الأرقام.|Akses Panel Nomor Anda dinonaktifkan.|Akses Panel Nombor anda dinyahaktifkan.|Numara Paneli erişiminiz kapatıldı.|Ваш доступ к панели номеров отключён.|Se desactivó tu acceso al panel de números.|Votre accès au panneau numéros est désactivé.|Dein Zugriff auf das Nummernpanel wurde deaktiviert.|Seu acesso ao painel de números foi desativado.|Quyền truy cập bảng số của bạn đã bị tắt.|ปิดการเข้าถึงแผงหมายเลขของคุณแล้ว|您的号码面板权限已被关闭。|番号パネルへのアクセスが無効になりました。|번호 패널 접근이 비활성화되었습니다."],
  ["ফাইল সফলভাবে সাবমিট হয়েছে!", "File submitted successfully!||फ़ाइल सफलतापूर्वक जमा हुई!|فائل کامیابی سے جمع ہو گئی!|تم إرسال الملف بنجاح!|File berhasil dikirim!|Fail berjaya dihantar!|Dosya başarıyla gönderildi!|Файл успешно отправлен!|¡Archivo enviado con éxito!|Fichier soumis avec succès !|Datei erfolgreich eingereicht!|Arquivo enviado com sucesso!|Đã gửi tệp thành công!|ส่งไฟล์สำเร็จ!|文件提交成功！|ファイルを提出しました！|파일이 제출되었습니다!"],
  ["Admin approve করার অপেক্ষায়।", "Waiting for admin approval.||एडमिन की मंज़ूरी का इंतज़ार।|ایڈمن کی منظوری کا انتظار۔|بانتظار موافقة المشرف.|Menunggu persetujuan admin.|Menunggu kelulusan admin.|Yönetici onayı bekleniyor.|Ожидает подтверждения администратора.|Esperando aprobación del admin.|En attente de l'approbation de l'admin.|Wartet auf Admin-Freigabe.|Aguardando aprovação do admin.|Đang chờ quản trị viên duyệt.|รอแอดมินอนุมัติ|等待管理员审核。|管理者の承認待ちです。|관리자 승인 대기 중입니다."],
  ["যেটা কিনতে চান সেটা বেছে নিন:", "Choose what you want to buy:||जो खरीदना है उसे चुनें:|جو خریدنا ہے اسے چنیں:|اختر ما تريد شراءه:|Pilih yang ingin dibeli:|Pilih yang anda mahu beli:|Satın almak istediğinizi seçin:|Выберите, что хотите купить:|Elige lo que quieres comprar:|Choisissez ce que vous voulez acheter :|Wähle, was du kaufen möchtest:|Escolha o que deseja comprar:|Chọn thứ bạn muốn mua:|เลือกสิ่งที่ต้องการซื้อ:|请选择要购买的商品：|購入したいものを選んでください：|구매할 항목을 선택하세요:"],
  ["আপনি এখনো কিছু কেনেননি।", "You haven't bought anything yet.||आपने अभी कुछ नहीं खरीदा।|آپ نے ابھی کچھ نہیں خریدا۔|لم تشترِ شيئًا بعد.|Kamu belum membeli apa pun.|Anda belum membeli apa-apa.|Henüz bir şey satın almadınız.|Вы ещё ничего не купили.|Aún no has comprado nada.|Vous n'avez encore rien acheté.|Du hast noch nichts gekauft.|Você ainda não comprou nada.|Bạn chưa mua gì.|คุณยังไม่ได้ซื้ออะไร|您还没有购买任何商品。|まだ何も購入していません。|아직 구매한 내역이 없습니다."],
  ["ফাইল পাঠানো হয়েছে — ওপরে দেখুন।", "File sent — see above.||फ़ाइल भेज दी गई — ऊपर देखें।|فائل بھیج دی گئی — اوپر دیکھیں۔|تم إرسال الملف — انظر أعلاه.|File terkirim — lihat di atas.|Fail dihantar — lihat di atas.|Dosya gönderildi — yukarıya bakın.|Файл отправлен — см. выше.|Archivo enviado — mira arriba.|Fichier envoyé — voir ci-dessus.|Datei gesendet — siehe oben.|Arquivo enviado — veja acima.|Đã gửi tệp — xem phía trên.|ส่งไฟล์แล้ว — ดูด้านบน|文件已发送 — 见上方。|ファイルを送信しました — 上をご覧ください。|파일을 보냈습니다 — 위를 확인하세요."],
  ["যথেষ্ট ব্যালেন্স নেই~যথেষ্ট balance নেই~যথেষ্ট OTP balance নেই", "Not enough balance||पर्याप्त बैलेंस नहीं है|کافی بیلنس نہیں ہے|الرصيد غير كافٍ|Saldo tidak cukup|Baki tidak mencukupi|Yetersiz bakiye|Недостаточно средств|Saldo insuficiente|Solde insuffisant|Nicht genug Guthaben|Saldo insuficiente|Số dư không đủ|ยอดเงินไม่พอ|余额不足|残高が足りません|잔액이 부족합니다"],
  ["এখন withdraw বন্ধ।~এখন OTP withdraw বন্ধ।", "Withdrawals are currently closed.||अभी निकासी बंद है।|ابھی نکلوانا بند ہے۔|السحب مغلق حاليًا.|Penarikan sedang ditutup.|Pengeluaran sedang ditutup.|Para çekme şu an kapalı.|Вывод сейчас закрыт.|Los retiros están cerrados ahora.|Les retraits sont fermés pour le moment.|Auszahlungen sind derzeit geschlossen.|Os saques estão fechados no momento.|Hiện đang đóng rút tiền.|ปิดการถอนเงินอยู่|提现暂时关闭。|現在出金は停止中です。|현재 출금이 중단되었습니다."],
  ["এখন কোনো task নেই।~এখনো কোনো task নেই।", "There are no tasks right now.||अभी कोई टास्क नहीं है।|ابھی کوئی ٹاسک نہیں ہے۔|لا توجد مهام الآن.|Tidak ada tugas saat ini.|Tiada tugasan sekarang.|Şu an görev yok.|Сейчас нет заданий.|No hay tareas ahora.|Aucune tâche pour le moment.|Derzeit keine Aufgaben.|Não há tarefas agora.|Hiện chưa có nhiệm vụ.|ตอนนี้ไม่มีงาน|目前没有任务。|現在タスクはありません。|현재 작업이 없습니다."],
  ["সার্ভিস বেছে নিন", "Choose a service||सर्विस चुनें|سروس چنیں|اختر خدمة|Pilih layanan|Pilih perkhidmatan|Bir servis seçin|Выберите сервис|Elige un servicio|Choisissez un service|Wähle einen Dienst|Escolha um serviço|Chọn dịch vụ|เลือกบริการ|选择服务|サービスを選択|서비스를 선택하세요"],
  ["টাস্ক শেষ হয়েছে।", "The task has ended.||टास्क समाप्त हो गया।|ٹاسک ختم ہو گیا۔|انتهت المهمة.|Tugas telah berakhir.|Tugasan telah tamat.|Görev sona erdi.|Задание завершено.|La tarea ha terminado.|La tâche est terminée.|Die Aufgabe ist beendet.|A tarefa terminou.|Nhiệm vụ đã kết thúc.|งานสิ้นสุดแล้ว|任务已结束。|タスクは終了しました。|작업이 종료되었습니다."],
  ["ভাষা সেট হয়েছে।", "Language updated.||भाषा सेट हो गई।|زبان سیٹ ہو گئی۔|تم ضبط اللغة.|Bahasa diatur.|Bahasa ditetapkan.|Dil ayarlandı.|Язык установлен.|Idioma actualizado.|Langue mise à jour.|Sprache aktualisiert.|Idioma atualizado.|Đã đặt ngôn ngữ.|ตั้งค่าภาษาแล้ว|语言已设置。|言語を設定しました。|언어가 설정되었습니다."],
  ["স্টক শেষ বা কম।", "Out of stock or not enough stock.||स्टॉक खत्म या कम है।|اسٹاک ختم یا کم ہے۔|المخزون نفد أو غير كافٍ.|Stok habis atau kurang.|Stok habis atau tidak cukup.|Stok bitti veya yetersiz.|Товар закончился или его мало.|Sin stock o stock insuficiente.|Rupture ou stock insuffisant.|Nicht vorrätig oder zu wenig Bestand.|Sem estoque ou estoque insuficiente.|Hết hàng hoặc không đủ.|สินค้าหมดหรือไม่พอ|缺货或库存不足。|在庫切れまたは不足です。|재고가 없거나 부족합니다."],
  ["কতগুলো কিনবেন?", "How many would you like to buy?||कितने खरीदेंगे?|کتنے خریدیں گے؟|كم تريد أن تشتري؟|Mau beli berapa?|Berapa banyak anda mahu beli?|Kaç tane almak istersiniz?|Сколько купить?|¿Cuántos quieres comprar?|Combien voulez-vous en acheter ?|Wie viele möchtest du kaufen?|Quantos você quer comprar?|Bạn muốn mua bao nhiêu?|ต้องการซื้อกี่ชิ้น?|要买多少个？|いくつ購入しますか？|몇 개를 구매하시겠어요?"],
  ["কত টাকা তুলবেন?", "How much would you like to withdraw?||कितने रुपये निकालेंगे?|کتنی رقم نکلوائیں گے؟|كم تريد أن تسحب؟|Berapa yang ingin ditarik?|Berapa banyak anda mahu keluarkan?|Ne kadar çekmek istersiniz?|Сколько хотите вывести?|¿Cuánto quieres retirar?|Combien voulez-vous retirer ?|Wie viel möchtest du abheben?|Quanto você quer sacar?|Bạn muốn rút bao nhiêu?|ต้องการถอนเท่าไร?|您想提现多少？|いくら引き出しますか？|얼마를 출금하시겠어요?"],
  ["শুধু সংখ্যা লিখুন।", "Please enter numbers only.||केवल संख्या लिखें।|صرف نمبر لکھیں۔|اكتب أرقامًا فقط.|Masukkan angka saja.|Masukkan nombor sahaja.|Sadece sayı girin.|Введите только цифры.|Escribe solo números.|Saisissez uniquement des chiffres.|Bitte nur Zahlen eingeben.|Digite apenas números.|Chỉ nhập số.|กรอกเฉพาะตัวเลข|请只输入数字。|数字のみ入力してください。|숫자만 입력하세요."],
  ["সঠিক সংখ্যা লিখুন", "Enter a valid number||सही संख्या लिखें|درست نمبر لکھیں|اكتب رقمًا صحيحًا|Masukkan angka yang valid|Masukkan nombor yang sah|Geçerli bir sayı girin|Введите корректное число|Escribe un número válido|Saisissez un nombre valide|Gib eine gültige Zahl ein|Digite um número válido|Nhập số hợp lệ|กรอกตัวเลขที่ถูกต้อง|请输入有效数字|正しい数字を入力|올바른 숫자를 입력하세요"],
  ["শুধু সংখ্যা", "numbers only||केवल संख्या|صرف نمبر|أرقام فقط|angka saja|nombor sahaja|sadece sayı|только цифры|solo números|chiffres uniquement|nur Zahlen|apenas números|chỉ số|เฉพาะตัวเลข|仅数字|数字のみ|숫자만"],
  ["বাতিল হয়েছে~বাতিল করা হয়েছে", "Cancelled||रद्द किया गया|منسوخ کر دیا گیا|تم الإلغاء|Dibatalkan|Dibatalkan|İptal edildi|Отменено|Cancelado|Annulé|Abgebrochen|Cancelado|Đã hủy|ยกเลิกแล้ว|已取消|キャンセルしました|취소되었습니다"],
  ["অপেক্ষা করুন", "Please wait||कृपया प्रतीक्षा करें|انتظار کریں|يرجى الانتظار|Mohon tunggu|Sila tunggu|Lütfen bekleyin|Подождите|Espera|Veuillez patienter|Bitte warten|Aguarde|Vui lòng đợi|โปรดรอ|请稍候|お待ちください|잠시만 기다리세요"],
  ["মেইন মেনু", "Main Menu||मुख्य मेनू|مین مینو|القائمة الرئيسية|Menu Utama|Menu Utama|Ana Menü|Главное меню|Menú principal|Menu principal|Hauptmenü|Menu principal|Menu chính|เมนูหลัก|主菜单|メインメニュー|메인 메뉴"],
  ["স্বাগতম", "Welcome||स्वागत है|خوش آمدید|مرحبًا|Selamat datang|Selamat datang|Hoş geldiniz|Добро пожаловать|Bienvenido|Bienvenue|Willkommen|Bem-vindo|Chào mừng|ยินดีต้อนรับ|欢迎|ようこそ|환영합니다"],
  ["মোট OTP", "Total OTP||कुल OTP|کل OTP|إجمالي OTP|Total OTP|Jumlah OTP|Toplam OTP|Всего OTP|OTP totales|Total OTP|OTP gesamt|Total de OTP|Tổng OTP|OTP ทั้งหมด|OTP 总数|OTP合計|총 OTP"],
  ["বাকি সময়", "Time left||बचा समय|باقی وقت|الوقت المتبقي|Sisa waktu|Masa berbaki|Kalan süre|Осталось времени|Tiempo restante|Temps restant|Verbleibende Zeit|Tempo restante|Thời gian còn lại|เวลาที่เหลือ|剩余时间|残り時間|남은 시간"],
  ["ফিরে যান", "Go back||वापस जाएं|واپس جائیں|رجوع|Kembali|Kembali|Geri dön|Назад|Volver|Retour|Zurück|Voltar|Quay lại|กลับ|返回|戻る|뒤로"],
  ["নিজে লিখুন", "Type it yourself||खुद लिखें|خود لکھیں|اكتب بنفسك|Ketik sendiri|Taip sendiri|Kendiniz yazın|Ввести самому|Escribir yo mismo|Saisir moi-même|Selbst eingeben|Digitar eu mesmo|Tự nhập|พิมพ์เอง|自己输入|自分で入力|직접 입력"],
  ["ডিপোজিট", "Deposit||जमा|ڈپازٹ|إيداع|Deposit|Deposit|Para yatırma|Пополнение|Depósito|Dépôt|Einzahlung|Depósito|Nạp tiền|ฝากเงิน|充值|入金|입금"],
  ["ব্যালেন্স", "Balance||बैलेंस|بیلنس|الرصيد|Saldo|Baki|Bakiye|Баланс|Saldo|Solde|Guthaben|Saldo|Số dư|ยอดเงิน|余额|残高|잔액"],
];

/* ════════════════════════════════════════════════════════════════════
   ইঞ্জিন
   ════════════════════════════════════════════════════════════════════ */
const BN = /[\u0980-\u09FF]/;
const parseRow = (s) => {
  const p = s.split("|");
  const tr = {};
  ORDER.forEach((c, i) => { if (p[i]) tr[c] = p[i]; });
  return tr;
};
const LBL = new Map(LABEL_ROWS.map(([k, r]) => [k.toLowerCase(), parseRow(r)]));
const PH = [];
for (const [keys, row] of PHRASE_ROWS) {
  const tr = parseRow(row);
  for (const k of keys.split("~")) PH.push({ k, tr });
}
PH.sort((a, b) => b.k.length - a.k.length);

const als = new AsyncLocalStorage();
let ACTIVE = null;

// Telegraf প্রতিটা update-এ নতুন Telegram বানায়, তাই instance নয় — prototype patch
if (!Telegram.prototype.__adqI18n) {
  const orig = Telegram.prototype.callApi;
  Telegram.prototype.callApi = async function (method, payload, ...rest) {
    if (ACTIVE) {
      try { payload = await ACTIVE.xlate(method, payload); }
      catch (e) { console.error("i18n xlate:", e.message); }
    }
    return orig.call(this, method, payload, ...rest);
  };
  Telegram.prototype.__adqI18n = true;
}

const TEXT_M = new Set(["sendMessage", "editMessageText", "sendDocument", "sendPhoto", "sendVideo", "sendAnimation", "copyMessage", "editMessageCaption"]);

export function createI18n({ db, labels }) {
  const cache = new Map(); // id → lang ("" = সেট করা নেই)
  const miss = new Map();
  const labelsSet = labels || new Set();
  const revCache = new Map();

  async function langOf(id) {
    const k = String(id);
    if (cache.has(k)) return cache.get(k) || null;
    try {
      const s = await db.collection("users").doc(k).get();
      const l = s.exists && LANG_CODES.has(s.data().lang) ? s.data().lang : "";
      cache.set(k, l);
      return l || null;
    } catch { return null; }
  }
  const getLang = async (id) => (await langOf(id)) || "bn";
  const setLang = (id, l) => {
    const k = String(id);
    if (l && LANG_CODES.has(l)) cache.set(k, l); else cache.delete(k);
    const st = als.getStore();
    if (st && st.uid === k) st.lang = l && LANG_CODES.has(l) ? l : null;
    revCache.clear();
  };

  function trLabel(text, lang) {
    const m = String(text).match(/^([^\p{L}\p{N}]*)(.*)$/u);
    const row = m && LBL.get(m[2].trim().toLowerCase());
    const t = row && row[lang];
    return t ? m[1] + t : null;
  }

  function note(line) {
    const k = line.replace(/<[^>]+>/g, "").trim().slice(0, 140);
    if (!k) return;
    if (miss.size > 600 && !miss.has(k)) return;
    miss.set(k, (miss.get(k) || 0) + 1);
  }
  function xText(s, lang, record = false) {
    if (!lang || lang === "bn" || typeof s !== "string" || !BN.test(s)) return s;
    let out = s;
    for (const { k, tr } of PH) {
      if (out.includes(k)) out = out.split(k).join(tr[lang] || tr.en || k);
    }
    if (record && BN.test(out)) out.split("\n").forEach((ln) => { if (BN.test(ln)) note(ln); });
    return out;
  }
  function xButton(text, lang) {
    if (lang === "bn") return trLabel(text, "bn") ?? text;
    if (lang === "en") return xText(text, "en");
    return trLabel(text, lang) ?? xText(text, lang);
  }
  function xMarkup(m, lang) {
    if (!m || typeof m !== "object") return m;
    const fix = (b) => (typeof b === "string" ? xButton(b, lang) : b && b.text && !b.copy_text ? { ...b, text: xButton(b.text, lang) } : b);
    if (Array.isArray(m.inline_keyboard)) return { ...m, inline_keyboard: m.inline_keyboard.map((r) => r.map(fix)) };
    if (Array.isArray(m.keyboard)) return { ...m, keyboard: m.keyboard.map((r) => r.map(fix)) };
    return m;
  }
  async function langFor(cid) {
    const st = als.getStore();
    if (cid === undefined || cid === null) return st?.lang || null;
    const s = String(cid);
    if (!/^\d+$/.test(s)) return null; // গ্রুপ/চ্যানেল — অনুবাদ নয়
    if (st && st.uid === s) return st.lang;
    return langOf(s);
  }
  async function xlate(method, p) {
    if (!p || typeof p !== "object") return p;
    if (!TEXT_M.has(method) && method !== "answerCallbackQuery" && method !== "editMessageReplyMarkup") return p;
    const lang = await langFor(p.chat_id);
    if (!lang) return p;
    const q = { ...p };
    if (typeof q.text === "string") q.text = xText(q.text, lang, true);
    if (typeof q.caption === "string") q.caption = xText(q.caption, lang, true);
    if (q.reply_markup) q.reply_markup = xMarkup(q.reply_markup, lang);
    return q;
  }
  ACTIVE = { xlate };

  // অনুবাদ করা বাটনের লেখা → আসল English বাটন
  function rev(lang) {
    if (revCache.has(lang)) return revCache.get(lang);
    const m = new Map();
    for (const l of labelsSet) { const t = trLabel(l, lang); if (t) m.set(t, l); }
    revCache.set(lang, m);
    return m;
  }
  const fromLocal = (text, lang) => (lang && lang !== "en" ? rev(lang).get(text) || text : text);

  const middleware = async (ctx, next) => {
    const uid = ctx.from?.id ? String(ctx.from.id) : null;
    const lang = uid ? await langOf(uid) : null;
    if (lang && ctx.message?.text) {
      const back = fromLocal(ctx.message.text, lang);
      if (back !== ctx.message.text) ctx.message.text = back;
    }
    ctx.lang = lang;
    return als.run({ uid, lang }, next);
  };

  const diag = async () => ({
    totalLangs: LANGS.length, labels: LBL.size, phrases: PH.length, officialKey: false,
    en: xText("ব্যালেন্স", "en"), hi: xText("ব্যালেন্স", "hi"), lastErr: null,
  });
  const missing = (n = 30) => [...miss.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

  return { getLang, setLang, rawLang: langOf, fromLocal, tText: fromLocal, middleware, diag, missing, xText };
}

/* ════════════════════════════════════════════════════════════════════
   ভাষা বাছাইয়ের কিবোর্ড
   ════════════════════════════════════════════════════════════════════ */
export function langKb(currentLang = "bn") {
  const ib = (text, data, style) => ({ text, callback_data: data, style });
  const btns = LANGS.map(([code, flag, name]) =>
    ib(`${flag} ${name}${code === currentLang ? " ✓" : ""}`, `lang:${code}`, code === "en" || code === "bn" ? "success" : "primary"));
  const rows = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  return Markup.inlineKeyboard(rows);
}

export const langPickerText = (current = "bn") =>
  `╭───「 🌐 <b>Language · ভাষা</b> 」\n│\n` +
  `│  🎯 Choose your language\n` +
  `│  🌍 ${LANGS.length} languages available\n` +
  `│  📌 Current: <b>${(LANGS.find(([c]) => c === current) || [])[2] || current}</b>\n` +
  `╰──────────────────────────`;
