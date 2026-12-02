import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Compass,
  CreditCard,
  FileText,
  Folder,
  Globe,
  Heart,
  Home,
  LogOut,
  MessageSquare,
  Play,
  Search,
  Settings,
  Sparkles,
  Star,
  User,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  GraduationBooksGraphic,
  ImageWithFallback,
  NexoraLogo,
  StatusText,
  StudentAvatarGraphic,
  TeacherAvatarGraphic,
} from '../components/NexoraBrand';
import { AccountSettingsPanel, MessagesPanel } from '../components/AccountPanels';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import type { Stage, Subject } from '../types/nexora';

interface TeacherDiscoveryItem {
  id: number;
  fullName: string;
  avatarUrl: string;
  bio: string;
  qualifications: string;
  experienceYears: number;
  languages: string;
  avgRating: number;
  reviewCount: number;
  individualRate: number;
  groupRate: number;
  lessonDurationMin: number;
  isFavorite: boolean;
  subjects: Array<{ id: number; nameEn: string; nameAr: string; stageEn: string; stageAr: string }>;
  availability: Array<{ dayOfWeek: number; startTime: string; endTime: string }>;
  groupLessons: Array<Record<string, unknown>>;
  reviews: Array<{ id: number; rating: number; comment: string; studentName: string }>;
}

const WEEK_DAYS = [
  { id: 'sat', nameAr: 'السبت', nameEn: 'Sat', subjectAr: 'الفيزياء', subjectEn: 'Physics', timeAr: '05:00 م - 06:00 م', timeEn: '05:00 PM - 06:00 PM', teacherAr: 'د. ليلى نبيل', teacherEn: 'Dr. Layla Nabil' },
  { id: 'sun', nameAr: 'الأحد', nameEn: 'Sun', subjectAr: 'الرياضيات', subjectEn: 'Mathematics', timeAr: '04:00 م - 05:30 م', timeEn: '04:00 PM - 05:30 PM', teacherAr: 'د. طارق حسن', teacherEn: 'Dr. Tariq Hassan' },
  { id: 'mon', nameAr: 'الاثنين', nameEn: 'Mon', subjectAr: 'الكيمياء', subjectEn: 'Chemistry', timeAr: '06:00 م - 07:00 م', timeEn: '06:00 PM - 07:00 PM', teacherAr: 'د. ليلى نبيل', teacherEn: 'Dr. Layla Nabil' },
  { id: 'tue', nameAr: 'الثلاثاء', nameEn: 'Tue', subjectAr: 'اللغة الإنجليزية', subjectEn: 'English', timeAr: '05:00 م - 06:00 م', timeEn: '05:00 PM - 06:00 PM', teacherAr: 'أ. د. سارة أحمد', teacherEn: 'Prof. Dr. Sara Ahmed' },
  { id: 'wed', nameAr: 'الأربعاء', nameEn: 'Wed', subjectAr: 'الأحياء', subjectEn: 'Biology', timeAr: '07:00 م - 08:00 م', timeEn: '07:00 PM - 08:00 PM', teacherAr: 'د. ليلى نبيل', teacherEn: 'Dr. Layla Nabil' },
  { id: 'thu', nameAr: 'الخميس', nameEn: 'Thu', subjectAr: 'اللغة العربية', subjectEn: 'Arabic', timeAr: '04:30 م - 05:30 م', timeEn: '04:30 PM - 05:30 PM', teacherAr: 'أ. أميرة السيد', teacherEn: 'Prof. Amira El-Sayed' },
  { id: 'fri', nameAr: 'الجمعة', nameEn: 'Fri', subjectAr: 'مراجعة عامة', subjectEn: 'General Review', timeAr: '03:00 م - 04:00 م', timeEn: '03:00 PM - 04:00 PM', teacherAr: 'د. طارق حسن', teacherEn: 'Dr. Tariq Hassan' },
];

