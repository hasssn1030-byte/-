import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Compass,
  CreditCard,
  FileText,
  Heart,
  Home,
  MessageSquare,
  Search,
  Settings,
  Star,
  Video,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../components/PortalShell';
import { ImageWithFallback, StatusText } from '../components/NexoraBrand';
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

export function StudentApp() {
  const { user, lang, navigate } = useApp();
  const [tab, setTab] = useState('home');
  const [dash, setDash] = useState<Record<string, unknown> | null>(null);
  const [teachers, setTeachers] = useState<TeacherDiscoveryItem[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [stages, setStages] = useState<Stage[]>([]);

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

  const navItems: NavItem[] = [
    { id: 'home', labelEn: 'Home', labelAr: 'الرئيسية', icon: <Home className="w-4 h-4" /> },
    { id: 'discover', labelEn: 'Find Teachers', labelAr: 'اكتشف المعلمين', icon: <Compass className="w-4 h-4" /> },
    { id: 'lessons', labelEn: 'My Lessons', labelAr: 'حصصي', icon: <Video className="w-4 h-4" /> },
    { id: 'calendar', labelEn: 'Calendar', labelAr: 'التقويم', icon: <Calendar className="w-4 h-4" /> },
    { id: 'homework', labelEn: 'Homework', labelAr: 'الواجبات', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'materials', labelEn: 'Materials', labelAr: 'المواد التعليمية', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'payments', labelEn: 'Payments', labelAr: 'المدفوعات', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'messages', labelEn: 'Messages', labelAr: 'الرسائل', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'settings', labelEn: 'Settings', labelAr: 'الإعدادات', icon: <Settings className="w-4 h-4" /> },
  ];

  const stats = (dash?.stats as Record<string, number>) || { upcomingCount: 0, completedCount: 0, totalHours: 0, pendingHomeworkCount: 0 };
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

  return (
    <PortalShell
      portalTitleEn="Student Application"
      portalTitleAr="تطبيق الطالب"
      navItems={navItems}
      mobilePrimaryIds={['home', 'discover', 'lessons', 'homework']}
      activeTab={tab}
      onSelectTab={setTab}
    >
      {/* HOME DASHBOARD */}
      {tab === 'home' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#269B69]">
                {lang === 'ar' ? 'مرحباً بعودتك' : 'Welcome back'} · {user?.studentCode}
              </p>
              <h1 className="text-2xl font-bold text-[#173D6A] mt-1">{user?.fullName}</h1>
              <p className="text-sm text-slate-600 mt-1">
                {lang === 'ar'
                  ? 'تابع حصصك المباشرة القادمة وواجباتك وتواصلك مع المعلمين.'
                  : 'Track your upcoming live classes, assignments, and verified educators.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('discover')}
              className="px-5 py-2.5 rounded-xl bg-[#3185D8] text-white text-sm font-semibold hover:bg-[#256db6] whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'اكتشف معلمين جدد' : 'Discover Teachers'}
            </button>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">{lang === 'ar' ? 'الحصص القادمة' : 'Upcoming Lessons'}</p>
              <p className="text-2xl font-bold font-mono-num text-[#173D6A] mt-1">{stats.upcomingCount}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">{lang === 'ar' ? 'الحصص المكتملة' : 'Completed Lessons'}</p>
              <p className="text-2xl font-bold font-mono-num text-[#269B69] mt-1">{stats.completedCount}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">{lang === 'ar' ? 'ساعات التعلم' : 'Total Learning Hours'}</p>
              <p className="text-2xl font-bold font-mono-num text-[#3185D8] mt-1">{stats.totalHours}h</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">{lang === 'ar' ? 'واجبات قيد التسليم' : 'Pending Homework'}</p>
              <p className="text-2xl font-bold font-mono-num text-[#173D6A] mt-1">{stats.pendingHomeworkCount}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Next Lesson + Weekly Activity */}
            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h2 className="text-base font-bold text-[#173D6A] mb-3">
                  {lang === 'ar' ? 'الحصة القادمة' : 'Next Scheduled Lesson'}
                </h2>
                {nextLesson ? (
                  <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#3185D8]">
                        {lang === 'ar' ? String(nextLesson.subject_ar) : String(nextLesson.subject_en)} ·{' '}
                        {String(nextLesson.lesson_type)}
                      </p>
                      <p className="text-base font-bold text-[#173D6A] mt-0.5">{String(nextLesson.lesson_title || nextLesson.teacher_name)}</p>
                      <p className="text-xs text-slate-600 mt-1 font-mono-num">
                        {String(nextLesson.lesson_date)} · {String(nextLesson.start_time)} ({String(nextLesson.duration_min)} min)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/classroom/${nextLesson.room_id}`)}
                      className="px-4 py-2.5 rounded-xl bg-[#269B69] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#1f8358] shrink-0"
                    >
                      <Video className="w-4 h-4" />
                      <span>{lang === 'ar' ? 'دخول الفصل' : 'Join Classroom'}</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    {lang === 'ar' ? 'لا توجد حصص قادمة حالياً.' : 'No upcoming lessons scheduled. Browse teachers to book one.'}
                  </p>
                )}
              </div>

              {/* Favorite Teachers */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-base font-bold text-[#173D6A]">{lang === 'ar' ? 'المعلمون المفضلون' : 'Favorite Teachers'}</h2>
                  <button type="button" onClick={() => setTab('discover')} className="text-xs font-semibold text-[#3185D8]">
                    {lang === 'ar' ? 'عرض الكل' : 'Browse All'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {favorites.map((f) => (
                    <div key={String(f.id)} className="p-3 rounded-xl bg-[#F5F7FA] flex items-center gap-3">
                      <ImageWithFallback src={String(f.avatarUrl || '')} alt={String(f.fullName)} className="w-11 h-11 rounded-full object-cover shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#173D6A] truncate">{String(f.fullName)}</p>
                        <p className="text-xs text-slate-500 font-mono-num">★ {String(f.avgRating)} · {String(f.individualRate)} EGP</p>
                      </div>
                    </div>
                  ))}
                  {favorites.length === 0 && (
                    <p className="text-xs text-slate-500">{lang === 'ar' ? 'أضف معلمين إلى المفضلة للوصول السريع.' : 'Save favorite teachers from Discovery for quick access.'}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Notifications */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold text-[#173D6A] inline-flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#3185D8]" />
                  <span>{lang === 'ar' ? 'الإشعارات' : 'Notifications'}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => apiFetch('/api/notifications/read', { method: 'POST' }).then(loadDashboard)}
                  className="text-xs font-semibold text-[#3185D8]"
                >
                  {lang === 'ar' ? 'تحديد كمقروء' : 'Mark Read'}
                </button>
              </div>
              <div className="space-y-3">
                {notifications.map((n) => (
                  <div key={String(n.id)} className="p-3 rounded-xl bg-[#F5F7FA] text-xs">
                    <p className="font-bold text-[#173D6A]">{lang === 'ar' ? String(n.title_ar) : String(n.title_en)}</p>
                    <p className="text-slate-600 mt-1">{lang === 'ar' ? String(n.body_ar) : String(n.body_en)}</p>
                  </div>
                ))}
                {notifications.length === 0 && <p className="text-xs text-slate-400">No notifications yet.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TEACHER DISCOVERY, PROFILE, BOOKING & PAYMOB CHECKOUT */}
      {tab === 'discover' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5">
            <h1 className="text-xl font-bold text-[#173D6A] mb-4">
              {lang === 'ar' ? 'اكتشاف المعلمين المعتمدين' : 'Discover Approved Teachers'}
            </h1>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute start-3 top-3" />
                <input
                  type="text"
                  value={filters.q}
                  onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                  placeholder={lang === 'ar' ? 'ابحث باسم المعلم أو المؤهل...' : 'Search by teacher name or qualification...'}
                  className="w-full ps-9 pe-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <select
                aria-label="Filter by subject"
                value={filters.subjectId}
                onChange={(e) => setFilters({ ...filters, subjectId: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">{lang === 'ar' ? 'كل المواد' : 'All Subjects'}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lang === 'ar' ? s.nameAr : s.nameEn}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by stage"
                value={filters.stageId}
                onChange={(e) => setFilters({ ...filters, stageId: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">{lang === 'ar' ? 'كل المراحل' : 'All Stages'}</option>
                {stages.map((st) => (
                  <option key={st.id} value={st.id}>
                    {lang === 'ar' ? st.nameAr : st.nameEn}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort teachers"
                value={filters.sort}
                onChange={(e) => setFilters({ ...filters, sort: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="rating">{lang === 'ar' ? 'الأعلى تقييماً' : 'Highest Rated'}</option>
                <option value="price_asc">{lang === 'ar' ? 'الأقل سعراً' : 'Price: Low to High'}</option>
                <option value="price_desc">{lang === 'ar' ? 'الأعلى سعراً' : 'Price: High to Low'}</option>
                <option value="experience">{lang === 'ar' ? 'الأكثر خبرة' : 'Most Experienced'}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {teachers.map((t) => (
              <div key={t.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <ImageWithFallback src={t.avatarUrl} alt={t.fullName} className="w-14 h-14 rounded-2xl object-cover shrink-0" />
                      <div>
                        <h2 className="text-base font-bold text-[#173D6A]">{t.fullName}</h2>
                        <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                          ★ {t.avgRating} ({t.reviewCount}) · {t.experienceYears} yrs exp
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Favorite ${t.fullName}`}
                      onClick={() => void toggleFav(t.id, t.isFavorite)}
                      className={`p-2 rounded-lg border ${t.isFavorite ? 'border-red-200 text-red-600 bg-red-50' : 'border-slate-200 text-slate-400'}`}
                    >
                      <Heart className="w-4 h-4" fill={t.isFavorite ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <p className="text-xs font-medium text-[#269B69] mt-3">{t.qualifications}</p>
                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">{t.bio}</p>
                  <p className="text-xs text-slate-500 mt-2">
                    {t.subjects.map((s) => (lang === 'ar' ? s.nameAr : s.nameEn)).join(' · ')}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="text-xs font-mono-num">
                    <span className="font-bold text-[#173D6A] text-sm">{t.individualRate} EGP</span>
                    <span className="text-slate-500"> / {t.lessonDurationMin}m</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTeacher(t);
                      setPendingBooking(null);
                      setCheckoutMsg(null);
                      setBookingForm((f) => ({ ...f, subjectId: t.subjects[0]?.id || 1 }));
                    }}
                    className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-semibold hover:bg-[#102c4d]"
                  >
                    {lang === 'ar' ? 'عرض وحجز' : 'View & Book'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Teacher Profile, Booking & Paymob Checkout Modal */}
          {selectedTeacher && (
            <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 my-8 max-h-[90vh] overflow-y-auto">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <ImageWithFallback src={selectedTeacher.avatarUrl} alt={selectedTeacher.fullName} className="w-14 h-14 rounded-2xl object-cover" />
                    <div>
                      <h2 className="text-lg font-bold text-[#173D6A]">{selectedTeacher.fullName}</h2>
                      <p className="text-xs text-slate-600">{selectedTeacher.qualifications}</p>
                      <p className="text-xs font-mono-num text-[#269B69] mt-0.5">
                        Individual: {selectedTeacher.individualRate} EGP · Group: {selectedTeacher.groupRate} EGP
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTeacher(null)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                  >
                    {lang === 'ar' ? 'إغلاق' : 'Close'}
                  </button>
                </div>

                {!pendingBooking ? (
                  <form onSubmit={createBooking} className="mt-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                        <select
                          value={bookingForm.subjectId}
                          onChange={(e) => setBookingForm({ ...bookingForm, subjectId: Number(e.target.value) })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        >
                          {selectedTeacher.subjects.map((s) => (
                            <option key={`${s.id}-${s.stageEn}`} value={s.id}>
                              {lang === 'ar' ? `${s.nameAr} (${s.stageAr})` : `${s.nameEn} (${s.stageEn})`}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Lesson Format</label>
                        <select
                          value={bookingForm.lessonType}
                          onChange={(e) =>
                            setBookingForm({ ...bookingForm, lessonType: e.target.value as 'individual' | 'group' })
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                        >
                          <option value="individual">Individual 1-on-1 ({selectedTeacher.individualRate} EGP)</option>
                          {selectedTeacher.groupLessons.length > 0 && (
                            <option value="group">Group Session ({selectedTeacher.groupRate} EGP)</option>
                          )}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                        <input
                          type="date"
                          required
                          value={bookingForm.lessonDate}
                          onChange={(e) => setBookingForm({ ...bookingForm, lessonDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                        <input
                          type="time"
                          required
                          value={bookingForm.startTime}
                          onChange={(e) => setBookingForm({ ...bookingForm, startTime: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Discount Code (try NEXORA10)</label>
                        <input
                          type="text"
                          value={bookingForm.discountCode}
                          onChange={(e) => setBookingForm({ ...bookingForm, discountCode: e.target.value })}
                          placeholder="NEXORA10"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                    </div>

                    {checkoutMsg && (
                      <p className={`text-xs font-medium p-3 rounded-xl ${checkoutMsg.type === 'ok' ? 'bg-[#269B69]/10 text-[#269B69]' : 'bg-red-50 text-red-700'}`}>
                        {checkoutMsg.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="w-full py-3 rounded-xl bg-[#3185D8] text-white text-sm font-semibold hover:bg-[#256db6]"
                    >
                      {lang === 'ar' ? 'مراجعة الحجز والدفع عبر Paymob' : 'Review Booking & Proceed to Paymob'}
                    </button>
                  </form>
                ) : (
                  <div className="mt-5 space-y-4">
                    <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200 text-sm space-y-1">
                      <p className="font-bold text-[#173D6A]">Booking Summary · {pendingBooking.bookingRef}</p>
                      <p className="text-xs text-slate-600 font-mono-num">
                        Gross: {pendingBooking.grossAmount} EGP · Discount: -{pendingBooking.discountAmount} EGP · Total Payable:{' '}
                        <strong className="text-[#173D6A]">{pendingBooking.finalAmount} EGP</strong>
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-bold text-[#173D6A] mb-2">Select Paymob Payment Method</p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ['card', 'Bank Card (Visa/MC)'],
                            ['vodafone_cash', 'Vodafone Cash'],
                            ['meeza', 'Meeza Card'],
                          ] as const
                        ).map(([m, label]) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPayMethod(m)}
                            className={`p-2.5 rounded-xl border text-xs font-semibold ${
                              payMethod === m ? 'border-[#3185D8] bg-[#3185D8]/10 text-[#173D6A]' : 'border-slate-200 text-slate-600'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {payMethod === 'vodafone_cash' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Vodafone Cash Wallet Number</label>
                        <input
                          type="tel"
                          value={walletPhone}
                          onChange={(e) => setWalletPhone(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                        />
                      </div>
                    )}

                    {checkoutMsg && (
                      <p className={`text-xs font-medium p-3 rounded-xl ${checkoutMsg.type === 'ok' ? 'bg-[#269B69]/10 text-[#269B69]' : 'bg-red-50 text-red-700'}`}>
                        {checkoutMsg.text}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={() => void completePaymobCheckout(false)}
                        className="flex-1 py-3 rounded-xl bg-[#269B69] text-white text-sm font-semibold hover:bg-[#1f8358]"
                      >
                        Pay {pendingBooking.finalAmount} EGP via Paymob
                      </button>
                      <button
                        type="button"
                        onClick={() => void completePaymobCheckout(true)}
                        className="px-4 py-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                      >
                        Test Failed Payment
                      </button>
                    </div>
                  </div>
                )}

                {/* Reviews inside profile */}
                <div className="mt-6 pt-4 border-t border-slate-200">
                  <p className="text-xs font-bold text-[#173D6A] mb-2">Verified Student Reviews</p>
                  <div className="space-y-2">
                    {selectedTeacher.reviews.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl bg-[#F5F7FA] text-xs">
                        <p className="font-semibold text-[#173D6A]">
                          {r.studentName} · ★ {r.rating}
                        </p>
                        <p className="text-slate-600 mt-0.5">{r.comment}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STUDENT LESSONS */}
      {tab === 'lessons' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-xl font-bold text-[#173D6A]">{lang === 'ar' ? 'حصصي الدراسية' : 'My Lessons'}</h1>
            <div className="flex gap-1 p-1 bg-white border border-slate-200 rounded-xl">
              {(['upcoming', 'completed', 'cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setLessonFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                    lessonFilter === st ? 'bg-[#173D6A] text-white' : 'text-slate-600'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {filteredLessons.map((b) => (
              <div key={String(b.id)} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-mono-num text-slate-500">
                    {String(b.booking_ref)} · {String(b.lesson_type)} · {String(b.payment_status)}
                  </p>
                  <h2 className="text-base font-bold text-[#173D6A] mt-0.5">
                    {String(b.subject_en)} — {String(b.teacher_name)}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 font-mono-num">
                    {String(b.lesson_date)} at {String(b.start_time)} ({String(b.duration_min)} min) · Attendance: {String(b.attendance_status)}
                  </p>
                  {Boolean(b.lesson_summary) && <p className="text-xs text-[#269B69] mt-1">Summary: {String(b.lesson_summary)}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {Boolean(b.room_id) && (b.booking_status === 'confirmed' || b.booking_status === 'rescheduled') && (
                    <button
                      type="button"
                      onClick={() => navigate(`/classroom/${b.room_id}`)}
                      className="px-4 py-2 rounded-xl bg-[#269B69] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Join Classroom</span>
                    </button>
                  )}
                  {b.booking_status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() =>
                        apiFetch(`/api/student/bookings/${b.id}/cancel`, { method: 'POST' }).then(loadDashboard)
                      }
                      className="px-3 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  )}
                  {b.booking_status === 'completed' && (
                    <button
                      type="button"
                      onClick={() =>
                        setReviewForm({
                          bookingId: Number(b.id),
                          teacherId: Number(b.teacher_id),
                          rating: 5,
                          comment: '',
                        })
                      }
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#173D6A] inline-flex items-center gap-1"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-500" />
                      <span>Rate Lesson</span>
                    </button>
                  )}
                  {b.payment_status === 'paid' && (
                    <button
                      type="button"
                      onClick={() => setRefundReason({ bookingId: Number(b.id), reason: '' })}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                    >
                      Request Refund
                    </button>
                  )}
                </div>
              </div>
            ))}
            {filteredLessons.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No {lessonFilter} lessons found.
              </div>
            )}
          </div>

          {reviewForm && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/student/reviews', { method: 'POST', body: JSON.stringify(reviewForm) });
                setReviewForm(null);
                loadDashboard();
              }}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#173D6A]">Submit Lesson Review</h3>
              <select
                value={reviewForm.rating}
                onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n} value={n}>{n} Stars</option>
                ))}
              </select>
              <textarea
                required
                placeholder="Share your feedback..."
                value={reviewForm.comment}
                onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-semibold">Submit Review</button>
                <button type="button" onClick={() => setReviewForm(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs">Cancel</button>
              </div>
            </form>
          )}

          {refundReason && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/student/refunds', { method: 'POST', body: JSON.stringify(refundReason) });
                setRefundReason(null);
                loadDashboard();
              }}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-[#173D6A]">Request Refund</h3>
              <input
                type="text"
                required
                placeholder="Reason for refund request..."
                value={refundReason.reason}
                onChange={(e) => setRefundReason({ ...refundReason, reason: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <div className="flex gap-2">
                <button type="submit" className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold">Submit Refund Request</button>
                <button type="button" onClick={() => setRefundReason(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs">Cancel</button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* CALENDAR */}
      {tab === 'calendar' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-bold text-[#173D6A]">{lang === 'ar' ? 'التقويم الدراسي' : 'Student Calendar'}</h1>
            <div className="flex gap-1 p-1 bg-[#F5F7FA] rounded-xl">
              {(['daily', 'weekly', 'monthly'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCalendarMode(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${calendarMode === m ? 'bg-white shadow-sm' : 'text-slate-600'}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-slate-500">Showing {calendarMode} view of your confirmed and completed lessons.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {bookings.map((b) => (
              <div key={String(b.id)} className="p-4 rounded-xl border border-slate-200 bg-[#F5F7FA]">
                <p className="text-xs font-mono-num font-bold text-[#3185D8]">{String(b.lesson_date)} · {String(b.start_time)}</p>
                <p className="text-sm font-bold text-[#173D6A] mt-1">{String(b.subject_en)}</p>
                <p className="text-xs text-slate-600">{String(b.teacher_name)} · {String(b.booking_status)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* HOMEWORK */}
      {tab === 'homework' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-[#173D6A]">{lang === 'ar' ? 'الواجبات المنزلية' : 'Homework Assignments'}</h1>
          {homework.map((h) => {
            const id = Number(h.id);
            const submitted = Boolean(h.submission_id);
            return (
              <div key={id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#3185D8]">{String(h.subject_en)} · {String(h.teacher_name)}</p>
                    <h2 className="text-base font-bold text-[#173D6A]">{String(h.title)}</h2>
                  </div>
                  <StatusText
                    status={h.submission_status === 'graded' ? 'success' : submitted ? 'info' : 'warning'}
                    label={h.submission_status === 'graded' ? `Graded: ${h.score}/${h.max_score}` : submitted ? 'Submitted' : `Due ${String(h.due_date)}`}
                  />
                </div>
                <p className="text-sm text-slate-600">{String(h.description)}</p>
                {Boolean(h.feedback) && (
                  <p className="text-xs bg-[#269B69]/10 text-[#269B69] p-3 rounded-xl font-medium">
                    Teacher Feedback: {String(h.feedback)}
                  </p>
                )}
                {!submitted && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch(`/api/student/homework/${id}/submit`, {
                        method: 'POST',
                        body: JSON.stringify({ answerText: hwDrafts[id] || '' }),
                      });
                      loadDashboard();
                    }}
                    className="flex flex-col sm:flex-row gap-2 pt-2"
                  >
                    <input
                      type="text"
                      required
                      value={hwDrafts[id] || ''}
                      onChange={(e) => setHwDrafts({ ...hwDrafts, [id]: e.target.value })}
                      placeholder="Write your homework answer or attach work link..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-semibold">
                      Submit Answer
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* LEARNING MATERIALS */}
      {tab === 'materials' && (
        <div className="space-y-4">
          <h1 className="text-xl font-bold text-[#173D6A]">{lang === 'ar' ? 'المواد التعليمية' : 'Learning Materials'}</h1>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {materials.map((m) => (
              <div key={String(m.id)} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold text-[#3185D8] uppercase">{String(m.material_type)} · {String(m.subject_en)}</p>
                  <h2 className="text-base font-bold text-[#173D6A] mt-1">{String(m.title)}</h2>
                  <p className="text-xs text-slate-600 mt-1.5">{String(m.description)}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">{String(m.teacher_name)}</span>
                  <span className="font-semibold text-[#173D6A] inline-flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" />
                    <span>{String(m.file_url)}</span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PAYMENTS & RECEIPTS */}
      {tab === 'payments' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto">
            <h1 className="text-xl font-bold text-[#173D6A] mb-4">{lang === 'ar' ? 'سجل مدفوعات Paymob' : 'Paymob Payment History & Receipts'}</h1>
            <table className="w-full text-sm text-start">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 text-start">Receipt</th>
                  <th className="py-2.5 text-start">Booking</th>
                  <th className="py-2.5 text-start">Method</th>
                  <th className="py-2.5 text-end">Amount</th>
                  <th className="py-2.5 text-end">Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={String(p.id)} className="border-b border-slate-100">
                    <td className="py-3 font-mono-num text-xs font-semibold">{String(p.receipt_ref || p.paymob_order_id)}</td>
                    <td className="py-3 text-xs">{String(p.booking_ref)} · {String(p.subject_en)}</td>
                    <td className="py-3 text-xs uppercase">{String(p.payment_method)}</td>
                    <td className="py-3 text-end font-mono-num font-semibold">{String(p.gross_amount)} EGP</td>
                    <td className="py-3 text-end text-xs font-semibold text-[#269B69] uppercase">{String(p.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {refunds.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <h2 className="text-base font-bold text-[#173D6A] mb-3">Refund Requests</h2>
              {refunds.map((r) => (
                <div key={String(r.id)} className="p-3 rounded-xl bg-[#F5F7FA] flex items-center justify-between text-xs mb-2">
                  <span>{String(r.refund_ref)} · {String(r.reason)}</span>
                  <span className="font-mono-num font-bold uppercase">{String(r.status)} ({String(r.requested_amount)} EGP)</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'messages' && <MessagesPanel />}
      {tab === 'settings' && <AccountSettingsPanel />}
    </PortalShell>
  );
}
