import React, { useState, useMemo } from 'react';
import {
  Info,
  BookOpen,
  HelpCircle,
  Sparkles,
  ShieldCheck,
  Headphones,
  Search,
  ChevronDown,
  Copy,
  Check,
  Smartphone,
  Globe,
  Database,
  Layers,
  Wrench,
  Printer,
  Lock,
  RefreshCw,
  UserCheck,
  FileText,
  CheckCircle2,
  Phone,
  Mail,
  MapPin,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { useTranslation } from 'react-i18next';
import { User, ShopConfig } from '../types';

type AboutSubTab = 'overview' | 'guide' | 'faq' | 'changelog' | 'privacy' | 'support';

interface AboutProgramTabProps {
  user: User;
  shopConfig: ShopConfig | null;
  dbMode: 'LOCAL' | 'CLOUD' | 'AUTO';
}

interface GuideSection {
  id: string;
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;
  bg: string;
  stepsAr: { title: string; desc: string }[];
  stepsEn: { title: string; desc: string }[];
}

interface FaqItem {
  id: string;
  qAr: string;
  qEn: string;
  aAr: string;
  aEn: string;
}

const APP_VERSION = '1.0';
const LAST_UPDATED = '2026-12';

export default function AboutProgramTab({ user, shopConfig, dbMode }: AboutProgramTabProps) {
  const { i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');

  const [subTab, setSubTab] = useState<AboutSubTab>('overview');
  const [guideSearch, setGuideSearch] = useState('');
  const [openGuideId, setOpenGuideId] = useState<string | null>('lifecycle');
  const [openFaqId, setOpenFaqId] = useState<string | null>('offline');
  const [copiedInfo, setCopiedInfo] = useState(false);

  const isNative = Capacitor.isNativePlatform();
  const platformLabel = isNative
    ? isEn
      ? 'Android App'
      : 'تطبيق أندرويد (Android)'
    : isEn
      ? 'Web Browser'
      : 'متصفح الويب (Web)';

  const dbModeLabel =
    dbMode === 'LOCAL'
      ? isEn
        ? 'Local (Offline SQLite)'
        : 'محلي (LOCAL)'
      : dbMode === 'CLOUD'
        ? isEn
          ? 'Cloud (Firebase)'
          : 'سحابي (CLOUD)'
        : isEn
          ? 'Hybrid Auto (Sync)'
          : 'هجين تلقائي (AUTO)';

  const roleLabel =
    user.role === 'admin'
      ? isEn
        ? 'System Admin'
        : 'مدير النظام'
      : user.role === 'manager'
        ? isEn
          ? 'Branch Manager'
          : 'مشرف / مدير'
        : user.role === 'data_entry'
          ? isEn
            ? 'Data Entry'
            : 'مدخل بيانات / مستخدم'
          : isEn
            ? 'Staff'
            : 'مستخدم';

  const subTabs: { id: AboutSubTab; labelAr: string; labelEn: string; icon: React.ComponentType<{ size?: number }> }[] = [
    { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview', icon: Info },
    { id: 'guide', labelAr: 'إرشادات الاستخدام', labelEn: 'User Guide', icon: BookOpen },
    { id: 'faq', labelAr: 'الأسئلة الشائعة', labelEn: 'FAQ', icon: HelpCircle },
    { id: 'changelog', labelAr: 'سجل التحديثات', labelEn: 'Updates', icon: Sparkles },
    { id: 'privacy', labelAr: 'الأمان والخصوصية', labelEn: 'Privacy', icon: ShieldCheck },
    { id: 'support', labelAr: 'الدعم والتواصل', labelEn: 'Support', icon: Headphones },
  ];

  const guideSections: GuideSection[] = useMemo(
    () => [
      {
        id: 'setup',
        titleAr: '1. التهيئة الأولى وإعدادات المحل',
        titleEn: '1. Initial Setup & Shop Details',
        summaryAr: 'إدخال بيانات المركز، الشعار، العملات، الحسابات، والمستخدمين.',
        summaryEn: 'Configure shop info, logo, currencies, funds, and users.',
        icon: Layers,
        color: 'text-blue-600 dark:text-blue-400',
        bg: 'bg-blue-500/10',
        stepsAr: [
          {
            title: 'بيانات المحل والشعار',
            desc: 'من الإعدادات ← مدخلات البيانات الرئيسية ← بيانات المحل، أدخل اسم المركز وأرقام التواصل والعنوان وارفع الشعار بخلفية بيضاء ليظهر بوضوح في الفواتير والتقارير.',
          },
          {
            title: 'العملات وطرق الدفع والخزائن',
            desc: 'أضف العملات المعتمدة وأسعار الصرف والصناديق (نقدي / بنكي) قبل تسجيل أي حركة مالية لضمان دقة الأرصدة.',
          },
          {
            title: 'المستخدمون والمهندسون والصلاحيات',
            desc: 'من إعدادات المستخدمين أضف حسابات الموظفين وحدد صلاحيات كل قسم بدقة، ومن قسم التصنيفات والمهندسين أضف فنيي الصيانة وأنواع الأجهزة.',
          },
        ],
        stepsEn: [
          {
            title: 'Shop Info & Logo',
            desc: 'Go to Settings → Main Data Inputs → Shop Details to set your shop name, phones, address, and upload a clean logo with a white background for printed receipts.',
          },
          {
            title: 'Currencies, Funds & Payment Methods',
            desc: 'Configure active currencies, exchange rates, and cash/bank funds before recording transactions.',
          },
          {
            title: 'Users, Engineers & Permissions',
            desc: 'Create staff accounts with granular per-module permissions and add technicians under Categories & Engineers.',
          },
        ],
      },
      {
        id: 'lifecycle',
        titleAr: '2. دورة حياة جهاز الصيانة (من الاستلام للتسليم)',
        titleEn: '2. Device Maintenance Lifecycle',
        summaryAr: 'الخطوات الخمس الكاملة لمتابعة الأجهزة داخل المركز.',
        summaryEn: 'The 5 sequential stages from device intake to customer delivery.',
        icon: Wrench,
        color: 'text-orange-600 dark:text-orange-400',
        bg: 'bg-orange-500/10',
        stepsAr: [
          {
            title: 'أولاً: دخول أجهزة',
            desc: 'سجّل العميل (أو اختره من جهات الاتصال/العملاء)، أضف الجهاز ونوع العطل والملحقات، ثم اطبع سند الاستلام أو أرسله للعميل.',
          },
          {
            title: 'ثانياً: الفحص',
            desc: 'بعد معاينة المهندس، سجّل نتيجة الفحص الفني والتكلفة التقديرية وحالة الجهاز ليصبح جاهزاً لموافقة العميل.',
          },
          {
            title: 'ثالثاً: الموافقة',
            desc: 'اعرض التكلفة على العميل وسجّل قراره (موافقة على الصيانة أو رفض)، مع إمكانية إرسال رسالة واتساب مباشرة.',
          },
          {
            title: 'رابعاً: الصيانة',
            desc: 'نفّذ الإصلاح وأربط قطع الغيار المستخدمة من المخزون وحدد المهندس المنفذ وأجره، ثم حوّل حالة الجهاز إلى جاهز للتسليم.',
          },
          {
            title: 'خامساً: خروج أجهزة',
            desc: 'عند حضور العميل، اختر طريقة الدفع (نقدي/آجل/حوالة) ليتم ترحيل المبلغ للخزينة وإصدار الفاتورة النهائية.',
          },
        ],
        stepsEn: [
          {
            title: '1. Device Entry',
            desc: 'Register customer and device details, reported fault, and accessories, then print or share the intake receipt.',
          },
          {
            title: '2. Inspection',
            desc: 'Record technical diagnosis, estimated cost, and inspection notes.',
          },
          {
            title: '3. Approval',
            desc: 'Confirm customer approval or rejection and notify via WhatsApp if needed.',
          },
          {
            title: '4. Maintenance',
            desc: 'Perform the repair, attach consumed spare parts from inventory, assign the technician, and mark the device Ready.',
          },
          {
            title: '5. Device Exit',
            desc: 'Collect payment (cash/credit/bank), update treasury balances automatically, and print the final invoice.',
          },
        ],
      },
      {
        id: 'sales',
        titleAr: '3. الخدمات الإضافية والمبيعات السريعة',
        titleEn: '3. Additional Services & Quick Sales',
        summaryAr: 'فواتير البيع المباشر، المشتريات، والمرتجعات.',
        summaryEn: 'Direct sales invoices, purchases, and returns.',
        icon: FileText,
        color: 'text-emerald-600 dark:text-emerald-400',
        bg: 'bg-emerald-500/10',
        stepsAr: [
          {
            title: 'فواتير البيع والمشتريات',
            desc: 'يمكنك إصدار فواتير بيع قطع غيار أو خدمات سريعة مباشرة دون المرور بدورة دخول وخروج أجهزة الصيانة، مع تحديث المخزون والخزينة تلقائياً.',
          },
          {
            title: 'البحث والأرشفة',
            desc: 'استخدم شاشة الفواتير أو البحث السريع برقم الفاتورة أو رقم هاتف العميل للوصول لأي فاتورة قديمة أو طباعتها مجدداً.',
          },
        ],
        stepsEn: [
          {
            title: 'Direct Sales & Purchases',
            desc: 'Issue direct part sales or purchase invoices without going through the repair intake flow, updating stock and vault automatically.',
          },
          {
            title: 'Search & Archive',
            desc: 'Use Invoices or Quick Search by invoice number or customer phone to locate and reprint any record.',
          },
        ],
      },
      {
        id: 'vault-inventory',
        titleAr: '4. الحسابات والخزينة والمخزون',
        titleEn: '4. Accounts, Vault & Inventory',
        summaryAr: 'متابعة الصناديق، السندات، الديون، وجرد القطع.',
        summaryEn: 'Manage cash funds, vouchers, debts, and spare parts stock.',
        icon: Database,
        color: 'text-purple-600 dark:text-purple-400',
        bg: 'bg-purple-500/10',
        stepsAr: [
          {
            title: 'سندات القبض والصرف والمصاريف',
            desc: 'من قسم الحسابات (الخزينة) يمكنك تسجيل سندات القبض من العملاء المديونين، وسندات الصرف والمصروفات، والتحويل بين الصناديق والعملات.',
          },
          {
            title: 'مخزون قطع الغيار والتفكيك',
            desc: 'راقب الكميات المتوفرة وقيمة المخزون المتوقعة، وسجّل دفعات التفكيك (التشليح) لاستخلاص القطع وإضافتها للمخزون.',
          },
        ],
        stepsEn: [
          {
            title: 'Receipts, Payments & Transfers',
            desc: 'Record customer debt payments, shop expenses, and currency/fund transfers inside the Accounts module.',
          },
          {
            title: 'Spare Parts & Disassembly',
            desc: 'Track remaining part quantities, estimated stock value, and disassembly batches.',
          },
        ],
      },
      {
        id: 'print-backup',
        titleAr: '5. الطباعة والنسخ الاحتياطي والمزامنة',
        titleEn: '5. Printing, Backup & Sync',
        summaryAr: 'إعدادات الطابعة الحرارية وA4 وحماية البيانات السحابية.',
        summaryEn: 'Thermal 80mm / A4 printing, PDF sharing, and cloud/local backups.',
        icon: Printer,
        color: 'text-amber-600 dark:text-amber-400',
        bg: 'bg-amber-500/10',
        stepsAr: [
          {
            title: 'خيارات الطباعة والمشاركة',
            desc: 'يدعم النظام الطباعة على ورق A4 أو الطابعات الحرارية 80mm، بالإضافة إلى حفظ الفاتورة بصيغة PDF أو صورة ومشاركتها مباشرة.',
          },
          {
            title: 'النسخ الاحتياطي ونقاط الاستعادة',
            desc: 'من الإعدادات ← إدارة متقدمة، يمكنك تصدير نسخة احتياطية كاملة في أي وقت أو إنشاء نقاط استعادة سحابية قبل التعديلات الكبيرة.',
          },
        ],
        stepsEn: [
          {
            title: 'Printing & Sharing',
            desc: 'Supports both A4 and 80mm thermal receipts, plus one-tap PDF or image export and sharing.',
          },
          {
            title: 'Backups & Cloud Restore Points',
            desc: 'Go to Settings → Advanced Management to export full JSON backups or create cloud restore points.',
          },
        ],
      },
    ],
    []
  );

  const faqItems: FaqItem[] = useMemo(
    () => [
      {
        id: 'offline',
        qAr: 'ماذا يحدث إذا انقطع الإنترنت أثناء العمل؟',
        qEn: 'What happens if the internet disconnects while working?',
        aAr: 'إذا كان وضع قاعدة البيانات على "محلي (LOCAL)" أو "هجين تلقائي (AUTO)" فسيستمر النظام بالعمل وحفظ جميع الفواتير والسندات محلياً دون توقف، وفي الوضع الهجين تتم المزامنة تلقائياً عند عودة الاتصال.',
        aEn: 'When using LOCAL or Hybrid AUTO mode, all invoices and transactions continue saving locally without interruption and sync automatically once online in Hybrid mode.',
      },
      {
        id: 'logo',
        qAr: 'كيف أغيّر شعار المحل ليظهر بشكل واضح في المطبوعات؟',
        qEn: 'How do I set or fix the shop logo on printed invoices?',
        aAr: 'ادخل إلى الإعدادات ← مدخلات البيانات الرئيسية ← بيانات المحل، واختر صورة مربعة متناسقة بخلفية بيضاء صافية (وليست شفافة) ثم احفظ التغييرات.',
        aEn: 'Go to Settings → Main Data Inputs → Shop Details and upload a balanced square image with a solid white background, then save.',
      },
      {
        id: 'print-size',
        qAr: 'كيف أبدّل بين مقاس الطباعة A4 والطابعة الحرارية 80mm؟',
        qEn: 'How do I switch between A4 and 80mm thermal receipt layout?',
        aAr: 'يمكنك اختيار مقاس الطباعة الافتراضي من الإعدادات العامة، أو التبديل الفوري بين A4 و80mm من أعلى نافذة معاينة الطباعة قبل تنفيذ الأمر.',
        aEn: 'Set your default paper size in General Settings, or switch immediately inside the Print Preview header before printing.',
      },
      {
        id: 'security',
        qAr: 'كيف أفعّل البصمة أو الرمز السري وأغير مدة الجلسة؟',
        qEn: 'How do I enable biometric/PIN lock and adjust session timeout?',
        aAr: 'ادخل إلى الإعدادات العامة ← تبويب الأمان والخصوصية، ومن هناك يمكنك تفعيل البصمة أو الرمز السري وتحديد مهلة القفل التلقائي عند عدم الاستخدام.',
        aEn: 'Open Settings → General Settings → Security & Privacy tab to configure biometric unlock, PIN, and inactivity timeout.',
      },
      {
        id: 'backup-restore',
        qAr: 'كيف أنقل بياناتي لهاتف جديد أو أسترجع نسخة سابقة؟',
        qEn: 'How do I move data to a new device or restore a backup?',
        aAr: 'استخدم نفس حساب Firebase السحابي في الوضع الهجين/السحابي، أو قم بتصدير ملف نسخة احتياطية من "إدارة متقدمة" ثم استيراده في الجهاز الجديد.',
        aEn: 'Sign in with your cloud account in Cloud/Hybrid mode, or export a backup file from Advanced Management and import it on the new device.',
      },
    ],
    []
  );

  const changelogEntries = [
    {
      version: 'v1.0',
      dateAr: 'الإصدار الحالي',
      dateEn: 'Current Release',
      badgeAr: 'مستقر',
      badgeEn: 'Stable',
      itemsAr: [
        'إطلاق الهوية البصرية الجديدة الموحدة باسم «إدارة مراكز الصيانة / Maintenance Center» للويب والأندرويد.',
        'إضافة قسم «عن البرنامج» المتكامل متضمناً دليل الاستخدام التفاعلي والأسئلة الشائعة ومعلومات البيئة.',
        'دمج تبويب الأمان والخصوصية داخل الإعدادات العامة لتنظيم الوصول للبصمة والرمز السري ومدة الجلسة.',
        'دعم العمل الهجين والمحلي عبر SQLite مع المزامنة السحابية ونقاط الاستعادة الفورية.',
        'تحسين قوالب الطباعة (A4 و80mm) وتصدير ومشاركة الفواتير والتقارير المالية.',
      ],
      itemsEn: [
        'Unified branding across Web & Android as "Maintenance Center" with redesigned app icons and splash screens.',
        'Added the comprehensive "About the App" module with interactive User Guide, FAQ, and system overview.',
        'Unified Security & Privacy (Biometric, PIN, Session Timeout) inside General Settings.',
        'Hybrid Local SQLite + Firebase Cloud synchronization with Cloud Restore Points.',
        'Enhanced A4 & 80mm thermal printing, PDF sharing, and inventory/financial reporting.',
      ],
    },
  ];

  const filteredGuides = useMemo(() => {
    const q = guideSearch.trim().toLowerCase();
    if (!q) return guideSections;
    return guideSections.filter((sec) => {
      const title = (isEn ? sec.titleEn : sec.titleAr).toLowerCase();
      const summary = (isEn ? sec.summaryEn : sec.summaryAr).toLowerCase();
      const steps = isEn ? sec.stepsEn : sec.stepsAr;
      return (
        title.includes(q) ||
        summary.includes(q) ||
        steps.some((s) => s.title.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q))
      );
    });
  }, [guideSearch, guideSections, isEn]);

  const handleCopySystemInfo = async () => {
    const lines = [
      `App: ${isEn ? 'Maintenance Center' : 'إدارة مراكز الصيانة'} (v${APP_VERSION})`,
      `Platform: ${isNative ? 'Android' : 'Web'}`,
      `Database Mode: ${dbMode}`,
      `User: ${user.username} (${user.role})`,
      `Shop: ${shopConfig?.shopName || '-'}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedInfo(true);
      setTimeout(() => setCopiedInfo(false), 2200);
    } catch {
      setCopiedInfo(false);
    }
  };

  return (
    <div
      className="space-y-5 pb-8 text-right font-cairo"
      dir={isEn ? 'ltr' : 'rtl'}
    >
      {/* Top Hero Banner */}
      <div className="p-5 bg-slate-50 dark:bg-white/5 rounded-3xl border border-slate-200/80 dark:border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl overflow-hidden shadow-lg shadow-orange-600/20 border border-orange-500/20 shrink-0 bg-white">
            <img
              src="/pwa-192x192.png"
              alt={isEn ? 'Maintenance Center' : 'إدارة مراكز الصيانة'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-black text-slate-900 dark:text-white text-lg sm:text-xl">
                {isEn ? 'Maintenance Center' : 'إدارة مراكز الصيانة'}
              </h3>
              <span className="px-2.5 py-0.5 text-[11px] font-black bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25 rounded-lg font-mono">
                v{APP_VERSION}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
              {isEn
                ? 'Integrated workshop management, device tracking, treasury, inventory, and invoicing system.'
                : 'نظام متكامل لإدارة مراكز الصيانة، متابعة الأجهزة، الحسابات، المخزون، والفوترة.'}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 bg-slate-100 dark:bg-white/5 p-1.5 rounded-2xl border border-slate-200 dark:border-white/10">
        {subTabs.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-orange-600 text-white shadow-md theme-preserve-white'
                  : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-white/5'
              }`}
            >
              <Icon size={15} />
              <span className="truncate">{isEn ? tab.labelEn : tab.labelAr}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {subTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-center gap-3">
              <div className="p-2.5 bg-orange-500/10 text-orange-600 dark:text-orange-400 rounded-xl shrink-0">
                <Smartphone size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-gray-400 font-bold">
                  {isEn ? 'Current Platform' : 'المنصة الحالية'}
                </p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">{platformLabel}</p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-center gap-3">
              <div className="p-2.5 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 rounded-xl shrink-0">
                <Database size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-gray-400 font-bold">
                  {isEn ? 'Active Database Mode' : 'وضع قاعدة البيانات'}
                </p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">{dbModeLabel}</p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
                <UserCheck size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-gray-400 font-bold">
                  {isEn ? 'Signed-in User' : 'المستخدم النشط'}
                </p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                  {user.username} — <span className="text-xs font-bold text-slate-500 dark:text-gray-400">{roleLabel}</span>
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-center gap-3">
              <div className="p-2.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
                <Globe size={20} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500 dark:text-gray-400 font-bold">
                  {isEn ? 'Registered Center / Shop' : 'المركز / المحل المسجل'}
                </p>
                <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                  {shopConfig?.shopName || (isEn ? 'Not configured yet' : 'لم يتم تعيين الاسم بعد')}
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 bg-slate-50 dark:bg-white/5 rounded-3xl border border-slate-200/80 dark:border-white/5 space-y-3">
            <h4 className="font-black text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <CheckCircle2 size={18} className="text-orange-600 dark:text-orange-400" />
              <span>{isEn ? 'Core System Capabilities' : 'أبرز ركائز ومميزات النظام'}</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600 dark:text-gray-300">
              <div className="p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  {isEn ? 'Full Repair Workflow' : 'دورة صيانة متكاملة'}
                </span>
                {isEn
                  ? 'Track every device through Entry, Inspection, Approval, Repair, and Exit.'
                  : 'متابعة دقيقة لكل جهاز من الاستلام والفحص والموافقة حتى الصيانة والتسليم.'}
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  {isEn ? 'Multi-Currency Accounting' : 'خزينة وحسابات متعددة العملات'}
                </span>
                {isEn
                  ? 'Manage funds, receipts, customer debts, expenses, and transfers seamlessly.'
                  : 'إدارة الصناديق والديون وسندات القبض والصرف والمصاريف بدقة مالية عالية.'}
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  {isEn ? 'Offline & Hybrid Sync' : 'عمل مستمر محلياً وسحابياً'}
                </span>
                {isEn
                  ? 'Local SQLite storage with automatic cloud synchronization and restore points.'
                  : 'قاعدة بيانات محلية سريعة مع مزامنة سحابية ونقاط استعادة آمنة للبيانات.'}
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5">
                <span className="font-bold text-slate-900 dark:text-white block mb-0.5">
                  {isEn ? 'Flexible Printing & Sharing' : 'طباعة A4 و 80mm ومشاركة PDF'}
                </span>
                {isEn
                  ? 'Generate thermal receipts, A4 reports, and instant WhatsApp PDF/image shares.'
                  : 'إصدار سندات وفواتير حرارية أو A4 مع تصدير PDF وصور ومشاركتها بضغطة زر.'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER GUIDE */}
      {subTab === 'guide' && (
        <div className="space-y-4">
          <div className="relative">
            <Search
              size={16}
              className={`absolute top-1/2 -translate-y-1/2 text-slate-400 ${isEn ? 'left-3.5' : 'right-3.5'}`}
            />
            <input
              type="text"
              value={guideSearch}
              onChange={(e) => setGuideSearch(e.target.value)}
              placeholder={isEn ? 'Search user guide (e.g. inspection, print, backup)...' : 'ابحث في الإرشادات (مثل: فحص، طباعة، نسخة احتياطية، شعار)...'}
              className={`w-full py-2.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-orange-500 ${
                isEn ? 'pl-10 pr-4' : 'pr-10 pl-4'
              }`}
            />
          </div>

          {filteredGuides.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 text-xs text-slate-500 dark:text-gray-400">
              {isEn ? 'No matching guide topics found.' : 'لا توجد نتائج مطابقة لبحثك في الإرشادات.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredGuides.map((sec) => {
                const Icon = sec.icon;
                const isOpen = guideSearch.trim().length > 0 || openGuideId === sec.id;
                const steps = isEn ? sec.stepsEn : sec.stepsAr;
                return (
                  <div
                    key={sec.id}
                    className="bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenGuideId(isOpen && !guideSearch.trim() ? null : sec.id)}
                      className="w-full p-4 flex items-center justify-between gap-3 text-right rtl:text-right ltr:text-left cursor-pointer hover:bg-slate-100/60 dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`p-2.5 ${sec.bg} ${sec.color} rounded-xl shrink-0`}>
                          <Icon size={18} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                            {isEn ? sec.titleEn : sec.titleAr}
                          </h4>
                          <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-0.5 truncate">
                            {isEn ? sec.summaryEn : sec.summaryAr}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        size={18}
                        className={`text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-orange-500' : ''}`}
                      />
                    </button>

                    {isOpen && (
                      <div className="px-4 pb-4 pt-1 space-y-2.5 border-t border-slate-200/60 dark:border-white/5">
                        {steps.map((st, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-white dark:bg-[#161616] border border-slate-200/70 dark:border-white/5"
                          >
                            <p className="text-xs font-black text-orange-600 dark:text-orange-400 mb-1">
                              {st.title}
                            </p>
                            <p className="text-xs leading-relaxed text-slate-600 dark:text-gray-300">
                              {st.desc}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: FAQ */}
      {subTab === 'faq' && (
        <div className="space-y-2.5">
          {faqItems.map((item) => {
            const isOpen = openFaqId === item.id;
            return (
              <div
                key={item.id}
                className="bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                  className="w-full p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-100/60 dark:hover:bg-white/[0.04] transition-colors text-right rtl:text-right ltr:text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <HelpCircle size={17} className="text-orange-600 dark:text-orange-400 shrink-0" />
                    <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white">
                      {isEn ? item.qEn : item.qAr}
                    </span>
                  </div>
                  <ChevronDown
                    size={17}
                    className={`text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-orange-500' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-slate-200/60 dark:border-white/5 text-xs leading-relaxed text-slate-600 dark:text-gray-300">
                    {isEn ? item.aEn : item.aAr}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 4: CHANGELOG */}
      {subTab === 'changelog' && (
        <div className="space-y-3">
          {changelogEntries.map((entry) => (
            <div
              key={entry.version}
              className="p-5 bg-slate-50 dark:bg-white/5 rounded-3xl border border-slate-200/80 dark:border-white/5 space-y-3"
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-orange-600 dark:text-orange-400" />
                  <h4 className="font-black text-sm text-slate-900 dark:text-white font-mono">
                    {entry.version}
                  </h4>
                  <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-md">
                    {isEn ? entry.badgeEn : entry.badgeAr}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-gray-400 font-bold">
                  {isEn ? entry.dateEn : entry.dateAr} ({LAST_UPDATED})
                </span>
              </div>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-gray-300">
                {(isEn ? entry.itemsEn : entry.itemsAr).map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500 mt-1.5 shrink-0" />
                    <span className="leading-relaxed">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {/* TAB 5: PRIVACY & SECURITY */}
      {subTab === 'privacy' && (
        <div className="space-y-3">
          <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
            <div className="p-2.5 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
              <Database size={18} />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {isEn ? 'Data Storage & Cloud Sync' : 'حفظ البيانات والمزامنة'}
              </h4>
              <p className="text-xs text-slate-600 dark:text-gray-300 mt-1 leading-relaxed">
                {isEn
                  ? 'All operational records are stored inside your local SQLite database and/or your connected Firebase Cloud project under your control.'
                  : 'تُحفظ جميع بيانات الفواتير والعملاء والصيانة محلياً في قاعدة SQLite على جهازك و/أو في مشروع Firebase السحابي الخاص بك، دون مشاركتها مع أي طرف ثالث.'}
              </p>
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
            <div className="p-2.5 bg-orange-500/10 text-orange-600 dark:text-orange-400 rounded-xl shrink-0">
              <Lock size={18} />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {isEn ? 'Session Protection & Access Control' : 'حماية الجلسة والصلاحيات'}
              </h4>
              <p className="text-xs text-slate-600 dark:text-gray-300 mt-1 leading-relaxed">
                {isEn
                  ? 'Supports biometric fingerprint unlock, PIN protection, automatic inactivity lock, and per-module user permissions.'
                  : 'يدعم النظام قفل البصمة والرمز السري (PIN) وقفل الجلسة التلقائي عند عدم الاستخدام، مع نظام صلاحيات دقيق لكل مستخدم وقسم.'}
              </p>
            </div>
          </div>

          <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
            <div className="p-2.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-xl shrink-0">
              <RefreshCw size={18} />
            </div>
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                {isEn ? 'Device Permissions Usage' : 'استخدام أذونات الجهاز'}
              </h4>
              <p className="text-xs text-slate-600 dark:text-gray-300 mt-1 leading-relaxed">
                {isEn
                  ? 'Contacts permission is only used when picking a customer phone number; storage/share permissions are only used for exporting PDFs and backups.'
                  : 'يُستخدم إذن جهات الاتصال فقط عند اختيارك لرقم عميل لتسريع الإدخال، وتُستخدم أذونات التخزين والمشاركة لحفظ وتصدير الفواتير وملفات النسخ الاحتياطي.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: SUPPORT & SYSTEM INFO COPY */}
      {subTab === 'support' && (
        <div className="space-y-4">
          <div className="p-5 bg-slate-50 dark:bg-white/5 rounded-3xl border border-slate-200/80 dark:border-white/5 space-y-3">
            <h4 className="font-black text-sm text-slate-900 dark:text-white">
              {isEn ? 'Registered Center Contact Details' : 'بيانات التواصل المسجلة للمركز'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5 flex items-center gap-2.5">
                <Phone size={15} className="text-orange-500 shrink-0" />
                <span className="text-slate-700 dark:text-gray-200 font-mono" dir="ltr">
                  {shopConfig?.phone1 || shopConfig?.phone2 || (isEn ? 'Not set' : 'غير مسجل')}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5 flex items-center gap-2.5">
                <Mail size={15} className="text-orange-500 shrink-0" />
                <span className="text-slate-700 dark:text-gray-200 truncate" dir="ltr">
                  {shopConfig?.email || (isEn ? 'Not set' : 'غير مسجل')}
                </span>
              </div>
              {shopConfig?.address && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-white dark:bg-white/5 border border-slate-200/60 dark:border-white/5 flex items-center gap-2.5">
                  <MapPin size={15} className="text-orange-500 shrink-0" />
                  <span className="text-slate-700 dark:text-gray-200">{shopConfig.address}</span>
                </div>
              )}
            </div>
          </div>

          <div className="p-5 bg-slate-50 dark:bg-white/5 rounded-3xl border border-slate-200/80 dark:border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h4 className="font-black text-sm text-slate-900 dark:text-white">
                {isEn ? 'Diagnostic System Info' : 'نسخ بيانات النظام للدعم الفني'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-gray-400 mt-1">
                {isEn
                  ? 'Copy version, platform, and database mode details to attach with support requests.'
                  : 'نسخ رقم الإصدار ونوع المنصة ووضع قاعدة البيانات لإرفاقها عند طلب المساعدة الفنية.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySystemInfo}
              className="bg-orange-600 hover:bg-orange-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer shrink-0 theme-preserve-white"
            >
              {copiedInfo ? <Check size={16} /> : <Copy size={16} />}
              <span>
                {copiedInfo
                  ? isEn
                    ? 'Copied!'
                    : 'تم النسخ ✓'
                  : isEn
                    ? 'Copy System Info'
                    : 'نسخ بيانات النظام'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