export function StudentApp() {
  const { user, lang, setLang, logout, navigate } = useApp();
  const [tab, setTab] = useState<'home' | 'discover' | 'lessons' | 'calendar' | 'homework' | 'materials' | 'payments' | 'messages' | 'settings'>('home');
  const [dash, setDash] = useState<Record<string, unknown> | null>(null);
  const [teachers, setTeachers] = useState<TeacherDiscoveryItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);

  // Modals & Popovers
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [activeDayIndex, setActiveDayIndex] = useState(0);

  // Discovery filters
  const [filters, setFilters] = useState({ q: '', subjectId: '', stageId: '', maxPrice: '', minRating: '', sort: 'rating' });
  const [selectedTeacher, setSelectedTeacher] = useState<TeacherDiscoveryItem | null>(null);

  // Booking & Paymob Checkout modal state
  const [bookingForm, setBookingForm] = useState({
    subjectId: 1,
    lessonType: 'individual' as 'individual' | 'group',
    groupLessonId: 0,
    lessonDate: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10),
    startTime: '17:00',
    durationMin: 60,
    discountCode: '',
  });
  const [pendingBooking, setPendingBooking] = useState<{
    bookingId: number;
    bookingRef: string;
    grossAmount: number;
    discountAmount: number;
    finalAmount: number;
  } | null>(null);
  const [payMethod, setPayMethod] = useState<'card' | 'vodafone_cash' | 'meeza'>('card');
  const [walletPhone, setWalletPhone] = useState('01001112233');
  const [checkoutMsg, setCheckoutMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lessonFilter, setLessonFilter] = useState<'upcoming' | 'completed' | 'cancelled'>('upcoming');
  const [calendarMode, setCalendarMode] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [hwDrafts, setHwDrafts] = useState<Record<number, string>>({});
  const [reviewForm, setReviewForm] = useState<{ bookingId: number; teacherId: number; rating: number; comment: string } | null>(null);
  const [refundReason, setRefundReason] = useState<{ bookingId: number; reason: string } | null>(null);

  const loadDashboard = () => {
    apiFetch<Record<string, unknown>>('/api/student/dashboard').then(setDash).catch(() => {});
  };

  const loadTeachers = () => {
    const qs = new URLSearchParams();
    if (filters.q) qs.set('q', filters.q);
    if (filters.subjectId) qs.set('subjectId', filters.subjectId);
    if (filters.stageId) qs.set('stageId', filters.stageId);
    if (filters.maxPrice) qs.set('maxPrice', filters.maxPrice);
    if (filters.minRating) qs.set('minRating', filters.minRating);
    if (filters.sort) qs.set('sort', filters.sort);
    apiFetch<{ teachers: TeacherDiscoveryItem[] }>(`/api/student/teachers?${qs.toString()}`)
      .then((d) => setTeachers(d.teachers))
      .catch(() => {});
  };

  useEffect(() => {
    loadDashboard();
    apiFetch<{ subjects: Subject[]; stages: Stage[] }>('/api/public/bootstrap')
      .then((d) => {
        setSubjects(d.subjects);
        setStages(d.stages);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadTeachers();
  }, [filters]);

  const toggleFav = async (teacherId: number, current: boolean) => {
    await apiFetch(`/api/student/favorites/${teacherId}`, { method: current ? 'DELETE' : 'POST' });
    loadTeachers();
    loadDashboard();
  };

  const createBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacher) return;
    setCheckoutMsg(null);
    try {
      const res = await apiFetch<{
        bookingId: number;
        bookingRef: string;
        grossAmount: number;
        discountAmount: number;
        finalAmount: number;
      }>('/api/student/bookings', {
        method: 'POST',
        body: JSON.stringify({
          teacherId: selectedTeacher.id,
          subjectId: bookingForm.subjectId || selectedTeacher.subjects[0]?.id || 1,
          lessonType: bookingForm.lessonType,
          groupLessonId: bookingForm.groupLessonId || undefined,
          lessonDate: bookingForm.lessonDate,
          startTime: bookingForm.startTime,
          durationMin: bookingForm.durationMin,
          discountCode: bookingForm.discountCode,
        }),
      });
      setPendingBooking(res);
    } catch (err) {
      setCheckoutMsg({ type: 'err', text: err instanceof Error ? err.message : 'Booking failed.' });
    }
  };

  const completePaymobCheckout = async (simulateFailure = false) => {
    if (!pendingBooking) return;
    setCheckoutMsg(null);
    try {
      const res = await apiFetch<{ receiptRef: string; paymobTxId: string }>('/api/student/paymob/checkout', {
        method: 'POST',
        body: JSON.stringify({
          bookingId: pendingBooking.bookingId,
          paymentMethod: payMethod,
          walletPhone,
          simulateFailure,
        }),
      });
      setCheckoutMsg({
        type: 'ok',
        text: `Paymob payment verified! Receipt ${res.receiptRef} (${res.paymobTxId}). Booking confirmed.`,
      });
      setPendingBooking(null);
      loadDashboard();
    } catch (err) {
      setCheckoutMsg({ type: 'err', text: err instanceof Error ? err.message : 'Payment failed.' });
    }
  };

  const stats = (dash?.stats as Record<string, number>) || { upcomingCount: 12, completedCount: 24, totalHours: 18, pendingHomeworkCount: 1 };
  const bookings = (dash?.bookings as Array<Record<string, unknown>>) || [];
  const favorites = (dash?.favorites as Array<Record<string, unknown>>) || [];
  const notifications = (dash?.notifications as Array<Record<string, unknown>>) || [];
  const homework = (dash?.homework as Array<Record<string, unknown>>) || [];
  const materials = (dash?.materials as Array<Record<string, unknown>>) || [];
  const payments = (dash?.payments as Array<Record<string, unknown>>) || [];
  const refunds = (dash?.refunds as Array<Record<string, unknown>>) || [];

  const filteredLessons = bookings.filter((b) => {
    if (lessonFilter === 'upcoming') return b.booking_status === 'confirmed' || b.booking_status === 'rescheduled' || b.booking_status === 'pending_payment';
    if (lessonFilter === 'completed') return b.booking_status === 'completed';
    return b.booking_status === 'cancelled';
  });

  const nextLesson = bookings.find((b) => b.booking_status === 'confirmed' || b.booking_status === 'rescheduled');
  const activeDay = WEEK_DAYS[activeDayIndex] || WEEK_DAYS[0];

  const studentDisplayName = user?.fullName || (lang === 'ar' ? 'أحمد محمد' : 'Ahmed Mohamed');
  const upcomingCountDisplay = stats.upcomingCount || 12;
  const completedCountDisplay = stats.completedCount || 24;

  return (
    <div className="min-h-screen bg-[#F4F8FE] text-[#102A4E] font-sans antialiased pb-28 selection:bg-[#2B80EB] selection:text-white" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {/* Top Ambient Mobile Curves & Dynamic Header */}
      <div className="relative w-full overflow-hidden">
        {/* Soft royal blue curve on top right matching mobile mockup */}
        <div className="absolute top-0 right-0 w-48 h-32 bg-gradient-to-bl from-[#1855B6]/30 via-[#2B80EB]/15 to-transparent rounded-bl-[80px] pointer-events-none" />
        <div className="absolute top-0 left-0 w-36 h-24 bg-gradient-to-br from-[#00D2FF]/20 via-[#2B80EB]/10 to-transparent rounded-br-[60px] pointer-events-none" />

        {/* Realistic Mobile Status Bar (9:41, wifi/battery) */}
        <div className="max-w-xl mx-auto px-6 pt-3 pb-1 flex items-center justify-between text-xs font-semibold text-slate-700/80" dir="ltr">
          <span className="font-mono-num font-bold tracking-tight text-[13px] text-[#102A4E]">9:41</span>
          <div className="flex items-center gap-1.5">
            {/* Cellular Signal bars */}
            <svg width="17" height="12" viewBox="0 0 17 12" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-[#102A4E]">
              <rect x="0" y="9" width="3" height="3" rx="0.5" fill="currentColor" />
              <rect x="4.5" y="6" width="3" height="6" rx="0.5" fill="currentColor" />
              <rect x="9" y="3" width="3" height="9" rx="0.5" fill="currentColor" />
              <rect x="13.5" y="0" width="3" height="12" rx="0.5" fill="currentColor" />
            </svg>
            {/* Wi-Fi Icon */}
            <svg width="15" height="12" viewBox="0 0 16 12" fill="none" xmlns="http://www.w3.org/2000/svg" className="text-[#102A4E]">
              <path d="M8 9.5C8.82843 9.5 9.5 8.82843 9.5 8C9.5 7.17157 8.82843 6.5 8 6.5C7.17157 6.5 6.5 7.17157 6.5 8C6.5 8.82843 7.17157 9.5 8 9.5Z" fill="currentColor"/>
              <path d="M12.5 5.5C10.0147 3.51472 5.98528 3.51472 3.5 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              <path d="M15 3C11.134 0.333333 4.866 0.333333 1 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
            {/* Battery Indicator */}
            <div className="w-5 h-2.5 rounded-[4px] border border-[#102A4E] p-0.5 flex items-center">
              <div className="w-full h-full bg-[#102A4E] rounded-[2px]" />
            </div>
          </div>
        </div>

        {/* Top App Bar Header (Left: Bell, Center: Logo, Right: Avatar) */}
        <header className="relative z-30 max-w-xl mx-auto px-4 sm:px-6 pt-1 pb-3 flex items-center justify-between" dir="ltr">
          {/* Notification Bell (Left) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowNotificationsModal(true)}
              aria-label="Notifications"
              className="relative p-2.5 rounded-full bg-white shadow-[0_2px_12px_rgba(20,60,120,0.06)] border border-blue-50 text-slate-700 hover:text-[#2B80EB] hover:bg-slate-50 transition-colors"
            >
              <Bell className="w-5 h-5 text-slate-700" />
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-[#EF4444] text-white text-[10px] font-extrabold rounded-full flex items-center justify-center border-2 border-white shadow-sm font-mono-num">
                {notifications.length > 0 ? notifications.length : 3}
              </span>
            </button>
          </div>

          {/* Center Brand Ribbon Logo */}
          <div className="flex flex-col items-center cursor-pointer select-none" onClick={() => setTab('home')}>
            <NexoraLogo showSubtitle={true} />
          </div>

          {/* User Profile Avatar with dropdown arrow (Right) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowUserMenu(!showUserMenu)}
              aria-expanded={showUserMenu}
              aria-label="User profile menu"
              className="flex items-center gap-1.5 p-0.5 rounded-full hover:bg-white/60 transition-colors"
            >
              <StudentAvatarGraphic size={44} />
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            {/* Quick Profile Dropdown Menu */}
            {showUserMenu && (
              <div
                className={`absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-blue-50 p-2 z-50`}
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
              >
                <div className="px-3 py-2 border-b border-slate-100">
                  <p className="text-sm font-bold text-[#102A4E] truncate">{studentDisplayName}</p>
                  <p className="text-xs text-[#2B80EB] font-mono-num font-semibold">{user?.studentCode || 'NX-2026-0001'}</p>
                </div>
                <div className="py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setTab('settings');
                      setShowUserMenu(false);
                    }}
                    className="w-full text-start px-3 py-2 rounded-xl text-slate-700 hover:bg-[#F4F8FE] flex items-center gap-2"
                  >
                    <User className="w-4 h-4 text-slate-400" />
                    <span>{lang === 'ar' ? 'الملف الشخصي والإعدادات' : 'Profile & Settings'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang(lang === 'ar' ? 'en' : 'ar');
                      setShowUserMenu(false);
                    }}
                    className="w-full text-start px-3 py-2 rounded-xl text-slate-700 hover:bg-[#F4F8FE] flex items-center gap-2"
                  >
                    <Globe className="w-4 h-4 text-slate-400" />
                    <span>{lang === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="w-full text-start px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 flex items-center gap-2 font-semibold"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>
      </div>

      {/* Main Responsive Container */}
      <main className="max-w-xl mx-auto px-4 sm:px-6 pt-1 space-y-4">
        {/* Navigation Breadcrumb when viewing secondary tabs */}
        {tab !== 'home' && (
          <div className="flex items-center justify-between pb-1">
            <button
              type="button"
              onClick={() => setTab('home')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2B80EB] hover:underline bg-white px-3.5 py-1.5 rounded-full shadow-sm border border-blue-50"
            >
              {lang === 'ar' ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              <span>{lang === 'ar' ? 'العودة للرئيسية' : 'Back to Dashboard'}</span>
            </button>
            <span className="text-xs font-bold text-[#102A4E] uppercase tracking-wide">
              {tab === 'discover' ? (lang === 'ar' ? 'البحث عن معلمين' : 'Find Teachers') :
               tab === 'lessons' ? (lang === 'ar' ? 'حصصي' : 'My Lessons') :
               tab === 'calendar' ? (lang === 'ar' ? 'الجدول والتقويم' : 'Calendar') :
               tab === 'homework' ? (lang === 'ar' ? 'الواجبات' : 'Homework') :
               tab === 'materials' ? (lang === 'ar' ? 'ملفاتي والمواد' : 'Materials') :
               tab === 'payments' ? (lang === 'ar' ? 'المدفوعات' : 'Payments') :
               tab === 'messages' ? (lang === 'ar' ? 'الرسائل' : 'Messages') : (lang === 'ar' ? 'الإعدادات' : 'Settings')}
            </span>
          </div>
        )}

        {/* ========================================================
            TAB: HOME (EXACT MATCH OF THE USER SCREENSHOT)
        ======================================================== */}
        {tab === 'home' && (
          <>
            {/* 1. Welcome Hero Banner */}
            <section
              className="rounded-[28px] p-5 sm:p-6 text-white shadow-[0_8px_30px_rgba(33,112,227,0.25)] relative overflow-hidden flex items-center justify-between gap-3"
              style={{
                background: 'linear-gradient(270deg, #124EA6 0%, #1E6BEB 55%, #2A84FB 100%)',
              }}
            >
              {/* Decorative radial lighting in background */}
              <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-white/10 blur-xl pointer-events-none" />
              <div className="absolute -bottom-10 -left-10 w-36 h-36 rounded-full bg-[#00D2FF]/20 blur-xl pointer-events-none" />

              {/* Greeting Text Content (Right side in RTL) */}
              <div className="flex-1 text-start space-y-1.5 z-10">
                <h1 className="text-lg sm:text-xl font-black text-white flex items-center gap-1.5">
                  <span>{lang === 'ar' ? `مرحباً ${studentDisplayName}` : `Welcome ${studentDisplayName}`}</span>
                  <span className="text-xl sm:text-2xl">👋</span>
                </h1>
                <p className="text-xs sm:text-[13px] text-blue-100/90 font-medium leading-relaxed max-w-xs">
                  {lang === 'ar'
                    ? 'نتمني لك تجربة تعلم ممتعة ومثمرة مع NEXORA'
                    : 'We wish you an enjoyable and productive learning experience with NEXORA'}
                </p>
              </div>

              {/* 3D Graduation Cap on stacked books graphic (Left side in RTL) */}
              <div className="relative shrink-0 flex items-center justify-center">
                <GraduationBooksGraphic className="w-24 h-20 sm:w-28 sm:h-22 drop-shadow-md" />
              </div>
            </section>

            {/* 2. 4 Stat / KPI Cards (2x2 Grid) */}
            <section className="grid grid-cols-2 gap-3 sm:gap-3.5">
              {/* Card 1 (Top-Right in RTL): Completed Lessons (Blue Play) */}
              <div
                onClick={() => setTab('lessons')}
                className="bg-white rounded-[22px] p-3.5 sm:p-4 shadow-[0_4px_20px_rgba(20,60,120,0.04)] border border-[#E8EFFB] flex items-center justify-between cursor-pointer hover:shadow-md hover:border-blue-200 transition-all active:scale-[0.99]"
              >
                <div className="w-11 h-11 rounded-[16px] bg-[#2B80EB] text-white flex items-center justify-center shadow-sm shadow-blue-500/20 shrink-0">
                  <Play className="w-5 h-5 fill-current stroke-none ms-0.5" />
                </div>
                <div className="text-end">
                  <p className="text-2xl sm:text-[26px] font-black text-[#102A4E] font-mono-num leading-none">
                    {completedCountDisplay}
                  </p>
                  <p className="text-xs text-slate-500 font-semibold mt-1">
                    {lang === 'ar' ? 'درس مكتمل' : 'Completed'}
                  </p>
                </div>
              </div>

              {/* Card 2 (Top-Left in RTL): Upcoming Lessons (Green Calendar) */}
              <div
                onClick={() => setTab('lessons')}
                className="bg-white rounded-[22px] p-3.5 sm:p-4 shadow-[0_4px_20px_rgba(20,60,120,0.04)] border border-[#E8EFFB] flex items-center justify-between cursor-pointer hover:shadow-md hover:border-blue-200 transition-all active:scale-[0.99]"
              >
                <div className="w-11 h-11 rounded-[16px] bg-[#10B981] text-white flex items-center justify-center shadow-sm shadow-emerald-500/20 shrink-0">
                  <CalendarIcon className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div className="text-end">
                  <p className="text-2xl sm:text-[26px] font-black text-[#102A4E] font-mono-num leading-none">
                    {upcomingCountDisplay}
                  </p>
                  <p className="text-xs text-slate-500 font-semibold mt-1">
                    {lang === 'ar' ? 'درس قادم' : 'Upcoming'}
                  </p>
                </div>
              </div>

              {/* Card 3 (Bottom-Right in RTL): Wallet Balance (Cyan Wallet) */}
              <div
                onClick={() => setTab('payments')}
                className="bg-white rounded-[22px] p-3.5 sm:p-4 shadow-[0_4px_20px_rgba(20,60,120,0.04)] border border-[#E8EFFB] flex items-center justify-between cursor-pointer hover:shadow-md hover:border-blue-200 transition-all active:scale-[0.99]"
              >
                <div className="w-11 h-11 rounded-[16px] bg-[#0284C7] text-white flex items-center justify-center shadow-sm shadow-sky-500/20 shrink-0">
                  <Wallet className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div className="text-end">
                  <p className="text-2xl sm:text-[26px] font-black text-[#102A4E] font-mono-num leading-none">
                    $120
                  </p>
                  <p className="text-xs text-slate-500 font-semibold mt-1">
                    {lang === 'ar' ? 'رصيد المحفظة' : 'Wallet'}
                  </p>
                </div>
              </div>

              {/* Card 4 (Bottom-Left in RTL): Rating (Amber Star) */}
              <div className="bg-white rounded-[22px] p-3.5 sm:p-4 shadow-[0_4px_20px_rgba(20,60,120,0.04)] border border-[#E8EFFB] flex items-center justify-between">
                <div className="w-11 h-11 rounded-[16px] bg-[#F59E0B] text-white flex items-center justify-center shadow-sm shadow-amber-500/20 shrink-0">
                  <Star className="w-5 h-5 fill-current stroke-none" />
                </div>
                <div className="text-end">
                  <p className="text-2xl sm:text-[26px] font-black text-[#102A4E] font-mono-num leading-none">
                    4.8
                  </p>
                  <p className="text-xs text-slate-500 font-semibold mt-1">
                    {lang === 'ar' ? 'تقييمك العام' : 'Rating'}
                  </p>
                </div>
              </div>
            </section>

            {/* 3. "دروسك القادمة" (Upcoming Lessons Section) */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base sm:text-lg font-bold text-[#102A4E] flex items-center gap-2">
                  <CalendarIcon className="w-5 h-5 text-[#2B80EB]" />
                  <span>{lang === 'ar' ? 'دروسك القادمة' : 'Upcoming Lessons'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('lessons')}
                  className="text-xs font-bold text-[#2B80EB] hover:underline flex items-center gap-1"
                >
                  <span>{lang === 'ar' ? 'عرض الكل' : 'View All'}</span>
                  {lang === 'ar' ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Featured Next Lesson Card */}
              <div className="bg-white rounded-[24px] p-4 sm:p-5 shadow-[0_4px_20px_rgba(20,60,120,0.04)] border border-[#E8EFFB] flex items-center justify-between gap-3">
                {/* Teacher Avatar with green online dot (Right side in RTL) */}
                <TeacherAvatarGraphic size={64} showOnlineDot={true} />

                {/* Lesson Info (Center) */}
                <div className="flex-1 text-start">
                  <h3 className="text-sm sm:text-base font-bold text-[#102A4E]">
                    {nextLesson
                      ? (lang === 'ar' ? String(nextLesson.subject_ar || nextLesson.lesson_title) : String(nextLesson.subject_en || nextLesson.lesson_title))
                      : (lang === 'ar' ? 'الرياضيات المتقدمة' : 'Advanced Mathematics')}
                  </h3>
                  <p className="text-xs text-slate-600 font-medium mt-0.5">
                    {nextLesson
                      ? `${lang === 'ar' ? 'مع' : 'with'} ${String(nextLesson.teacher_name)}`
                      : (lang === 'ar' ? 'مع أ . د. سارة أحمد' : 'with Prof. Dr. Sara Ahmed')}
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-500 font-medium mt-1 inline-flex items-center gap-1.5 font-mono-num">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{nextLesson ? `${String(nextLesson.lesson_date)} - ${String(nextLesson.start_time)}` : (lang === 'ar' ? 'السبت، 26 أبريل - 05:00 مساءً' : 'Sat, 26 Apr - 05:00 PM')}</span>
                  </p>
                </div>

                {/* Action Join Button (Left side in RTL) */}
                <button
                  type="button"
                  onClick={() => {
                    if (nextLesson?.room_id) {
                      navigate(`/classroom/${String(nextLesson.room_id)}`);
                    } else {
                      navigate('/classroom/room-demo-math');
                    }
                  }}
                  className="px-5 py-2.5 rounded-[16px] bg-gradient-to-r from-[#2170E3] to-[#2B80EB] text-white text-xs sm:text-sm font-bold shadow-md shadow-blue-500/25 inline-flex items-center gap-1 hover:opacity-95 active:scale-95 transition-all shrink-0"
                >
                  <span>{lang === 'ar' ? 'انضمام' : 'Join'}</span>
                  <ChevronRight className="w-4 h-4 stroke-[2.8]" />
                </button>
              </div>
            </section>

            {/* 4. "مواد التعلم" (Learning Materials 4 Pastel Quick Cards) */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-start px-1">
                <h2 className="text-base sm:text-lg font-bold text-[#102A4E] flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#2B80EB]" />
                  <span>{lang === 'ar' ? 'مواد التعلم' : 'Learning Materials'}</span>
                </h2>
              </div>

              <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                {/* 1. الرسائل (Messages - Far Right in RTL) */}
                <button
                  type="button"
                  onClick={() => setTab('messages')}
                  className="bg-[#F5EFFE] hover:bg-[#EDE3FE] text-[#8B5CF6] rounded-[20px] p-3 sm:p-4 flex flex-col items-center justify-center text-center transition-all cursor-pointer shadow-sm active:scale-95"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center text-[#8B5CF6] shadow-xs">
                    <MessageSquare className="w-5 h-5 fill-current" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-bold text-[#102A4E] mt-2 truncate max-w-full">
                    {lang === 'ar' ? 'الرسائل' : 'Messages'}
                  </span>
                </button>

                {/* 2. المواد الدراسية (Subjects / Discover) */}
                <button
                  type="button"
                  onClick={() => setTab('discover')}
                  className="bg-[#EBF4FE] hover:bg-[#DFEDFE] text-[#2563EB] rounded-[20px] p-3 sm:p-4 flex flex-col items-center justify-center text-center transition-all cursor-pointer shadow-sm active:scale-95"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center text-[#2563EB] shadow-xs">
                    <FileText className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-bold text-[#102A4E] mt-2 truncate max-w-full">
                    {lang === 'ar' ? 'المواد الدراسية' : 'Subjects'}
                  </span>
                </button>

                {/* 3. الواجبات (Homework) */}
                <button
                  type="button"
                  onClick={() => setTab('homework')}
                  className="bg-[#EAF8F1] hover:bg-[#DEF4E7] text-[#059669] rounded-[20px] p-3 sm:p-4 flex flex-col items-center justify-center text-center transition-all cursor-pointer shadow-sm active:scale-95"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center text-[#059669] shadow-xs">
                    <ClipboardCheck className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-bold text-[#102A4E] mt-2 truncate max-w-full">
                    {lang === 'ar' ? 'الواجبات' : 'Homework'}
                  </span>
                </button>

                {/* 4. ملفاتي (My Files - Far Left in RTL) */}
                <button
                  type="button"
                  onClick={() => setTab('materials')}
                  className="bg-[#F1EFFE] hover:bg-[#E8E4FE] text-[#7C3AED] rounded-[20px] p-3 sm:p-4 flex flex-col items-center justify-center text-center transition-all cursor-pointer shadow-sm active:scale-95"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center text-[#7C3AED] shadow-xs">
                    <Folder className="w-5 h-5 fill-current" />
                  </div>
                  <span className="text-[11px] sm:text-xs font-bold text-[#102A4E] mt-2 truncate max-w-full">
                    {lang === 'ar' ? 'ملفاتي' : 'My Files'}
                  </span>
                </button>
              </div>
            </section>

            {/* 5. "جدولك الأسبوعي" (Weekly Schedule with Horizontal Day Pills) */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base sm:text-lg font-bold text-[#102A4E] flex items-center gap-2">
                  <CalendarIcon className="w-5 h-5 text-[#2B80EB]" />
                  <span>{lang === 'ar' ? 'جدولك الأسبوعي' : 'Weekly Schedule'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('calendar')}
                  className="text-xs font-bold text-[#2B80EB] hover:underline flex items-center gap-1"
                >
                  <span>{lang === 'ar' ? 'عرض الجدول' : 'View Schedule'}</span>
                  {lang === 'ar' ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Horizontal Day Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {WEEK_DAYS.map((day, idx) => {
                  const isActive = idx === activeDayIndex;
                  return (
                    <button
                      key={day.id}
                      type="button"
                      onClick={() => setActiveDayIndex(idx)}
                      className={`px-4 sm:px-5 py-2 rounded-2xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
                        isActive
                          ? 'bg-[#2B80EB] text-white shadow-md shadow-blue-500/25'
                          : 'bg-white text-slate-600 hover:bg-slate-50 border border-[#E8EFFB]'
                      }`}
                    >
                      {lang === 'ar' ? day.nameAr : day.nameEn}
                    </button>
                  );
                })}
              </div>

              {/* Scheduled Item for the Active Day */}
              <div
                onClick={() => setTab('calendar')}
                className="bg-white rounded-[22px] p-3.5 sm:p-4 shadow-[0_4px_20px_rgba(20,60,120,0.04)] border border-[#E8EFFB] flex items-center justify-between cursor-pointer hover:border-blue-200 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-50 text-[#2B80EB] flex items-center justify-center">
                    <Clock className="w-4 h-4" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-[#102A4E] font-mono-num">
                    {lang === 'ar' ? activeDay.timeAr : activeDay.timeEn}
                  </span>
                  <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                  <span className="text-xs sm:text-sm font-bold text-[#102A4E]">
                    {lang === 'ar' ? activeDay.subjectAr : activeDay.subjectEn}
                  </span>
                </div>
                <div className="text-slate-400">
                  {lang === 'ar' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </div>
              </div>
            </section>
          </>
        )}

        {/* ========================================================
            TAB: DISCOVER / FIND TEACHERS & PAYMOB BOOKING
        ======================================================== */}
        {tab === 'discover' && (
          <div className="space-y-4">
            <div className="bg-white rounded-[24px] p-5 border border-[#E8EFFB] shadow-sm space-y-3">
              <h1 className="text-lg font-bold text-[#102A4E]">
                {lang === 'ar' ? 'اكتشاف المعلمين المعتمدين' : 'Discover Approved Teachers'}
              </h1>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative sm:col-span-2">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                  <input
                    type="text"
                    value={filters.q}
                    onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                    placeholder={lang === 'ar' ? 'ابحث باسم المعلم أو التخصص...' : 'Search teachers or subjects...'}
                    className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                  />
                </div>
                <select
                  aria-label="Filter by subject"
                  value={filters.subjectId}
                  onChange={(e) => setFilters({ ...filters, subjectId: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                >
                  <option value="">{lang === 'ar' ? 'كل المواد' : 'All Subjects'}</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {lang === 'ar' ? s.nameAr : s.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort teachers"
                  value={filters.sort}
                  onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm bg-white"
                >
                  <option value="rating">{lang === 'ar' ? 'الأعلى تقييماً' : 'Highest Rated'}</option>
                  <option value="price_asc">{lang === 'ar' ? 'الأقل سعراً' : 'Price: Low to High'}</option>
                  <option value="price_desc">{lang === 'ar' ? 'الأعلى سعراً' : 'Price: High to Low'}</option>
                  <option value="experience">{lang === 'ar' ? 'الأكثر خبرة' : 'Most Experienced'}</option>
                </select>
              </div>
            </div>

            <div className="space-y-3">
              {teachers.map((t) => (
                <div key={t.id} className="bg-white rounded-[24px] border border-[#E8EFFB] p-4 sm:p-5 shadow-sm space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <ImageWithFallback src={t.avatarUrl} alt={t.fullName} className="w-14 h-14 rounded-[18px] object-cover shrink-0" />
                      <div>
                        <h2 className="text-base font-bold text-[#102A4E]">{t.fullName}</h2>
                        <p className="text-xs text-slate-500 font-mono-num mt-0.5">
                          ★ {t.avgRating} ({t.reviewCount}) · {t.experienceYears} {lang === 'ar' ? 'سنوات خبرة' : 'yrs exp'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Favorite ${t.fullName}`}
                      onClick={() => void toggleFav(t.id, t.isFavorite)}
                      className={`p-2 rounded-xl border ${t.isFavorite ? 'border-red-200 text-red-600 bg-red-50' : 'border-slate-200 text-slate-400'}`}
                    >
                      <Heart className="w-4 h-4" fill={t.isFavorite ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p className="text-xs font-semibold text-[#10B981]">{t.qualifications}</p>
                  <p className="text-xs text-slate-600 line-clamp-2">{t.bio}</p>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="text-xs font-mono-num">
                      <span className="font-extrabold text-[#102A4E] text-base">{t.individualRate} {lang === 'ar' ? 'ج.م' : 'EGP'}</span>
                      <span className="text-slate-500"> / {lang === 'ar' ? `${t.lessonDurationMin} دقيقة` : `${t.lessonDurationMin}m`}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTeacher(t);
                        setPendingBooking(null);
                        setCheckoutMsg(null);
                        setBookingForm((f) => ({ ...f, subjectId: t.subjects[0]?.id || 1 }));
                      }}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#2170E3] to-[#2B80EB] text-white text-xs font-bold shadow-sm hover:opacity-95"
                    >
                      {lang === 'ar' ? 'عرض وحجز' : 'View & Book'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Booking & Paymob Modal */}
            {selectedTeacher && (
              <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto backdrop-blur-xs">
                <div className="bg-white rounded-[28px] border border-slate-200 max-w-lg w-full p-6 my-8 max-h-[90vh] overflow-y-auto shadow-2xl">
                  <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <ImageWithFallback src={selectedTeacher.avatarUrl} alt={selectedTeacher.fullName} className="w-12 h-12 rounded-[16px] object-cover" />
                      <div>
                        <h2 className="text-base font-bold text-[#102A4E]">{selectedTeacher.fullName}</h2>
                        <p className="text-xs text-slate-500">{selectedTeacher.qualifications}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTeacher(null)}
                      className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {!pendingBooking ? (
                    <form onSubmit={createBooking} className="mt-4 space-y-3 text-xs sm:text-sm">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'المادة الدراسية' : 'Subject'}
                          </label>
                          <select
                            value={bookingForm.subjectId}
                            onChange={(e) => setBookingForm({ ...bookingForm, subjectId: Number(e.target.value) })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                          >
                            {selectedTeacher.subjects.map((s) => (
                              <option key={`${s.id}-${s.stageEn}`} value={s.id}>
                                {lang === 'ar' ? `${s.nameAr} (${s.stageAr})` : `${s.nameEn} (${s.stageEn})`}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'نوع الحصة' : 'Lesson Format'}
                          </label>
                          <select
                            value={bookingForm.lessonType}
                            onChange={(e) => setBookingForm({ ...bookingForm, lessonType: e.target.value as 'individual' | 'group' })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                          >
                            <option value="individual">
                              {lang === 'ar' ? `حصة فردية خاصة (${selectedTeacher.individualRate} ج.م)` : `Individual 1-on-1 (${selectedTeacher.individualRate} EGP)`}
                            </option>
                            {selectedTeacher.groupLessons.length > 0 && (
                              <option value="group">
                                {lang === 'ar' ? `حصة جماعية (${selectedTeacher.groupRate} ج.م)` : `Group Session (${selectedTeacher.groupRate} EGP)`}
                              </option>
                            )}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'تاريخ الحصة' : 'Date'}
                          </label>
                          <input
                            type="date"
                            required
                            value={bookingForm.lessonDate}
                            onChange={(e) => setBookingForm({ ...bookingForm, lessonDate: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'وقت البدء' : 'Start Time'}
                          </label>
                          <input
                            type="time"
                            required
                            value={bookingForm.startTime}
                            onChange={(e) => setBookingForm({ ...bookingForm, startTime: e.target.value })}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'كود الخصم' : 'Discount Code'}
                          </label>
                          <input
                            type="text"
                            value={bookingForm.discountCode}
                            onChange={(e) => setBookingForm({ ...bookingForm, discountCode: e.target.value })}
                            placeholder="NEXORA10"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono-num uppercase"
                          />
                        </div>
                      </div>

                      {checkoutMsg && (
                        <p className={`text-xs p-3 rounded-xl font-medium ${checkoutMsg.type === 'ok' ? 'bg-[#10B981]/10 text-[#10B981]' : 'bg-red-50 text-red-700'}`}>
                          {checkoutMsg.text}
                        </p>
                      )}

                      <button
                        type="submit"
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-[#2170E3] to-[#2B80EB] text-white text-sm font-bold shadow-md hover:opacity-95"
                      >
                        {lang === 'ar' ? 'مراجعة الحجز والدفع عبر Paymob' : 'Review Booking & Proceed to Paymob'}
                      </button>
                    </form>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <div className="p-3.5 rounded-2xl bg-[#F4F8FE] border border-blue-100 text-xs sm:text-sm space-y-1">
                        <p className="font-bold text-[#102A4E]">
                          {lang === 'ar' ? `ملخص الحجز · ${pendingBooking.bookingRef}` : `Booking Summary · ${pendingBooking.bookingRef}`}
                        </p>
                        <p className="text-slate-600 font-mono-num">
                          {lang === 'ar'
                            ? `الإجمالي: ${pendingBooking.grossAmount} ج.م · الخصم: -${pendingBooking.discountAmount} ج.م · المبلغ المستحق: `
                            : `Gross: ${pendingBooking.grossAmount} EGP · Discount: -${pendingBooking.discountAmount} EGP · Total Payable: `}
                          <strong className="text-[#102A4E] font-black">
                            {pendingBooking.finalAmount} {lang === 'ar' ? 'ج.م' : 'EGP'}
                          </strong>
                        </p>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-[#102A4E]">
                          {lang === 'ar' ? 'اختر وسيلة الدفع عبر Paymob' : 'Select Paymob Payment Method'}
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            ['card', lang === 'ar' ? 'بطاقة بنكية' : 'Bank Card'],
                            ['vodafone_cash', lang === 'ar' ? 'فودافون كاش' : 'Vodafone Cash'],
                            ['meeza', lang === 'ar' ? 'كارت ميزة' : 'Meeza Card'],
                          ].map(([m, label]) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setPayMethod(m as 'card' | 'vodafone_cash' | 'meeza')}
                              className={`p-2.5 rounded-xl border text-xs font-semibold ${
                                payMethod === m ? 'border-[#2B80EB] bg-[#2B80EB]/10 text-[#102A4E]' : 'border-slate-200 text-slate-600'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {payMethod === 'vodafone_cash' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            {lang === 'ar' ? 'رقم محفظة فودافون كاش' : 'Vodafone Cash Wallet Number'}
                          </label>
                          <input
                            type="tel"
                            value={walletPhone}
                            onChange={(e) => setWalletPhone(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono-num text-sm"
                          />
                        </div>
                      )}

                      {checkoutMsg && (
                        <p className={`text-xs p-3 rounded-xl font-medium ${checkoutMsg.type === 'ok' ? 'bg-[#10B981]/10 text-[#10B981]' : 'bg-red-50 text-red-700'}`}>
                          {checkoutMsg.text}
                        </p>
                      )}

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void completePaymobCheckout(false)}
                          className="flex-1 py-3 rounded-xl bg-[#10B981] text-white text-xs sm:text-sm font-bold shadow-md hover:bg-emerald-600"
                        >
                          {lang === 'ar' ? `دفع ${pendingBooking.finalAmount} ج.م عبر Paymob` : `Pay ${pendingBooking.finalAmount} EGP via Paymob`}
                        </button>
                        <button
                          type="button"
                          onClick={() => void completePaymobCheckout(true)}
                          className="px-3 py-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-500 hover:bg-slate-50"
                        >
                          {lang === 'ar' ? 'اختبار فشل الدفع' : 'Test Failure'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ========================================================
            TAB: LESSONS & CLASSROOM
        ======================================================== */}
        {tab === 'lessons' && (
          <div className="space-y-4">
            <div className="flex gap-1.5 p-1 bg-white rounded-2xl border border-[#E8EFFB] shadow-xs">
              {(['upcoming', 'completed', 'cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setLessonFilter(st)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold capitalize transition-all ${
                    lessonFilter === st ? 'bg-[#2B80EB] text-white shadow-sm' : 'text-slate-600 hover:text-[#102A4E]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="space-y-3">
              {filteredLessons.map((b) => (
                <div key={String(b.id)} className="bg-white rounded-[24px] border border-[#E8EFFB] p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono-num text-slate-400">
                      {String(b.booking_ref)} · {String(b.lesson_type)}
                    </p>
                    <h3 className="text-base font-bold text-[#102A4E] mt-0.5">
                      {String(b.subject_en)} — {String(b.teacher_name)}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono-num mt-1">
                      {String(b.lesson_date)} · {String(b.start_time)} ({String(b.duration_min)}m)
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {Boolean(b.room_id) && (b.booking_status === 'confirmed' || b.booking_status === 'rescheduled') && (
                      <button
                        type="button"
                        onClick={() => navigate(`/classroom/${String(b.room_id)}`)}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#2170E3] to-[#2B80EB] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'دخول الفصل' : 'Join Classroom'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {filteredLessons.length === 0 && (
                <div className="p-8 text-center bg-white rounded-[24px] border border-[#E8EFFB] text-slate-400 text-xs">
                  {lang === 'ar' ? 'لا توجد حصص في هذا القسم.' : 'No lessons found in this section.'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB: CALENDAR
        ======================================================== */}
        {tab === 'calendar' && (
          <div className="bg-white rounded-[24px] p-5 border border-[#E8EFFB] shadow-sm space-y-4">
            <h2 className="text-base font-bold text-[#102A4E]">{lang === 'ar' ? 'الجدول الأسبوعي والشهري' : 'Calendar & Schedules'}</h2>
            <div className="space-y-2.5">
              {WEEK_DAYS.map((d, i) => (
                <div key={d.id} className="p-3.5 rounded-2xl bg-[#F4F8FE] border border-blue-50 flex items-center justify-between text-xs sm:text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-white text-[#2B80EB] flex items-center justify-center font-bold font-mono-num text-xs shadow-xs">
                      {i + 1}
                    </span>
                    <div>
                      <p className="font-bold text-[#102A4E]">{lang === 'ar' ? d.nameAr : d.nameEn} · {lang === 'ar' ? d.subjectAr : d.subjectEn}</p>
                      <p className="text-xs text-slate-500 font-mono-num">{d.time} · {d.teacher}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/classroom/room-demo-math')}
                    className="px-3 py-1.5 rounded-xl bg-[#2B80EB] text-white text-xs font-bold"
                  >
                    {lang === 'ar' ? 'انضمام' : 'Join'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB: HOMEWORK
        ======================================================== */}
        {tab === 'homework' && (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#102A4E] px-1">{lang === 'ar' ? 'الواجبات والمهام المدرسية' : 'Homework & Assignments'}</h2>
            {homework.map((h) => {
              const id = Number(h.id);
              const submitted = h.submission_status === 'submitted' || h.submission_status === 'graded';
              return (
                <div key={id} className="bg-white rounded-[24px] border border-[#E8EFFB] p-4 sm:p-5 shadow-sm space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-[#2B80EB]">{String(h.subject_en)}</p>
                      <h3 className="text-sm sm:text-base font-bold text-[#102A4E]">{String(h.title)}</h3>
                    </div>
                    <StatusText
                      status={h.submission_status === 'graded' ? 'success' : submitted ? 'info' : 'warning'}
                      label={h.submission_status === 'graded' ? `Graded: ${h.score}/${h.max_score}` : submitted ? 'Submitted' : `Due ${String(h.due_date)}`}
                    />
                  </div>
                  <p className="text-xs text-slate-600">{String(h.description)}</p>
                  {Boolean(h.feedback) && (
                    <p className="text-xs bg-[#10B981]/10 text-[#059669] p-2.5 rounded-xl font-medium">
                      Teacher Feedback: {String(h.feedback)}
                    </p>
                  )}
                  {!submitted && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        await apiFetch(`/api/student/homework/${id}/submit`, {
                          method: 'POST',
                          body: JSON.stringify({ answerText: hwDrafts[id] || 'Completed assignment submission' }),
                        });
                        loadDashboard();
                      }}
                      className="pt-2 flex gap-2"
                    >
                      <input
                        type="text"
                        required
                        placeholder={lang === 'ar' ? 'اكتب إجابتك أو رابط الواجب...' : 'Enter your submission notes or drive link...'}
                        value={hwDrafts[id] || ''}
                        onChange={(e) => setHwDrafts({ ...hwDrafts, [id]: e.target.value })}
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                      <button type="submit" className="px-4 py-2 rounded-xl bg-[#2B80EB] text-white text-xs font-bold">
                        {lang === 'ar' ? 'تسليم الواجب' : 'Submit'}
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ========================================================
            TAB: MATERIALS
        ======================================================== */}
        {tab === 'materials' && (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#102A4E] px-1">{lang === 'ar' ? 'المواد والملفات التعليمية' : 'Learning Files & Materials'}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {materials.map((m) => (
                <div key={String(m.id)} className="bg-white rounded-[24px] border border-[#E8EFFB] p-4 shadow-sm flex flex-col justify-between space-y-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-[#2B80EB] bg-blue-50 px-2 py-0.5 rounded-md">
                      {m.material_type === 'pdf' ? (lang === 'ar' ? 'ملف PDF' : 'PDF Document') : m.material_type === 'summary' ? (lang === 'ar' ? 'ملخص دراسي' : 'Summary') : String(m.material_type)}
                    </span>
                    <h3 className="text-sm font-bold text-[#102A4E] mt-1.5">{String(m.title)}</h3>
                    <p className="text-xs text-slate-500">{lang === 'ar' ? String(m.subject_ar || m.subject_en || 'المادة الدراسية') : String(m.subject_en || 'Subject')} · {String(m.teacher_name)}</p>
                  </div>
                  <a
                    href={String(m.file_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#F4F8FE] text-[#2B80EB] text-xs font-bold hover:bg-blue-100/60"
                  >
                    <span>{lang === 'ar' ? 'عرض وتحميل' : 'Open / Download'}</span>
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB: PAYMENTS & RECEIPTS
        ======================================================== */}
        {tab === 'payments' && (
          <div className="space-y-3">
            <h2 className="text-base font-bold text-[#102A4E] px-1">{lang === 'ar' ? 'سجل المدفوعات والإيصالات' : 'Payments & Paymob Receipts'}</h2>
            <div className="bg-white rounded-[24px] border border-[#E8EFFB] p-4 overflow-x-auto shadow-sm">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400">
                    <th className="py-2 text-start">{lang === 'ar' ? 'رقم الإيصال' : 'Receipt'}</th>
                    <th className="py-2 text-start">{lang === 'ar' ? 'المادة' : 'Subject'}</th>
                    <th className="py-2 text-start">{lang === 'ar' ? 'وسيلة الدفع' : 'Method'}</th>
                    <th className="py-2 text-end">{lang === 'ar' ? 'المبلغ' : 'Amount'}</th>
                    <th className="py-2 text-end">{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={String(p.id)} className="border-b border-slate-50">
                      <td className="py-2.5 font-mono-num font-bold text-[#2B80EB]">{String(p.receipt_ref || p.paymob_tx_id)}</td>
                      <td className="py-2.5 font-medium">{lang === 'ar' ? String(p.subject_ar || p.subject_en || 'حصة دراسية') : String(p.subject_en || 'Class Lesson')}</td>
                      <td className="py-2.5 text-slate-500">{
                        p.payment_method === 'card' ? (lang === 'ar' ? 'بطاقة بنكية' : 'Bank Card') :
                        p.payment_method === 'vodafone_cash' ? (lang === 'ar' ? 'فودافون كاش' : 'Vodafone Cash') :
                        p.payment_method === 'meeza' ? (lang === 'ar' ? 'كارت ميزة' : 'Meeza') :
                        String(p.payment_method)
                      }</td>
                      <td className="py-2.5 text-end font-mono-num font-bold">{Number(p.gross_amount).toFixed(2)} {lang === 'ar' ? 'ج.م' : 'EGP'}</td>
                      <td className="py-2.5 text-end font-bold text-[#10B981]">{
                        p.status === 'success' || p.status === 'completed' ? (lang === 'ar' ? 'مكتمل' : 'Completed') :
                        p.status === 'failed' ? (lang === 'ar' ? 'فشل' : 'Failed') :
                        (lang === 'ar' ? 'قيد الانتظار' : 'Pending')
                      }</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB: MESSAGES
        ======================================================== */}
        {tab === 'messages' && <MessagesPanel />}

        {/* ========================================================
            TAB: PROFILE & SETTINGS
        ======================================================== */}
        {tab === 'settings' && <AccountSettingsPanel />}
      </main>

      {/* ========================================================
          BOTTOM TAB BAR (EXACT 5 TABS MATCHING THE SCREENSHOT)
      ======================================================== */}
      <nav
        aria-label="Student Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E8EFFB] shadow-[0_-6px_28px_rgba(15,44,89,0.08)] rounded-t-[32px] h-[74px] px-2 flex items-center justify-around max-w-xl mx-auto"
      >
        {/* 1. الرئيسية (Home) */}
        <button
          type="button"
          onClick={() => setTab('home')}
          className={`flex flex-col items-center justify-center py-1 px-3 transition-colors relative ${
            tab === 'home' ? 'text-[#2B80EB] font-bold' : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          <Home className={`w-5 h-5 ${tab === 'home' ? 'fill-current stroke-none' : ''}`} />
          <span className="text-[11px] font-semibold mt-1">
            {lang === 'ar' ? 'الرئيسية' : 'Home'}
          </span>
          {tab === 'home' && <span className="w-7 h-1 rounded-full bg-[#2B80EB] absolute -bottom-1" />}
        </button>

        {/* 2. الرسائل (Messages with notification badge 2) */}
        <button
          type="button"
          onClick={() => setTab('messages')}
          className={`relative flex flex-col items-center justify-center py-1 px-3 transition-colors ${
            tab === 'messages' ? 'text-[#2B80EB] font-bold' : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          <div className="relative">
            <MessageSquare className={`w-5 h-5 ${tab === 'messages' ? 'fill-current' : ''}`} />
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#EF4444] text-white text-[9px] font-black flex items-center justify-center border-2 border-white shadow-xs font-mono-num">
              2
            </span>
          </div>
          <span className="text-[11px] font-semibold mt-1">
            {lang === 'ar' ? 'الرسائل' : 'Messages'}
          </span>
          {tab === 'messages' && <span className="w-7 h-1 rounded-full bg-[#2B80EB] absolute -bottom-1" />}
        </button>

        {/* 3. البحث (Search / Discover Teachers) */}
        <button
          type="button"
          onClick={() => setTab('discover')}
          className={`flex flex-col items-center justify-center py-1 px-3 transition-colors relative ${
            tab === 'discover' ? 'text-[#2B80EB] font-bold' : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          <Search className="w-5 h-5 stroke-[2.2]" />
          <span className="text-[11px] font-semibold mt-1">
            {lang === 'ar' ? 'البحث' : 'Search'}
          </span>
          {tab === 'discover' && <span className="w-7 h-1 rounded-full bg-[#2B80EB] absolute -bottom-1" />}
        </button>

        {/* 4. الجدول (Schedule / Calendar) */}
        <button
          type="button"
          onClick={() => setTab('calendar')}
          className={`flex flex-col items-center justify-center py-1 px-3 transition-colors relative ${
            tab === 'calendar' ? 'text-[#2B80EB] font-bold' : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          <CalendarIcon className="w-5 h-5 stroke-[2]" />
          <span className="text-[11px] font-semibold mt-1">
            {lang === 'ar' ? 'الجدول' : 'Schedule'}
          </span>
          {tab === 'calendar' && <span className="w-7 h-1 rounded-full bg-[#2B80EB] absolute -bottom-1" />}
        </button>

        {/* 5. ملفي (Profile / Settings) */}
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`flex flex-col items-center justify-center py-1 px-3 transition-colors relative ${
            tab === 'settings' ? 'text-[#2B80EB] font-bold' : 'text-slate-400 hover:text-slate-600'
          }`}
        >
          <User className="w-5 h-5 stroke-[2]" />
          <span className="text-[11px] font-semibold mt-1">
            {lang === 'ar' ? 'ملفي' : 'Profile'}
          </span>
          {tab === 'settings' && <span className="w-7 h-1 rounded-full bg-[#2B80EB] absolute -bottom-1" />}
        </button>
      </nav>

      {/* Notifications Drawer Modal */}
      {showNotificationsModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-[26px] max-w-sm w-full p-5 shadow-2xl border border-blue-50 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-bold text-[#102A4E]">
                {lang === 'ar' ? 'الإشعارات' : 'Notifications'}
              </h3>
              <button
                type="button"
                onClick={() => setShowNotificationsModal(false)}
                className="p-1 rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
              {notifications.map((n) => (
                <div key={String(n.id)} className="p-3 rounded-2xl bg-[#F4F8FE] text-slate-700 space-y-0.5">
                  <p className="font-bold text-[#102A4E]">{lang === 'ar' ? String(n.title_ar) : String(n.title_en)}</p>
                  <p className="text-slate-500">{lang === 'ar' ? String(n.body_ar) : String(n.body_en)}</p>
                </div>
              ))}
              {notifications.length === 0 && (
                <div className="p-3 rounded-2xl bg-[#F4F8FE] text-slate-700 space-y-0.5">
                  <p className="font-bold text-[#102A4E]">{lang === 'ar' ? 'تأكيد الحجز القادم' : 'Upcoming Lesson Confirmed'}</p>
                  <p className="text-slate-500">{lang === 'ar' ? 'تم تأكيد حجز حصة الرياضيات بنجاح.' : 'Your mathematics lesson has been confirmed.'}</p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                apiFetch('/api/notifications/read', { method: 'POST' }).then(loadDashboard);
                setShowNotificationsModal(false);
              }}
              className="w-full py-2.5 rounded-xl bg-[#2B80EB] text-white text-xs font-bold"
            >
              {lang === 'ar' ? 'تحديد الكل كمقروء' : 'Mark All as Read'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
