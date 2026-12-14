import { z } from 'zod';
import type { PolicyMode, RiskTier } from './policy.js';

/**
 * "Friday's First Day" question bank (docs/architecture/onboarding.md §3).
 * Data, not prompts: the LLM phrases questions on calls and in chat, while the app and web
 * render the same questions as cards. Each question has a plain line and a fun line per language;
 * humor "off" and "light" use the plain line, "full" uses the fun one.
 * Arabic copy is a first draft and needs review by a native speaker before launch.
 */

export const HumorLevel = z.enum(['off', 'light', 'full']);
export type HumorLevel = z.infer<typeof HumorLevel>;

export const ChapterId = z.enum(['boss', 'tour', 'money', 'night', 'rather', 'bother', 'tools']);
export type ChapterId = z.infer<typeof ChapterId>;

export const QuestionFormat = z.enum(['open', 'choice', 'this-or-that', 'slider', 'scenario']);
export type QuestionFormat = z.infer<typeof QuestionFormat>;

export interface Copy {
  readonly plain: string;
  readonly fun: string;
}

export interface QuestionOption {
  readonly value: string;
  readonly label: { readonly en: string; readonly ar: string };
}

export interface ProposedRule {
  readonly riskTier: RiskTier;
  readonly mode: PolicyMode;
  readonly spendLimit?: number;
  readonly currency?: string;
}

export interface Question<V = unknown> {
  readonly id: string;
  readonly chapter: ChapterId;
  /** Profile slot this fills. Slots starting with "member." belong to the person, the rest to the business. */
  readonly slot: string;
  readonly format: QuestionFormat;
  readonly value: z.ZodType<V>;
  readonly options?: readonly QuestionOption[];
  readonly slider?: {
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly unit: string;
  };
  readonly importance: 'high' | 'normal';
  readonly dependsOn?: readonly string[];
  readonly copy: { readonly en: Copy; readonly ar: Copy };
  /** Answers that affect autonomy create Proposed policy rules, never Active ones (ADR-0008). */
  readonly proposes?: (value: V, ctx: { currency: string }) => ProposedRule | null;
}

export interface Chapter {
  readonly id: ChapterId;
  readonly order: number;
  readonly title: { readonly en: string; readonly ar: string };
  readonly badge: { readonly en: string; readonly ar: string };
  /** Chapter 1 must be finished before Friday does autonomous work. */
  readonly required: boolean;
}

export const CHAPTERS: readonly Chapter[] = [
  {
    id: 'boss',
    order: 1,
    title: { en: "Who's the boss?", ar: 'مين المدير؟' },
    badge: {
      en: 'Promoted from intern to slightly-less-intern',
      ar: 'ترقية من متدرّب إلى متدرّب أقل شوي',
    },
    required: true,
  },
  {
    id: 'tour',
    order: 2,
    title: { en: 'Show me around', ar: 'فرجيني المكان' },
    badge: { en: 'Knows where the coffee is', ar: 'صار يعرف وين القهوة' },
    required: false,
  },
  {
    id: 'money',
    order: 3,
    title: { en: 'Follow the money', ar: 'تتبّع المصاري' },
    badge: { en: 'Trusted with the petty cash', ar: 'مؤتمن على الفكّة' },
    required: false,
  },
  {
    id: 'night',
    order: 4,
    title: { en: 'What keeps you up at night?', ar: 'شو اللي مسهّرك؟' },
    badge: { en: 'Certified worry-taker', ar: 'شهادة شيل الهم' },
    required: false,
  },
  {
    id: 'rather',
    order: 5,
    title: { en: 'Would you rather…', ar: 'شو بتفضّل…' },
    badge: { en: 'Knows when to ask', ar: 'بيعرف إمتى يسأل' },
    required: false,
  },
  {
    id: 'bother',
    order: 6,
    title: { en: 'When can I bother you?', ar: 'إمتى بقدر أزعجك؟' },
    badge: { en: 'Respects your sleep', ar: 'بيحترم نومك' },
    required: false,
  },
  {
    id: 'tools',
    order: 7,
    title: { en: 'Introduce me to your tools', ar: 'عرّفني على أدواتك' },
    badge: { en: 'Fully plugged in', ar: 'موصول عالآخر' },
    required: false,
  },
];

const text = (max = 500) => z.string().trim().min(1).max(max);
const opt = (value: string, en: string, ar: string): QuestionOption => ({
  value,
  label: { en, ar },
});
const choiceOf = (options: readonly QuestionOption[]) =>
  z.enum(options.map((o) => o.value) as [string, ...string[]]);

