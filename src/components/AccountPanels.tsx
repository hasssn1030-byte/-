import React, { useEffect, useState } from 'react';
import { Send, CheckCircle2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';

export function MessagesPanel() {
  const { user, lang } = useApp();
  const [messages, setMessages] = useState<Array<Record<string, unknown>>>([]);
  const [contacts, setContacts] = useState<Array<{ id: number; fullName: string; role: string }>>([]);
  const [selectedId, setSelectedId] = useState<number>(0);
  const [body, setBody] = useState('');

  const load = () => {
    apiFetch<{ messages: Array<Record<string, unknown>>; contacts: Array<{ id: number; fullName: string; role: string }> }>('/api/messages')
      .then((d) => {
        setMessages(d.messages);
        setContacts(d.contacts);
        if (!selectedId && d.contacts[0]) setSelectedId(d.contacts[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const thread = messages.filter(
    (m) =>
      (Number(m.sender_id) === user?.id && Number(m.receiver_id) === selectedId) ||
      (Number(m.receiver_id) === user?.id && Number(m.sender_id) === selectedId)
  );

  const sendMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !body.trim()) return;
    await apiFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ receiverId: selectedId, body: body.trim() }),
    });
    setBody('');
    load();
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[420px]">
      <div className="md:col-span-4 border-b md:border-b-0 md:border-e border-slate-200 p-3 space-y-1">
        <p className="text-xs font-semibold text-slate-500 px-2 py-1">
          {lang === 'ar' ? 'جهات الاتصال المصرح بها' : 'Authorized Contacts'}
        </p>
        {contacts.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedId(c.id)}
            className={`w-full text-start px-3 py-2.5 rounded-xl text-sm ${
              selectedId === c.id ? 'bg-[#173D6A] text-white' : 'hover:bg-[#F5F7FA] text-[#173D6A]'
            }`}
          >
            <p className="font-semibold truncate">{c.fullName}</p>
            <p className={`text-[11px] ${selectedId === c.id ? 'text-slate-200' : 'text-slate-500'}`}>{c.role}</p>
          </button>
        ))}
        {contacts.length === 0 && (
          <p className="text-xs text-slate-400 p-3">{lang === 'ar' ? 'لا توجد محادثات بعد.' : 'No conversations available yet.'}</p>
        )}
      </div>

      <div className="md:col-span-8 flex flex-col">
        <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[360px]">
          {thread.map((m) => {
            const mine = Number(m.sender_id) === user?.id;
            return (
              <div key={String(m.id)} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                    mine ? 'bg-[#3185D8] text-white' : 'bg-[#F5F7FA] text-[#173D6A]'
                  }`}
                >
                  <p>{String(m.body)}</p>
                  <p className={`text-[10px] mt-1 ${mine ? 'text-blue-100' : 'text-slate-400'}`}>
                    {String(m.created_at).slice(0, 16)}
                  </p>
                </div>
              </div>
            );
          })}
          {thread.length === 0 && (
            <p className="text-xs text-slate-400 text-center py-12">
              {lang === 'ar' ? 'ابدأ محادثة جديدة' : 'Select a contact to send a message.'}
            </p>
          )}
        </div>

        <form onSubmit={sendMsg} className="p-3 border-t border-slate-200 flex gap-2">
          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={lang === 'ar' ? 'اكتب رسالتك...' : 'Write a message...'}
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
          />
          <button
            type="submit"
            disabled={!selectedId}
            className="px-4 py-2.5 rounded-xl bg-[#173D6A] text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{lang === 'ar' ? 'إرسال' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export function AccountSettingsPanel() {
  const { user, lang, setLang, refreshUser } = useApp();
  const [form, setForm] = useState({
    fullName: user?.fullName || '',
    phone: user?.phone || '',
    preferredLang: user?.preferredLang || lang,
    mfaEnabled: Boolean(user?.mfaEnabled),
    whatsappConsent: Boolean(user?.whatsappConsent),
    whatsappDailySummary: Boolean(user?.whatsappDailySummary),
    whatsappDailyTime: user?.whatsappDailyTime || '08:00',
    quietHoursStart: user?.quietHoursStart || '22:00',
    quietHoursEnd: user?.quietHoursEnd || '07:00',
    newPassword: '',
  });
  const [saved, setSaved] = useState(false);
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [ticketForm, setTicketForm] = useState({ category: 'General', subject: '', description: '' });

  useEffect(() => {
    apiFetch<{ tickets: Array<Record<string, unknown>> }>('/api/support/tickets')
      .then((d) => setTickets(d.tickets))
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(false);
    await apiFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({
        ...form,
        newPassword: form.newPassword.length >= 8 ? form.newPassword : undefined,
      }),
    });
    setLang(form.preferredLang as 'en' | 'ar');
    await refreshUser();
    setSaved(true);
  };

  const submitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/support/tickets', {
      method: 'POST',
      body: JSON.stringify(ticketForm),
    });
    setTicketForm({ category: 'General', subject: '', description: '' });
    const d = await apiFetch<{ tickets: Array<Record<string, unknown>> }>('/api/support/tickets');
    setTickets(d.tickets);
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#173D6A]">
              {lang === 'ar' ? 'إعدادات الحساب والواتساب والأمان' : 'Account, WhatsApp & Security Settings'}
            </h2>
            {user?.studentCode && (
              <p className="text-xs font-mono-num text-[#3185D8] mt-0.5">
                {lang === 'ar' ? 'رقم الطالب:' : 'Student ID:'} {user.studentCode}
              </p>
            )}
          </div>
          {saved && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#269B69]">
              <CheckCircle2 className="w-4 h-4" />
              {lang === 'ar' ? 'تم الحفظ' : 'Saved'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}</label>
            <input
              type="text"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{lang === 'ar' ? 'رقم الهاتف / واتساب' : 'Phone / WhatsApp'}</label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">{lang === 'ar' ? 'اللغة المفضلة' : 'Preferred Language'}</label>
            <select
              value={form.preferredLang}
              onChange={(e) => setForm({ ...form, preferredLang: e.target.value as 'en' | 'ar' })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="en">English (LTR)</option>
              <option value="ar">العربية (RTL)</option>
            </select>
          </div>
        </div>

        {/* WhatsApp Preferences */}
        <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200 space-y-3">
          <p className="text-xs font-bold text-[#173D6A]">
            {lang === 'ar' ? 'تفضيلات مساعد نيكسورا عبر واتساب' : 'NEXORA WhatsApp Cloud API Preferences'}
          </p>
          <div className="flex flex-wrap gap-5">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.whatsappConsent}
                onChange={(e) => setForm({ ...form, whatsappConsent: e.target.checked })}
              />
              <span>{lang === 'ar' ? 'تفعيل إشعارات واتساب' : 'Enable WhatsApp notifications & AI assistant'}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.whatsappDailySummary}
                onChange={(e) => setForm({ ...form, whatsappDailySummary: e.target.checked })}
              />
              <span>{lang === 'ar' ? 'ملخص الجدول اليومي' : 'Receive Daily Schedule Summary'}</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.mfaEnabled}
                onChange={(e) => setForm({ ...form, mfaEnabled: e.target.checked })}
              />
              <span>{lang === 'ar' ? 'المصادقة متعددة العوامل' : 'Enable Multi-Factor Authentication (MFA)'}</span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {lang === 'ar' ? 'وقت الملخص اليومي' : 'Daily Summary Time'}
              </label>
              <input
                type="time"
                value={form.whatsappDailyTime}
                onChange={(e) => setForm({ ...form, whatsappDailyTime: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {lang === 'ar' ? 'بداية ساعات الهدوء' : 'Quiet Hours Start'}
              </label>
              <input
                type="time"
                value={form.quietHoursStart}
                onChange={(e) => setForm({ ...form, quietHoursStart: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {lang === 'ar' ? 'نهاية ساعات الهدوء' : 'Quiet Hours End'}
              </label>
              <input
                type="time"
                value={form.quietHoursEnd}
                onChange={(e) => setForm({ ...form, quietHoursEnd: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'ar' ? 'كلمة مرور جديدة (اختياري)' : 'New Password (optional, min 8 chars)'}
            </label>
            <input
              type="password"
              value={form.newPassword}
              onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#173D6A] text-white text-sm font-semibold hover:bg-[#102c4d]"
          >
            {lang === 'ar' ? 'حفظ التغييرات' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Support Tickets */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6">
        <h3 className="text-base font-bold text-[#173D6A] mb-4">
          {lang === 'ar' ? 'الدعم الفني والشكاوى' : 'Support & Complaints'}
        </h3>
        <form onSubmit={submitTicket} className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-5">
          <select
            value={ticketForm.category}
            onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
          >
            <option value="General">{lang === 'ar' ? 'عام' : 'General'}</option>
            <option value="Booking">{lang === 'ar' ? 'الحجوزات' : 'Booking'}</option>
            <option value="Payment">{lang === 'ar' ? 'المدفوعات' : 'Payment'}</option>
            <option value="Classroom">{lang === 'ar' ? 'الفصل الافتراضي' : 'Classroom'}</option>
          </select>
          <input
            type="text"
            required
            placeholder={lang === 'ar' ? 'عنوان التذكرة' : 'Ticket subject'}
            value={ticketForm.subject}
            onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm sm:col-span-2"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#3185D8] text-white text-sm font-semibold">
            {lang === 'ar' ? 'فتح تذكرة' : 'Submit Ticket'}
          </button>
          <textarea
            required
            rows={2}
            placeholder={lang === 'ar' ? 'تفاصيل المشكلة أو الشكوى...' : 'Describe your request or issue...'}
            value={ticketForm.description}
            onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
            className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-200 text-sm"
          />
        </form>
        <div className="space-y-2">
          {tickets.map((t) => (
            <div key={String(t.id)} className="p-3 rounded-xl bg-[#F5F7FA] flex items-center justify-between text-xs">
              <div>
                <p className="font-semibold text-[#173D6A]">
                  {String(t.ticket_ref)} · {String(t.subject)}
                </p>
                <p className="text-slate-600 mt-0.5">{String(t.description)}</p>
              </div>
              <span className="font-semibold text-[#3185D8] uppercase">{String(t.status)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
