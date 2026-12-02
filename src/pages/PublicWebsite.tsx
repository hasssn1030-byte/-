import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Globe,
  Menu,
  ShieldCheck,
  Sparkles,
  Video,
  MessageSquare,
  CreditCard,
  X,
} from 'lucide-react';
import { NexoraLogo, ImageWithFallback } from '../components/NexoraBrand';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { CmsSection, Stage, Subject } from '../types/nexora';

interface PublicBootstrap {
  cms: {
    sections: CmsSection[];
    theme: {
      navyColor?: string;
      primaryColor?: string;
      greenColor?: string;
      bgColor?: string;
    };
  };
  stages: Stage[];
  subjects: Subject[];
  settings: {
    platformName?: string;
    taglineEn?: string;
    taglineAr?: string;
    supportEmail?: string;
    supportPhone?: string;
  };
}

export function PublicWebsite({ initialSubPage }: { initialSubPage?: string }) {
  const { lang, setLang, navigate, user } = useApp();
  const [data, setData] = useState<PublicBootstrap | null>(null);
  const [activeSubPage, setActiveSubPage] = useState<string>(initialSubPage || 'home');
  const [openFaq, setOpenFaq] = useState<string | null>('q1');
  const [mobileMenu, setMobileMenu] = useState(false);

  // Contact form state
  const [contactForm, setContactForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [contactStatus, setContactStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sendingContact, setSendingContact] = useState(false);

  useEffect(() => {
    setActiveSubPage(initialSubPage || 'home');
  }, [initialSubPage]);

  useEffect(() => {
    apiFetch<PublicBootstrap>('/api/public/bootstrap')
      .then(setData)
      .catch(() => {
        // fallback handled by loading state
      });
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingContact(true);
    setContactStatus(null);
    try {
      const res = await apiFetch<{ reference: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactStatus({
        type: 'ok',
        text:
          lang === 'ar'
            ? `تم استلام رسالتك بنجاح. رقم المرجع: ${res.reference}`
            : `Inquiry received. Reference: ${res.reference}`,
      });
      setContactForm({ name: '', email: '', subject: '', message: '' });
    } catch (err) {
      setContactStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Submission failed.',
      });
    } finally {
      setSendingContact(false);
    }
  };

  const sections = data?.cms?.sections ?? [];
  const getSection = (type: CmsSection['type']) => sections.find((s) => s.type === type && s.visible);

  const hero = getSection('hero');
  const stagesSec = getSection('stages');
  const subjectsSec = getSection('subjects');
  const featuresSec = getSection('features');
  const howSec = getSection('how_it_works');
  const aboutSec = getSection('about');
  const testimonialsSec = getSection('testimonials');
  const faqSec = getSection('faq');
  const contactSec = getSection('contact');

  const legalPages: Record<string, { titleEn: string; titleAr: string; bodyEn: string[]; bodyAr: string[] }> = {
    terms: {
      titleEn: 'Terms and Conditions',
      titleAr: 'الشروط والأحكام',
      bodyEn: [
        'NEXORA provides a regulated online educational workspace connecting registered students, verified educators, and authorized parents.',
        'All bookings, classroom interactions, and homework submissions must adhere to academic integrity and platform conduct guidelines.',
        'Teacher discovery, schedules, and lesson pricing are accessible exclusively to authenticated users inside the Student Application.',
      ],
      bodyAr: [
        'توفر منصة نيكسورا بيئة تعليمية إلكترونية منظمة تربط الطلاب المسجلين بالمعلمين المعتمدين وأولياء الأمور المصرح لهم.',
        'تخضع جميع الحجوزات والتفاعلات داخل الفصول الافتراضية والواجبات لمعايير النزاهة الأكاديمية وسلوك المنصة.',
        'ملفات المعلمين وجداولهم وأسعار الحصص متاحة حصرياً للمستخدمين المسجلين داخل تطبيق الطالب.',
      ],
    },
    privacy: {
      titleEn: 'Privacy Policy',
      titleAr: 'سياسة الخصوصية',
      bodyEn: [
        'NEXORA protects student, teacher, and parent personal data with strict role-based isolation and encrypted session controls.',
        'Parents may access a student’s academic records only after completing Student ID linking and verification.',
        'WhatsApp notifications and AI assistant conversations require explicit user consent and follow configurable quiet-hour rules.',
      ],
      bodyAr: [
        'تحمي نيكسورا بيانات الطلاب والمعلمين وأولياء الأمور عبر عزل صارم للصلاحيات وجلسات مشفرة.',
        'لا يُسمح لولي الأمر بالوصول إلى بيانات الطالب إلا بعد إتمام الربط والتحقق من رقم الطالب.',
        'تخضع إشعارات واتساب ومحادثات المساعد الذكي لموافقة المستخدم وإعدادات ساعات الهدوء.',
      ],
    },
    cancellation: {
      titleEn: 'Cancellation Policy',
      titleAr: 'سياسة الإلغاء',
      bodyEn: [
        'Students and teachers may cancel or reschedule confirmed lessons up to 24 hours before the scheduled start time without penalty.',
        'Pending WhatsApp reminders (24-hour and 60-minute alerts) are automatically cancelled when a lesson is cancelled or rescheduled.',
      ],
      bodyAr: [
        'يمكن للطلاب والمعلمين إلغاء أو إعادة جدولة الحصص المؤكدة قبل موعدها بـ 24 ساعة على الأقل دون رسوم.',
        'يتم إلغاء تذكيرات واتساب المجدولة تلقائياً عند إلغاء الحصة أو تغيير موعدها.',
      ],
    },
    refund: {
      titleEn: 'Refund Policy',
      titleAr: 'سياسة الاسترداد',
      bodyEn: [
        'Eligible refund requests for verified Paymob payments are reviewed by NEXORA Finance Administration and recorded via auditable ledger reversal entries.',
        'Approved refunds are processed back to the original payment channel within 5 to 10 business days.',
      ],
      bodyAr: [
        'تُراجع طلبات الاسترداد للمدفوعات الموثقة عبر Paymob من قِبل الإدارة المالية وتُوثق بقيود عكسية في السجل المالي.',
        'تُرد المبالغ المعتمدة عبر وسيلة الدفع الأصلية خلال 5 إلى 10 أيام عمل.',
      ],
    },
  };

  const renderLegalView = (key: string) => {
    const doc = legalPages[key];
    if (!doc) return null;
    const paragraphs = lang === 'ar' ? doc.bodyAr : doc.bodyEn;
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <button
          type="button"
          onClick={() => setActiveSubPage('home')}
          className="text-sm font-medium text-[#3185D8] hover:underline mb-6 inline-flex items-center gap-1"
        >
          {lang === 'ar' ? 'العودة للرئيسية' : 'Back to Home'}
        </button>
        <div className="bg-white rounded-2xl border border-slate-200 p-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#173D6A] mb-6">
            {lang === 'ar' ? doc.titleAr : doc.titleEn}
          </h1>
          <div className="space-y-4 text-slate-700 leading-relaxed">
            {paragraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </div>
      </section>
    );
  };

  const featureIcon = (name?: string) => {
    switch (name) {
      case 'Video':
        return <Video className="w-5 h-5 text-[#3185D8]" />;
      case 'ShieldCheck':
        return <ShieldCheck className="w-5 h-5 text-[#269B69]" />;
      case 'CreditCard':
        return <CreditCard className="w-5 h-5 text-[#173D6A]" />;
      case 'MessageSquare':
        return <MessageSquare className="w-5 h-5 text-[#269B69]" />;
      default:
        return <Sparkles className="w-5 h-5 text-[#3185D8]" />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#173D6A] flex flex-col">
      {/* Strict 3-zone Top Navigation Bar — NO admin links, NO private teacher prices */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveSubPage('home');
              navigate('/');
            }}
            className="whitespace-nowrap shrink-0"
          >
            <NexoraLogo />
          </a>

          {/* Zone 2: 5 concise single-line links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600" aria-label="Main navigation">
            <a
              href="#about"
              onClick={(e) => {
                e.preventDefault();
                setActiveSubPage('home');
                setTimeout(() => document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' }), 30);
              }}
              className="hover:text-[#173D6A] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'عن نيكسورا' : 'About'}
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                setActiveSubPage('home');
                setTimeout(() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' }), 30);
              }}
              className="hover:text-[#173D6A] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'كيف تعمل' : 'How It Works'}
            </a>
            <a
              href="#stages"
              onClick={(e) => {
                e.preventDefault();
                setActiveSubPage('home');
                setTimeout(() => document.getElementById('stages')?.scrollIntoView({ behavior: 'smooth' }), 30);
              }}
              className="hover:text-[#173D6A] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'المراحل التعليمية' : 'Educational Stages'}
            </a>
            <a
              href="#faq"
              onClick={(e) => {
                e.preventDefault();
                setActiveSubPage('home');
                setTimeout(() => document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' }), 30);
              }}
              className="hover:text-[#173D6A] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'الأسئلة الشائعة' : 'FAQ'}
            </a>
            <a
              href="#contact"
              onClick={(e) => {
                e.preventDefault();
                setActiveSubPage('home');
                setTimeout(() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' }), 30);
              }}
              className="hover:text-[#173D6A] transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'تواصل معنا' : 'Contact'}
            </a>
          </nav>

          {/* Zone 3: Auth Actions */}
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            {user && user.role !== 'admin' ? (
              <button
                type="button"
                onClick={() => navigate(`/${user.role}`)}
                className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-sm font-semibold hover:bg-[#102c4d] transition-colors whitespace-nowrap shrink-0"
              >
                {lang === 'ar' ? 'الانتقال إلى لوحتي' : 'Open My Portal'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="px-3 py-2 text-sm font-semibold text-[#173D6A] hover:text-[#3185D8] transition-colors whitespace-nowrap shrink-0"
                >
                  {lang === 'ar' ? 'تسجيل الدخول' : 'Login'}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="px-4 py-2 rounded-xl bg-[#3185D8] text-white text-sm font-semibold hover:bg-[#256db6] transition-colors whitespace-nowrap shrink-0"
                >
                  {lang === 'ar' ? 'إنشاء حساب' : 'Create Account'}
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenu(!mobileMenu)}
            aria-label="Toggle public menu"
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-[#173D6A]"
          >
            {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Public Menu */}
        {mobileMenu && (
          <div className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-2">
            <a
              href="#about"
              onClick={() => {
                setActiveSubPage('home');
                setMobileMenu(false);
              }}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {lang === 'ar' ? 'عن نيكسورا' : 'About'}
            </a>
            <a
              href="#how-it-works"
              onClick={() => {
                setActiveSubPage('home');
                setMobileMenu(false);
              }}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {lang === 'ar' ? 'كيف تعمل' : 'How It Works'}
            </a>
            <a
              href="#stages"
              onClick={() => {
                setActiveSubPage('home');
                setMobileMenu(false);
              }}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {lang === 'ar' ? 'المراحل التعليمية' : 'Educational Stages'}
            </a>
            <a
              href="#faq"
              onClick={() => {
                setActiveSubPage('home');
                setMobileMenu(false);
              }}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {lang === 'ar' ? 'الأسئلة الشائعة' : 'FAQ'}
            </a>
            <a
              href="#contact"
              onClick={() => {
                setActiveSubPage('home');
                setMobileMenu(false);
              }}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              {lang === 'ar' ? 'تواصل معنا' : 'Contact'}
            </a>
            <div className="pt-2 flex gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setMobileMenu(false);
                  navigate('/login');
                }}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-[#173D6A]"
              >
                {lang === 'ar' ? 'تسجيل الدخول' : 'Login'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenu(false);
                  navigate('/register');
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#3185D8] text-white text-sm font-semibold"
              >
                {lang === 'ar' ? 'إنشاء حساب' : 'Create Account'}
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {activeSubPage !== 'home' ? (
          renderLegalView(activeSubPage)
        ) : (
          <>
            {/* Hero Section */}
            <section className="bg-white border-b border-slate-200">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                  <div className="lg:col-span-6 flex flex-col justify-center">
                    <div className="flex items-center justify-between gap-4 mb-5">
                      <p className="text-sm font-semibold text-[#269B69] tracking-tight">
                        {lang === 'ar'
                          ? data?.settings?.taglineAr || 'تعلّم بلا حدود'
                          : data?.settings?.taglineEn || 'Learn Without Borders'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setLang(lang === 'en' ? 'ar' : 'en')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#173D6A] border border-slate-200 rounded-lg px-2.5 py-1.5"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{lang === 'en' ? 'العربية' : 'English'}</span>
                      </button>
                    </div>
                    <h1
                      className="text-3xl sm:text-4xl lg:text-5xl font-bold text-[#173D6A] tracking-tight leading-[1.15]"
                      style={{ textWrap: 'balance' }}
                    >
                      {lang === 'ar'
                        ? hero?.titleAr || 'تعلّم بلا حدود مع نخبة المعلمين المعتمدين'
                        : hero?.titleEn || 'Learn Without Borders with Verified Educators'}
                    </h1>
                    <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                      {lang === 'ar'
                        ? hero?.subtitleAr
                        : hero?.subtitleEn ||
                          'NEXORA connects students, verified educators, and parents inside one unified classroom, progress tracking, and bilingual learning workspace.'}
                    </p>
                    <div className="mt-8 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => navigate('/register')}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#173D6A] text-white text-sm font-semibold hover:bg-[#102c4d] transition-colors whitespace-nowrap"
                      >
                        <span>
                          {lang === 'ar'
                            ? hero?.ctaLabelAr || 'إنشاء حساب مجاني'
                            : hero?.ctaLabelEn || 'Create Free Account'}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('/login')}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-200 bg-white text-[#173D6A] text-sm font-semibold hover:bg-[#F5F7FA] transition-colors whitespace-nowrap"
                      >
                        {lang === 'ar' ? 'تسجيل الدخول للبوابة' : 'Sign In to Portal'}
                      </button>
                    </div>
                    <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                      <span>{lang === 'ar' ? 'معلمون معتمدون' : 'Verified Educators'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{lang === 'ar' ? 'فصول تفاعلية مباشرة' : 'Live Interactive Classrooms'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{lang === 'ar' ? 'متابعة ولي الأمر' : 'Parent Progress Tracking'}</span>
                    </div>
                  </div>
                  <div className="lg:col-span-6">
                    <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 bg-[#F5F7FA]">
                      <ImageWithFallback
                        src={hero?.imageUrl || '/src/assets/images/nexora_hero_learning_1796174542907.jpg'}
                        alt="NEXORA Online Learning Workspace"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Three Independent Portals Overview */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#3185D8] mb-2">
                      {lang === 'ar' ? 'تطبيق الطالب' : 'Student Application'}
                    </p>
                    <h2 className="text-xl font-bold text-[#173D6A]">
                      {lang === 'ar' ? 'اكتشف المعلمين وتعلّم مباشرة' : 'Discover Approved Teachers & Learn Live'}
                    </h2>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                      {lang === 'ar'
                        ? 'بعد تسجيل الدخول، تصفح المعلمين المعتمدين، واحجز دروسك الفردية أو الجماعية، وادفع بأمان عبر Paymob.'
                        : 'After sign-in, search verified educators, book individual or group sessions, submit homework, and join live whiteboards.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/register')}
                    className="mt-6 text-sm font-semibold text-[#3185D8] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{lang === 'ar' ? 'التسجيل كطالب' : 'Register as Student'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#269B69] mb-2">
                      {lang === 'ar' ? 'تطبيق المعلم' : 'Teacher Application'}
                    </p>
                    <h2 className="text-xl font-bold text-[#173D6A]">
                      {lang === 'ar' ? 'استوديو التدريس والتسويات المالية' : 'Teaching Studio & Audited Settlements'}
                    </h2>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                      {lang === 'ar'
                        ? 'أدر أوقات التفرغ والدروس والواجبات مع سجل مالي واضح يوضح الأرباح المعلقة والمتاحة والتسويات الأسبوعية.'
                        : 'Manage availability, host live lessons, grade assignments, and track weekly verified wallet settlements.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/register')}
                    className="mt-6 text-sm font-semibold text-[#269B69] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{lang === 'ar' ? 'التقديم كمعلم' : 'Apply as Teacher'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#173D6A] mb-2">
                      {lang === 'ar' ? 'تطبيق ولي الأمر' : 'Parent Application'}
                    </p>
                    <h2 className="text-xl font-bold text-[#173D6A]">
                      {lang === 'ar' ? 'متابعة أكاديمية موثوقة لأبنائك' : 'Verified Academic Oversight'}
                    </h2>
                    <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
                      {lang === 'ar'
                        ? 'اربط حسابات أبنائك برقم الطالب الفريد لمتابعة الحضور والواجبات وتقارير الأداء القابلة للطباعة.'
                        : 'Link children securely with their Student ID to monitor schedules, attendance, grades, and PDF reports.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/register')}
                    className="mt-6 text-sm font-semibold text-[#173D6A] hover:underline inline-flex items-center gap-1"
                  >
                    <span>{lang === 'ar' ? 'التسجيل كولي أمر' : 'Register as Parent'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </section>

            {/* Educational Stages */}
            {stagesSec && (
              <section id="stages" className="bg-white border-y border-slate-200 py-16">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                  <div className="max-w-2xl mb-10">
                    <h2 className="text-2xl sm:text-3xl font-bold text-[#173D6A]">
                      {lang === 'ar' ? stagesSec.titleAr : stagesSec.titleEn}
                    </h2>
                    <p className="mt-2 text-slate-600">
                      {lang === 'ar' ? stagesSec.subtitleAr : stagesSec.subtitleEn}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                    {(data?.stages ?? []).map((st) => (
                      <div key={st.id} className="rounded-2xl border border-slate-200 bg-[#F5F7FA] p-5">
                        <div className="w-10 h-10 rounded-xl bg-[#173D6A] text-white flex items-center justify-center mb-4">
                          <BookOpen className="w-5 h-5" />
                        </div>
                        <h3 className="text-lg font-bold text-[#173D6A]">
                          {lang === 'ar' ? st.nameAr : st.nameEn}
                        </h3>
                        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                          {lang === 'ar' ? st.descriptionAr : st.descriptionEn}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Subjects */}
            {subjectsSec && (
              <section id="subjects" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
                <div className="max-w-2xl mb-10">
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#173D6A]">
                    {lang === 'ar' ? subjectsSec.titleAr : subjectsSec.titleEn}
                  </h2>
                  <p className="mt-2 text-slate-600">
                    {lang === 'ar' ? subjectsSec.subtitleAr : subjectsSec.subtitleEn}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {(data?.subjects ?? []).map((sub) => (
                    <div key={sub.id} className="bg-white rounded-2xl border border-slate-200 p-5">
                      <p className="text-xs font-medium text-slate-500">{sub.category}</p>
                      <h3 className="text-lg font-bold text-[#173D6A] mt-1">
                        {lang === 'ar' ? sub.nameAr : sub.nameEn}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600">
                        {lang === 'ar' ? sub.descriptionAr : sub.descriptionEn}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Platform Features */}
            {featuresSec && (
              <section className="bg-white border-y border-slate-200 py-16">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                    <div className="lg:col-span-5">
                      <div className="h-full min-h-[260px] rounded-2xl overflow-hidden border border-slate-200">
                        <ImageWithFallback
                          src={featuresSec.imageUrl || '/src/assets/images/nexora_classroom_preview_1796174544239.jpg'}
                          alt="NEXORA Interactive Whiteboard"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                    <div className="lg:col-span-7 flex flex-col justify-center">
                      <h2 className="text-2xl sm:text-3xl font-bold text-[#173D6A]">
                        {lang === 'ar' ? featuresSec.titleAr : featuresSec.titleEn}
                      </h2>
                      <p className="mt-2 text-slate-600 mb-6">
                        {lang === 'ar' ? featuresSec.subtitleAr : featuresSec.subtitleEn}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {(featuresSec.items ?? []).map((item) => (
                          <div key={item.id} className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4">
                            <div className="mb-2">{featureIcon(item.icon)}</div>
                            <h3 className="font-bold text-[#173D6A] text-sm">
                              {lang === 'ar' ? item.titleAr : item.titleEn}
                            </h3>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                              {lang === 'ar' ? item.descAr : item.descEn}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* How It Works */}
            {howSec && (
              <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
                <div className="max-w-2xl mb-10">
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#173D6A]">
                    {lang === 'ar' ? howSec.titleAr : howSec.titleEn}
                  </h2>
                  <p className="mt-2 text-slate-600">
                    {lang === 'ar' ? howSec.subtitleAr : howSec.subtitleEn}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {(howSec.items ?? []).map((step) => (
                    <div key={step.id} className="bg-white rounded-2xl border border-slate-200 p-5">
                      <h3 className="font-bold text-[#173D6A] text-base">
                        {lang === 'ar' ? step.titleAr : step.titleEn}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                        {lang === 'ar' ? step.descAr : step.descEn}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* About & Testimonials */}
            {(aboutSec || testimonialsSec) && (
              <section id="about" className="bg-[#173D6A] text-white py-16">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                  {aboutSec && (
                    <div className="max-w-3xl mb-12">
                      <h2 className="text-2xl sm:text-3xl font-bold">
                        {lang === 'ar' ? aboutSec.titleAr : aboutSec.titleEn}
                      </h2>
                      <p className="mt-3 text-slate-200 leading-relaxed">
                        {lang === 'ar' ? aboutSec.subtitleAr : aboutSec.subtitleEn}
                      </p>
                    </div>
                  )}
                  {testimonialsSec && (
                    <div>
                      <h3 className="text-xl font-bold mb-6">
                        {lang === 'ar' ? testimonialsSec.titleAr : testimonialsSec.titleEn}
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                        {(testimonialsSec.items ?? []).map((t) => (
                          <div key={t.id} className="rounded-2xl bg-white/10 border border-white/15 p-6">
                            <p className="text-sm text-slate-100 leading-relaxed">
                              “{lang === 'ar' ? t.descAr : t.descEn}”
                            </p>
                            <div className="mt-4 pt-4 border-t border-white/15">
                              <p className="text-sm font-semibold text-white">
                                {lang === 'ar' ? t.titleAr : t.titleEn}
                              </p>
                              <p className="text-xs text-slate-300 mt-0.5">
                                {lang === 'ar' ? t.metaAr : t.metaEn}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* FAQ & Contact */}
            <section id="faq" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
                {/* FAQ */}
                {faqSec && (
                  <div className="lg:col-span-6">
                    <h2 className="text-2xl font-bold text-[#173D6A] mb-2">
                      {lang === 'ar' ? faqSec.titleAr : faqSec.titleEn}
                    </h2>
                    <p className="text-sm text-slate-600 mb-6">
                      {lang === 'ar' ? faqSec.subtitleAr : faqSec.subtitleEn}
                    </p>
                    <div className="space-y-3">
                      {(faqSec.items ?? []).map((item) => {
                        const isOpen = openFaq === item.id;
                        return (
                          <div key={item.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setOpenFaq(isOpen ? null : item.id)}
                              aria-expanded={isOpen}
                              className="w-full px-5 py-4 text-start flex items-center justify-between gap-4 font-semibold text-sm text-[#173D6A]"
                            >
                              <span>{lang === 'ar' ? item.titleAr : item.titleEn}</span>
                              <ChevronDown
                                className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                              />
                            </button>
                            {isOpen && (
                              <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                                {lang === 'ar' ? item.descAr : item.descEn}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Contact */}
                {contactSec && (
                  <div id="contact" className="lg:col-span-6">
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
                      <h2 className="text-2xl font-bold text-[#173D6A]">
                        {lang === 'ar' ? contactSec.titleAr : contactSec.titleEn}
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        {lang === 'ar' ? contactSec.subtitleAr : contactSec.subtitleEn}
                      </p>
                      <form onSubmit={handleContactSubmit} className="mt-6 space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                            </label>
                            <input
                              type="text"
                              required
                              value={contactForm.name}
                              onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#3185D8]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                              {lang === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
                            </label>
                            <input
                              type="email"
                              required
                              value={contactForm.email}
                              onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#3185D8]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'الموضوع' : 'Subject'}
                          </label>
                          <input
                            type="text"
                            value={contactForm.subject}
                            onChange={(e) => setContactForm({ ...contactForm, subject: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#3185D8]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'الرسالة' : 'Message'}
                          </label>
                          <textarea
                            rows={3}
                            required
                            value={contactForm.message}
                            onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#3185D8]"
                          />
                        </div>
                        {contactStatus && (
                          <div
                            className={`flex items-center gap-2 text-xs font-medium p-3 rounded-xl ${
                              contactStatus.type === 'ok'
                                ? 'bg-[#269B69]/10 text-[#269B69]'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{contactStatus.text}</span>
                          </div>
                        )}
                        <button
                          type="submit"
                          disabled={sendingContact}
                          className="w-full py-3 rounded-xl bg-[#3185D8] text-white text-sm font-semibold hover:bg-[#256db6] transition-colors disabled:opacity-60"
                        >
                          {sendingContact
                            ? lang === 'ar'
                              ? 'جارٍ الإرسال...'
                              : 'Sending...'
                            : lang === 'ar'
                              ? 'إرسال الرسالة'
                              : 'Send Inquiry'}
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Quiet Footer — Legal links, contact info, zero admin links */}
      <footer className="bg-white border-t border-slate-200 py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <NexoraLogo />
            <p className="text-xs text-slate-500 mt-2">
              {lang === 'ar'
                ? 'نيكسورا — تعلّم بلا حدود · البريد: support@nexora.edu'
                : 'NEXORA — Learn Without Borders · support@nexora.edu · +20 2 2555 0199'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-600">
            <button type="button" onClick={() => setActiveSubPage('terms')} className="hover:text-[#173D6A]">
              {lang === 'ar' ? 'الشروط والأحكام' : 'Terms & Conditions'}
            </button>
            <button type="button" onClick={() => setActiveSubPage('privacy')} className="hover:text-[#173D6A]">
              {lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy Policy'}
            </button>
            <button type="button" onClick={() => setActiveSubPage('cancellation')} className="hover:text-[#173D6A]">
              {lang === 'ar' ? 'سياسة الإلغاء' : 'Cancellation Policy'}
            </button>
            <button type="button" onClick={() => setActiveSubPage('refund')} className="hover:text-[#173D6A]">
              {lang === 'ar' ? 'سياسة الاسترداد' : 'Refund Policy'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