const humorOptions = [
  opt('off', 'Strictly business', 'شغل وبس'),
  opt('light', 'A little', 'شوي'),
  opt('full', 'Full stand-up', 'ستاند أب كامل'),
];
const languageOptions = [opt('en', 'English', 'الإنجليزي'), opt('ar', 'Arabic', 'العربي')];
const priceOptions = [
  opt('pay', 'Just pay it', 'ادفع وخلص'),
  opt('haggle', 'Haggle first', 'فاصل أول'),
  opt('ask', 'Ask me', 'اسألني'),
  opt('quit', 'Dramatically quit', 'استقيل بدراما'),
];
const t1Options = [
  opt('AUTO_NOTIFY', 'Do it, then tell me', 'اعملها وبعدين خبّرني'),
  opt('ALWAYS_ASK', 'Ask me first', 'اسألني قبل'),
];
const messageOptions = [
  opt('AUTO_NOTIFY', 'Send it, then tell me', 'ابعتها وبعدين خبّرني'),
  opt('ALWAYS_ASK', 'Show me first', 'فرجيني قبل'),
];
const webmailOptions = [
  opt('gmail', 'Gmail', 'جيميل'),
  opt('outlook', 'Outlook (personal)', 'أوتلوك (شخصي)'),
  opt('outlook-work', 'Outlook (work or school)', 'أوتلوك (شغل)'),
  opt('other', 'Something else', 'إشي ثاني'),
];
const watchOptions = [
  opt('off', "Don't watch them", 'لا تراقبها'),
  opt('5', 'Every 5 minutes', 'كل ٥ دقايق'),
  opt('15', 'Every 15 minutes', 'كل ربع ساعة'),
  opt('60', 'Every hour', 'كل ساعة'),
];
/** How often Friday checks the owner's inboxes for new messages; "off" or minutes. */
export const WATCH_SLOT = 'tools.watch';
export const WATCH_RULES_SLOT = 'tools.watchRules';
export const WATCH_MINUTES = [5, 15, 60] as const;
const urgentOptions = [
  opt('ring', 'Ring me', 'رنّ عليّ'),
  opt('push', 'Send a notification', 'ابعت إشعار'),
  opt('wait', 'Let me sleep, handle it', 'خليني نايم وتصرّف'),
];
const whereOptions = [
  opt('spreadsheets', 'Spreadsheets', 'جداول إكسل'),
  opt('whatsapp', 'WhatsApp chats', 'محادثات واتساب'),
  opt('notebook', 'A notebook', 'دفتر'),
  opt('head', 'My head', 'براسي'),
];

