// Copy that exists only in the app (Figma M00a–M00c). Everything else comes from the web translations.
import type { AppLanguage } from '../../web/src/i18n/translations';

const ar = {
  skip: 'تخطّي',
  next: 'التالي',
  start: 'ابدأ الآن',
  haveAccount: 'عندي حساب، سجّل دخول',
  tagline: ['دأب في عملك،', 'دؤوب لمهامك'],
  contracts: {
    title: 'عقودك تحت عينك',
    body: 'سجّل عقدك بقيمته وتواريخه وأطرافه، وتابع متى ينتهي قبل ما يفوتك.',
    doc: 'عقد تصميم هوية بصرية',
    flag: 'دؤوب نبّه عليه',
    clause: 'ينتهي بعد 7 أيام',
    facts: ['\u2066\u20C1 18,000\u2069', '6 أشهر', '3 ديسمبر'],
  },
  invoices: {
    title: 'فواتيرك تتحصّل',
    body: 'جهّز تذكيرًا لطيفًا بالمتأخر وأرسله بنفسك، وشوف وش انحصّل ووش باقي.',
    late: 'فواتير متأخرة',
    amount: '\u2066\u20C1 8,800\u2069',
    reminders: 'تذكيران جاهزان للإرسال',
  },
  dauob: {
    title: 'دؤوب يقترح، وأنت تعتمد',
    body: 'يجهّز الرسائل والمسودات ويرتّب يومك، وأنت تعتمد وترسل.',
    headline: 'صغت تذكير لمؤسسة النخبة.\nأرسله؟',
    draft: 'السلام عليكم، حبينا نذكّركم بسداد الفاتورة #1042 بقيمة \u2066\u20C1 4,200\u2069.',
    edit: 'عدّل',
    approve: 'اعتمد وافتح البريد',
  },
  onboardingEmail: 'ربط البريد غير متاح في تطبيق الجوال بعد، واختيارك هنا ما يربط شي.',
  onboardingDone: 'دؤوب جاهز يساعدك في عقودك وفواتيرك ومهامك. ربط البريد غير متاح في تطبيق الجوال بعد.',
  signInSoon: 'تسجيل الدخول داخل التطبيق لم يُربط بعد. جرّب وضع الضيف.',
  comingSoon: 'تُبنى في مرحلة قادمة.',
  restart: 'ارجع للبداية',
};

const en: typeof ar = {
  skip: 'Skip',
  next: 'Next',
  start: 'Get started',
  haveAccount: 'I have an account, sign in',
  tagline: ['Diligent in your work,', 'Dauob for your tasks'],
  contracts: {
    title: 'Your contracts in sight',
    body: 'Add a contract with its value, dates and parties, and see when it ends before you miss it.',
    doc: 'Brand identity design contract',
    flag: 'Flagged by Dauob',
    clause: 'Ends in 7 days',
    facts: ['\u2066\u20C1 18,000\u2069', '6 months', '3 December'],
  },
  invoices: {
    title: 'Your invoices get paid',
    body: 'Prepare a polite reminder for late payments, send it yourself, and see what is collected and what is left.',
    late: 'Overdue invoices',
    amount: '\u2066\u20C1 8,800\u2069',
    reminders: 'Two reminders ready to send',
  },
  dauob: {
    title: 'Dauob suggests, you approve',
    body: 'It prepares messages and drafts and organises your day; you approve and send.',
    headline: 'I drafted a reminder for Al Nokhba.\nSend it?',
    draft: 'Hello, a reminder to settle invoice #1042 for \u2066\u20C1 4,200\u2069.',
    edit: 'Edit',
    approve: 'Approve & open mail',
  },
  onboardingEmail: 'Email connection is not available in the phone app yet. Your choice here connects nothing.',
  onboardingDone: 'Dauob is ready to help with your contracts, invoices and tasks. Email connection is not available in the phone app yet.',
  signInSoon: 'Sign-in is not connected in the app yet. Try guest mode.',
  comingSoon: 'Coming in a later phase.',
  restart: 'Back to the start',
};

export const APP_STRINGS: Record<AppLanguage, typeof ar> = { ar, en };