export const QUESTIONS: readonly Question[] = [
  // ── 1. Who's the boss? ───────────────────────────────────────────────────
  {
    id: 'boss.humor',
    chapter: 'boss',
    slot: 'member.humor',
    format: 'choice',
    value: HumorLevel,
    options: humorOptions,
    importance: 'high',
    copy: {
      en: {
        plain: 'How funny should I be: not at all, a little, or a lot?',
        fun: 'First things first: how funny should I be? Zero, a little, or full stand-up?',
      },
      ar: {
        plain: 'قديش بدك أكون مضحك: أبداً، شوي، ولا كتير؟',
        fun: 'أول شي: قديش بدك أكون مهضوم؟ صفر، شوي، ولا ستاند أب كامل؟',
      },
    },
  },
  {
    id: 'boss.name',
    chapter: 'boss',
    slot: 'member.name',
    format: 'open',
    value: text(60),
    importance: 'high',
    copy: {
      en: {
        plain: 'What should I call you?',
        fun: "What should I call you: boss, your first name, or Your Excellency? I'll pick one and pretend you chose it.",
      },
      ar: {
        plain: 'شو بتحب أناديك؟',
        fun: 'شو أناديك: معلّمي، باسمك، ولا سعادتك؟ رح أختار وحدة وأعمل حالي إنك إنت اخترتها.',
      },
    },
  },
  {
    id: 'boss.language',
    chapter: 'boss',
    slot: 'member.language',
    format: 'this-or-that',
    value: z.enum(['en', 'ar']),
    options: languageOptions,
    importance: 'high',
    copy: {
      en: {
        plain: 'English or Arabic?',
        fun: 'English or Arabic? I promise my Arabic jokes are worse.',
      },
      ar: { plain: 'إنجليزي ولا عربي؟', fun: 'إنجليزي ولا عربي؟ بوعدك نكتي بالعربي أسوأ.' },
    },
  },
  {
    id: 'boss.business',
    chapter: 'boss',
    slot: 'business.description',
    format: 'open',
    value: text(),
    importance: 'high',
    copy: {
      en: {
        plain: 'In one sentence, what does your business do?',
        fun: "Describe your business in one sentence, like you're telling a taxi driver.",
      },
      ar: {
        plain: 'بجملة وحدة، شو بيعمل شغلك؟',
        fun: 'احكيلي عن شغلك بجملة وحدة، كأنك بتحكي لسواق تكسي.',
      },
    },
  },

  // ── 2. Show me around ────────────────────────────────────────────────────
  {
    id: 'tour.city',
    chapter: 'tour',
    slot: 'business.city',
    format: 'open',
    value: text(80),
    importance: 'normal',
    copy: {
      en: {
        plain: 'Which city are you in?',
        fun: 'Where are you based? I need to know which traffic to blame.',
      },
      ar: { plain: 'بأي مدينة إنتو؟', fun: 'وين مكانكم؟ لازم أعرف أي أزمة سير ألوم.' },
    },
  },
  {
    id: 'tour.branches',
    chapter: 'tour',
    slot: 'business.branches',
    format: 'slider',
    value: z.number().int().min(1).max(50),
    slider: { min: 1, max: 20, step: 1, unit: 'branches' },
    importance: 'normal',
    copy: {
      en: {
        plain: 'How many branches do you have?',
        fun: 'How many branches? Be honest, I can count.',
      },
      ar: { plain: 'كم فرع عندكم؟', fun: 'كم فرع عندكم؟ قول الصدق، بعرف أعد.' },
    },
  },
  {
    id: 'tour.hours',
    chapter: 'tour',
    slot: 'business.hours',
    format: 'open',
    value: text(120),
    importance: 'normal',
    copy: {
      en: {
        plain: 'What are your opening hours?',
        fun: 'When are you open? So I know when to look busy.',
      },
      ar: { plain: 'شو ساعات الدوام؟', fun: 'إمتى بتفتحوا؟ عشان أعرف إمتى أعمل حالي مشغول.' },
    },
  },
  {
    id: 'tour.team',
    chapter: 'tour',
    slot: 'business.teamSize',
    format: 'slider',
    value: z.number().int().min(0).max(500),
    slider: { min: 0, max: 50, step: 1, unit: 'people' },
    importance: 'normal',
    copy: {
      en: {
        plain: 'How many people work with you?',
        fun: 'How many humans work there, not counting me?',
      },
      ar: { plain: 'كم واحد بيشتغل معك؟', fun: 'كم إنسان بيشتغل عندكم، من غيري طبعاً؟' },
    },
  },
  {
    id: 'tour.products',
    chapter: 'tour',
    slot: 'business.products',
    format: 'open',
    value: text(),
    importance: 'normal',
    copy: {
      en: {
        plain: 'What are your main products or services?',
        fun: "What do you sell the most of? I won't tell the competitors.",
      },
      ar: {
        plain: 'شو أهم منتجاتكم أو خدماتكم؟',
        fun: 'شو أكتر شي بتبيعوه؟ ما رح أقول للمنافسين.',
      },
    },
  },

  {
    id: 'tour.stock',
    chapter: 'tour',
    slot: 'business.stockItems',
    format: 'open',
    value: text(),
    importance: 'normal',
    copy: {
      en: {
        plain:
          "Do you keep stock that you reorder regularly? Name a few items, or skip this if you don't.",
        fun: "Anything you keep in stock that keeps running out? Name a few and I'll keep count. No stock? Skip it.",
      },
      ar: {
        plain: 'في عندك بضاعة أو مواد بتطلبها بشكل دوري؟ عدّدلي كم وحدة، أو تخطّى السؤال إذا ما في.',
        fun: 'في أغراض عندك دايماً بتخلص؟ عدّدلي كم وحدة وأنا بعدّها. ما عندك بضاعة؟ تخطّاه.',
      },
    },
  },

  // ── 3. Follow the money ──────────────────────────────────────────────────
  {
    id: 'money.autoSpendLimit',
    chapter: 'money',
    slot: 'policy.T2.spendLimit',
    format: 'slider',
    value: z.number().min(0).max(100_000),
    slider: { min: 0, max: 2000, step: 50, unit: 'currency' },
    importance: 'high',
    copy: {
      en: {
        plain: 'How much can I spend on one order without asking you?',
        fun: 'How much can I spend without asking? Drag until it hurts a little.',
      },
      ar: {
        plain: 'قديش بقدر أصرف على طلبية وحدة من غير ما أسألك؟',
        fun: 'قديش بقدر أصرف من غير ما أسألك؟ اسحب لحد ما توجعك شوي.',
      },
    },
    proposes: (value, { currency }) => ({
      riskTier: 'T2_FINANCIAL',
      mode: 'ASK_ABOVE_LIMIT',
      spendLimit: value as number,
      currency,
    }),
  },
  {
    id: 'money.suppliers',
    chapter: 'money',
    slot: 'money.suppliers',
    format: 'open',
    value: text(),
    importance: 'normal',
    copy: {
      en: {
        plain: 'Who are your main suppliers?',
        fun: 'Who are your suppliers? I want to know who to be charming to.',
      },
      ar: { plain: 'مين أهم الموردين عندك؟', fun: 'مين الموردين؟ بدي أعرف مع مين لازم أكون لطيف.' },
    },
  },
  {
    id: 'money.monthlySpend',
    chapter: 'money',
    slot: 'money.monthlySpend',
    format: 'slider',
    value: z.number().min(0).max(10_000_000),
    slider: { min: 0, max: 50_000, step: 500, unit: 'currency' },
    importance: 'normal',
    copy: {
      en: {
        plain: 'Roughly how much do you spend on supplies each month?',
        fun: "Roughly how much goes to supplies each month? Ballpark is fine, I won't audit you.",
      },
      ar: {
        plain: 'تقريباً قديش بتصرف عالمواد كل شهر؟',
        fun: 'تقريباً قديش بيروح عالمواد بالشهر؟ رقم تقريبي، مش رح أدقق عليك.',
      },
    },
  },

  // ── 4. What keeps you up at night? ───────────────────────────────────────
  {
    id: 'night.pain',
    chapter: 'night',
    slot: 'business.painPoints',
    format: 'open',
    value: text(),
    importance: 'high',
    copy: {
      en: {
        plain: 'What is the most annoying problem in your business right now?',
        fun: 'If I could make one problem disappear by Friday (hah), which one?',
      },
      ar: {
        plain: 'شو أكتر مشكلة مزعجة بشغلك هلأ؟',
        fun: 'لو بقدر أخفي مشكلة وحدة قبل يوم الجمعة (فهمتها؟)، أي وحدة؟',
      },
    },
  },
  {
    id: 'night.goal',
    chapter: 'night',
    slot: 'business.goals',
    format: 'open',
    value: text(),
    importance: 'normal',
    copy: {
      en: {
        plain: 'What do you want to achieve in the next three months?',
        fun: 'Three months from now, what would make you do a happy dance?',
      },
      ar: {
        plain: 'شو بدك تحقق بالتلات شهور الجاية؟',
        fun: 'بعد تلات شهور، شو الشي اللي رح يخليك ترقص من الفرحة؟',
      },
    },
  },

  // ── 5. Would you rather… ─────────────────────────────────────────────────
  {
    id: 'rather.priceIncrease',
    chapter: 'rather',
    slot: 'preferences.supplierPriceIncrease',
    format: 'scenario',
    value: choiceOf(priceOptions),
    options: priceOptions,
    importance: 'normal',
    copy: {
      en: {
        plain: 'A supplier raises prices by 8%. What should I do?',
        fun: 'A supplier raises prices by 8%. Do I: just pay, haggle, ask you, or dramatically quit?',
      },
      ar: {
        plain: 'مورد رفع الأسعار ٨٪. شو أعمل؟',
        fun: 'مورد رفع أسعاره ٨٪. بدفع، بفاصل، بسألك، ولا بستقيل بدراما؟',
      },
    },
  },
  {
    id: 'rather.drafts',
    chapter: 'rather',
    slot: 'policy.T1.mode',
    format: 'this-or-that',
    value: z.enum(['AUTO_NOTIFY', 'ALWAYS_ASK']),
    options: t1Options,
    importance: 'normal',
    copy: {
      en: {
        plain:
          'For small things like drafting an email or holding a calendar slot: do it and tell you, or ask first?',
        fun: 'Small stuff, like drafting an email or holding a meeting slot: do it and tell you, or ask first like a nervous intern?',
      },
      ar: {
        plain: 'للأشياء الصغيرة مثل كتابة مسودة إيميل أو حجز موعد: بعملها وبخبرك، ولا بسألك أول؟',
        fun: 'الأشياء الصغيرة، مثل مسودة إيميل أو حجز موعد: بعملها وبخبرك، ولا بسألك أول متل متدرب خايف؟',
      },
    },
    proposes: (value) => ({ riskTier: 'T1_REVERSIBLE', mode: value as PolicyMode }),
  },

  {
    id: 'rather.messages',
    chapter: 'rather',
    slot: 'policy.T1_MESSAGE.mode',
    format: 'this-or-that',
    value: z.enum(['AUTO_NOTIFY', 'ALWAYS_ASK']),
    options: messageOptions,
    importance: 'normal',
    copy: {
      en: {
        plain:
          'When I message or email someone for you (a supplier, a customer), should I send it and tell you, or show you first?',
        fun: 'When I write to people for you, do I hit send and tell you after, or show you first so you can fix my typos?',
      },
      ar: {
        plain: 'لما أبعت رسالة أو إيميل لحدا عنك (مورد، زبون)، بعتها وبخبرك، ولا بفرجيك قبل؟',
        fun: 'لما أكتب للناس عنك، بكبس إرسال وبخبرك بعدين، ولا بفرجيك قبل عشان تصلّح أغلاطي؟',
      },
    },
    proposes: (value) => ({ riskTier: 'T1_MESSAGE', mode: value as PolicyMode }),
  },

  // ── 6. When can I bother you? ────────────────────────────────────────────
  {
    id: 'bother.quietHours',
    chapter: 'bother',
    slot: 'member.quietHours',
    format: 'open',
    value: text(80),
    importance: 'normal',
    copy: {
      en: {
        plain: "When shouldn't I contact you?",
        fun: 'When are you off-limits? Sleep, family dinner, the match?',
      },
      ar: {
        plain: 'إمتى ما لازم أتواصل معك؟',
        fun: 'إمتى ممنوع أزعجك؟ وقت النوم، عزومة العيلة، ولا الماتش؟',
      },
    },
  },
  {
    id: 'bother.urgent',
    chapter: 'bother',
    slot: 'member.urgentChannel',
    format: 'scenario',
    value: choiceOf(urgentOptions),
    options: urgentOptions,
    importance: 'normal',
    copy: {
      en: {
        plain: 'If something urgent happens at night, how should I reach you?',
        fun: "It's 2 a.m. and something urgent comes up. Ring you, text you, or let you sleep and handle it?",
      },
      ar: {
        plain: 'إذا صار شي مستعجل بالليل، كيف أوصلك؟',
        fun: 'الساعة ٢ الصبح وصار شي مستعجل. برن عليك، بعتلك، ولا بخليك نايم وبتصرف؟',
      },
    },
  },

  // ── 7. Introduce me to your tools ────────────────────────────────────────
  {
    id: 'tools.where',
    chapter: 'tools',
    slot: 'tools.where',
    format: 'choice',
    value: choiceOf(whereOptions),
    options: whereOptions,
    importance: 'normal',
    copy: {
      en: {
        plain: 'Where do you keep track of your business?',
        fun: 'Where does your business actually live: spreadsheets, WhatsApp, a notebook, or your head?',
      },
      ar: {
        plain: 'وين بتتابع شغلك؟',
        fun: 'وين عايش شغلك فعلياً: إكسل، واتساب، دفتر، ولا براسك؟',
      },
    },
  },
  {
    id: 'tools.email',
    chapter: 'tools',
    slot: 'tools.email',
    format: 'open',
    value: text(120),
    importance: 'normal',
    copy: {
      en: {
        plain: 'Which email do you use for work?',
        fun: 'Which email do suppliers write to? I promise not to read the newsletters.',
      },
      ar: {
        plain: 'أي إيميل بتستعمل للشغل؟',
        fun: 'على أي إيميل بيبعتوا الموردين؟ بوعدك ما أقرأ النشرات الإعلانية.',
      },
    },
  },
  {
    id: 'tools.webmail',
    chapter: 'tools',
    slot: 'tools.webmail',
    format: 'choice',
    value: choiceOf(webmailOptions),
    options: webmailOptions,
    importance: 'normal',
    copy: {
      en: {
        plain: 'Where do you read that email?',
        fun: 'And where do you open it: Gmail, Outlook, or something else?',
      },
      ar: {
        plain: 'وين بتفتح الإيميل؟',
        fun: 'ووين بتفتحه: جيميل، أوتلوك، ولا إشي ثاني؟',
      },
    },
  },
  {
    id: 'tools.whatsapp',
    chapter: 'tools',
    slot: 'member.whatsapp',
    format: 'open',
    value: text(40),
    importance: 'normal',
    copy: {
      en: {
        plain:
          'What is your own WhatsApp number, with the country code? I send your updates there.',
        fun: "Your own WhatsApp number, with the country code? That's where your updates and summaries go. No memes, promise.",
      },
      ar: {
        plain: 'شو رقم الواتساب تبعك مع مفتاح الدولة؟ عليه ببعتلك التحديثات.',
        fun: 'رقم الواتساب تبعك مع مفتاح الدولة؟ عليه ببعتلك الملخصات والتحديثات، وبوعدك بلا ميمز.',
      },
    },
  },
  {
    id: 'tools.discord',
    chapter: 'tools',
    slot: 'member.discord',
    format: 'open',
    value: text(80),
    importance: 'normal',
    copy: {
      en: {
        plain: 'If you use Discord, which channel or username should I send your updates to?',
        fun: 'Discord person? Tell me the channel or your username and I will report there too.',
      },
      ar: {
        plain: 'إذا بتستعمل ديسكورد، على أي قناة أو اسم مستخدم ببعتلك التحديثات؟',
        fun: 'بتستعمل ديسكورد؟ قلّي القناة أو اسم المستخدم وببعتلك عليه كمان.',
      },
    },
  },
  {
    id: 'tools.watch',
    chapter: 'tools',
    slot: WATCH_SLOT,
    format: 'choice',
    value: choiceOf(watchOptions),
    options: watchOptions,
    importance: 'normal',
    copy: {
      en: {
        plain: 'How often should I check your WhatsApp, email and Discord for new messages?',
        fun: 'Want me to keep an eye on your WhatsApp, email and Discord? How often should I peek?',
      },
      ar: {
        plain: 'كل قديش أشيك على الواتساب والإيميل والديسكورد إذا في رسائل جديدة؟',
        fun: 'بدك أضل عيني على الواتساب والإيميل والديسكورد؟ كل قديش أطل؟',
      },
    },
  },
  {
    id: 'tools.watchRules',
    chapter: 'tools',
    slot: WATCH_RULES_SLOT,
    format: 'open',
    value: text(600),
    importance: 'normal',
    copy: {
      en: {
        plain:
          'When a new message comes in, what should I do with it? For example: tell me only about customers and suppliers, answer simple questions myself, ignore ads.',
        fun: 'New message lands. What do I do: tell you everything, only the important ones, or answer the easy ones myself?',
      },
      ar: {
        plain:
          'لما تيجي رسالة جديدة، شو أعمل فيها؟ مثلاً: احكيلي بس عن الزباين والموردين، رد على الأسئلة البسيطة، وتجاهل الإعلانات.',
        fun: 'إجت رسالة جديدة. شو أعمل: أحكيلك عن كل إشي، بس المهم، ولا أرد ع السهل لحالي؟',
      },
    },
  },
];

export const questionById = (id: string): Question | undefined =>
  QUESTIONS.find((q) => q.id === id);
export const questionsBySlot = (slot: string): Question[] =>
  QUESTIONS.filter((q) => q.slot === slot);

export const copyFor = (q: Question, lang: 'en' | 'ar', humor: HumorLevel | null): string =>
  humor === 'full' ? q.copy[lang].fun : q.copy[lang].plain;

// ── progress as sent to clients ───────────────────────────────────────────

export const OnboardingState = z.enum([
  'NotStarted',
  'InProgress',
  'Paused',
  'Deferred',
  'Essentials',
  'Completed',
]);
export type OnboardingState = z.infer<typeof OnboardingState>;

export const OnboardingProgressDto = z.object({
  state: OnboardingState,
  humorLevel: HumorLevel.nullable(),
  trustPercent: z.number().min(0).max(100),
  chapters: z.array(
    z.object({
      id: ChapterId,
      answered: z.number().int(),
      total: z.number().int(),
      done: z.boolean(),
    }),
  ),
  /** Questions to ask next, in order. */
  next: z.array(z.string()),
  /** Proposed policy rules waiting for confirmation on the summary screen. */
  proposedRules: z.array(
    z.object({
      id: z.uuid(),
      riskTier: z.string(),
      mode: z.string(),
      spendLimit: z.number().nullable(),
      currency: z.string().nullable(),
      sentence: z.string(),
    }),
  ),
});
export type OnboardingProgressDto = z.infer<typeof OnboardingProgressDto>;
