import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Bot,
  CheckCircle2,
  Eye,
  FileCheck2,
  Flag,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Send,
  Settings,
  Shield,
  Smartphone,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { NexoraLogo, StatusText } from '../components/NexoraBrand';
import { useApp } from '../contexts/AppContext';
import { apiFetch, setAuthToken } from '../lib/api';

const ADMIN_ROLES = [
  'Super Admin',
  'Website Manager',
  'Student App Manager',
  'Teacher App Manager',
  'Parent App Manager',
  'User Manager',
  'Teacher Verification Officer',
  'Booking Manager',
  'Content Manager',
  'Support Manager',
  'Finance Viewer',
  'Finance Operator',
  'Settlement Approver',
  'Payout Reviewer',
  'Auditor',
];

export function AdminPanel() {
  const { user, refreshUser, logout, navigate } = useApp();
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState(false);

  const [bootstrapForm, setBootstrapForm] = useState({ fullName: '', email: '', password: '' });
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [authError, setAuthError] = useState('');

  const [tab, setTab] = useState('overview');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);
  const [usersData, setUsersData] = useState<{ users: Array<Record<string, unknown>>; parentLinks: Array<Record<string, unknown>> }>({
    users: [],
    parentLinks: [],
  });
  const [opsData, setOpsData] = useState<Record<string, unknown> | null>(null);
  const [cmsData, setCmsData] = useState<Record<string, unknown> | null>(null);
  const [financeData, setFinanceData] = useState<Record<string, unknown> | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [waData, setWaData] = useState<Record<string, unknown> | null>(null);

  // Forms & Interactive state
  const [newStaff, setNewStaff] = useState({
    fullName: '',
    email: '',
    phone: '+201000000099',
    password: '',
    role: 'admin',
    subRole: 'Settlement Approver',
  });
  const [verifyRates, setVerifyRates] = useState<Record<number, { min: number; max: number; notes: string }>>({});
  const [newSubject, setNewSubject] = useState({ nameEn: '', nameAr: '', category: 'Core' });
  const [rescheduleDraft, setRescheduleDraft] = useState<Record<number, { date: string; time: string }>>({});
  const [ticketDraft, setTicketDraft] = useState<Record<number, { status: string; resolution: string }>>({});

  // CMS Builder state
  const [cmsTarget, setCmsTarget] = useState<'public_website' | 'student_app' | 'teacher_app' | 'parent_app'>('public_website');
  const [cmsDraft, setCmsDraft] = useState<Record<string, unknown> | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewLang, setPreviewLang] = useState<'en' | 'ar'>('en');
  const [newMedia, setNewMedia] = useState({ title: '', category: 'banner', url: '' });
  const [settingsDraft, setSettingsDraft] = useState<Record<string, unknown>>({});

  // Finance state
  const [batchForm, setBatchForm] = useState({
    periodStart: new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
    periodEnd: new Date().toISOString().slice(0, 10),
    notes: 'Weekly Thursday Settlement',
  });
  const [execDraft, setExecDraft] = useState<Record<number, { ref: string; evidence: string }>>({});
  const [verifyDraft, setVerifyDraft] = useState<Record<number, { notes: string; override: boolean }>>({});
  const [finConfigDraft, setFinConfigDraft] = useState({
    commissionRatePct: 15,
    processingFeePct: 2.5,
    minPayoutThreshold: 50,
    holdingPeriodHours: 24,
    reason: '',
  });

  // WhatsApp AI state
  const [waSim, setWaSim] = useState({ phone: '+201011223344', message: 'When is my next lesson?' });
  const [waSimReply, setWaSimReply] = useState<Record<string, unknown> | null>(null);
  const [waSimBusy, setWaSimBusy] = useState(false);
  const [waKbForm, setWaKbForm] = useState({ category: 'Policy', titleEn: '', titleAr: '', contentEn: '', contentAr: '' });
  const [waPromptDraft, setWaPromptDraft] = useState('');

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5500);
  };

  useEffect(() => {
    apiFetch<{ needsFirstRunSetup: boolean; envPasscodeConfigured: boolean }>('/api/admin/status')
      .then((d) => {
        setNeedsBootstrap(d.needsFirstRunSetup);
        setEnvPasscodeConfigured(d.envPasscodeConfigured);
      })
      .catch(() => {})
      .finally(() => setStatusLoading(false));
  }, []);

  const loadAllAdmin = () => {
    apiFetch<Record<string, unknown>>('/api/admin/overview').then(setOverview).catch(() => {});
    apiFetch<{ users: Array<Record<string, unknown>>; parentLinks: Array<Record<string, unknown>> }>('/api/admin/users')
      .then(setUsersData)
      .catch(() => {});
    apiFetch<Record<string, unknown>>('/api/admin/operations').then(setOpsData).catch(() => {});
    apiFetch<Record<string, unknown>>('/api/admin/cms')
      .then((d) => {
        setCmsData(d);
        setSettingsDraft((d.settings || {}) as Record<string, unknown>);
        const pages = (d.pages || []) as Array<Record<string, unknown>>;
        const p = pages.find((x) => x.target === cmsTarget);
        if (p) setCmsDraft(p.draft as Record<string, unknown>);
      })
      .catch(() => {});
    apiFetch<Record<string, unknown>>('/api/admin/finance/overview')
      .then((d) => {
        setFinanceData(d);
        const c = d.config as Record<string, unknown> | undefined;
        if (c) {
          setFinConfigDraft({
            commissionRatePct: Number(c.commission_rate_pct ?? 15),
            processingFeePct: Number(c.processing_fee_pct ?? 2.5),
            minPayoutThreshold: Number(c.min_payout_threshold ?? 50),
            holdingPeriodHours: Number(c.holding_period_hours ?? 24),
            reason: '',
          });
        }
      })
      .catch(() => {});
    apiFetch<{ logs: Array<Record<string, unknown>> }>('/api/admin/audit-logs')
      .then((d) => setAuditLogs(d.logs))
      .catch(() => {});
    apiFetch<Record<string, unknown>>('/api/admin/whatsapp/overview')
      .then((d) => {
        setWaData(d);
        const cfg = d.config as Record<string, unknown> | undefined;
        if (cfg) setWaPromptDraft(String(cfg.system_prompt || ''));
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      loadAllAdmin();
    }
  }, [user]);

  useEffect(() => {
    if (cmsData) {
      const pages = (cmsData.pages || []) as Array<Record<string, unknown>>;
      const p = pages.find((x) => x.target === cmsTarget);
      if (p) setCmsDraft(p.draft as Record<string, unknown>);
    }
  }, [cmsTarget]);

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiFetch<{ token: string }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify(bootstrapForm),
      });
      setAuthToken(res.token);
      setNeedsBootstrap(false);
      await refreshUser();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to claim Super Admin.');
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await apiFetch<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify(loginForm),
      });
      setAuthToken(res.token);
      await refreshUser();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid administrative credentials.');
    }
  };

  if (statusLoading) {
    return (
      <div className="min-h-screen bg-[#0F233F] text-white flex items-center justify-center text-sm">
        Checking administrative security context...
      </div>
    );
  }

  // PRE-AUTH ISOLATED ADMIN GATE
  if (!user || user.role !== 'admin') {
    return (
      <div className="min-h-screen bg-[#0F233F] flex flex-col justify-center py-12 px-4 sm:px-6">
        <div className="sm:mx-auto sm:w-full sm:max-w-md bg-white rounded-2xl p-8 shadow-2xl space-y-5">
          <div className="flex items-center justify-between">
            <NexoraLogo />
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#173D6A]">
              <Lock className="w-3.5 h-3.5 text-[#269B69]" />
              Isolated Control
            </span>
          </div>

          {user && user.role !== 'admin' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
              <span>Signed in as {user.role}. Admin authentication required.</span>
              <button type="button" onClick={() => void logout()} className="font-bold underline">
                Sign Out
              </button>
            </div>
          )}

          {authError && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {authError}
            </div>
          )}

          {needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-[#173D6A]">First-Run Super Admin Claim</h1>
                <p className="text-xs text-slate-600 mt-1">
                  No administrator exists yet. Claim the primary Super Admin account once to lock administrative access.
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={bootstrapForm.fullName}
                  onChange={(e) => setBootstrapForm({ ...bootstrapForm, fullName: e.target.value })}
                  placeholder="Platform Owner"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  value={bootstrapForm.email}
                  onChange={(e) => setBootstrapForm({ ...bootstrapForm, email: e.target.value })}
                  placeholder="owner@nexora.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={bootstrapForm.password}
                  onChange={(e) => setBootstrapForm({ ...bootstrapForm, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#173D6A] text-white text-sm font-semibold hover:bg-[#102c4d]"
              >
                Claim Super Admin Account
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-[#173D6A]">NEXORA Administration Sign In</h1>
                <p className="text-xs text-slate-600 mt-1">
                  {envPasscodeConfigured
                    ? 'Enter administrator email & password, or configured environment passcode.'
                    : 'Authenticate with your Super Admin or RBAC staff credentials.'}
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Administrator Email</label>
                <input
                  type="email"
                  value={loginForm.email}
                  onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                  placeholder="admin@nexora.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password / Passcode</label>
                <input
                  type="password"
                  required
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#173D6A] text-white text-sm font-semibold hover:bg-[#102c4d]"
              >
                Authenticate to Control Center
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-100 text-center">
            <button type="button" onClick={() => navigate('/')} className="text-xs font-semibold text-[#3185D8] hover:underline">
              Return to Public Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  // AUTHENTICATED ADMIN CONTROL CENTER
  const navItems = [
    { id: 'overview', label: 'Overview & KPIs', icon: <Activity className="w-4 h-4" /> },
    { id: 'users', label: 'Users & Verification', icon: <Users className="w-4 h-4" /> },
    { id: 'academics', label: 'Subjects, Bookings & Ops', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'cms', label: 'Visual CMS & Flags', icon: <Layers className="w-4 h-4" /> },
    { id: 'finance', label: 'Finance & Settlements', icon: <Wallet className="w-4 h-4" /> },
    { id: 'roles_audit', label: 'Roles & Audit Logs', icon: <Shield className="w-4 h-4" /> },
    { id: 'whatsapp', label: 'WhatsApp AI Center', icon: <Bot className="w-4 h-4" /> },
  ];

  const counts = (overview?.counts || {}) as Record<string, number>;
  const payStats = (overview?.payStats || {}) as Record<string, number>;
  const ledgerStats = (overview?.ledgerStats || {}) as Record<string, number>;
  const recentAudit = (overview?.recentAudit || []) as Array<Record<string, unknown>>;

  const createStaffUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/users', { method: 'POST', body: JSON.stringify(newStaff) });
      setNewStaff((p) => ({ ...p, fullName: '', email: '', password: '' }));
      flash('ok', `Created staff account (${newStaff.subRole}).`);
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Failed to create staff.');
    }
  };

  const verifyTeacher = async (teacherId: number, decision: 'approved' | 'rejected' | 'docs_requested') => {
    const r = verifyRates[teacherId] || { min: 100, max: 1500, notes: '' };
    try {
      await apiFetch(`/api/admin/teachers/${teacherId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: r.notes || `Decision: ${decision}`,
          minRateLimit: r.min,
          maxRateLimit: r.max,
        }),
      });
      flash('ok', `Teacher #${teacherId} marked ${decision}.`);
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Verification update failed.');
    }
  };

  const toggleUserStatus = async (id: number, status: string) => {
    await apiFetch(`/api/admin/users/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    flash('ok', `User #${id} status updated to ${status}.`);
    loadAllAdmin();
  };

  // CMS Builder helpers
  const cmsSections = ((cmsDraft?.sections || []) as Array<Record<string, unknown>>);
  const moveSection = (index: number, dir: -1 | 1) => {
    const next = [...cmsSections];
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    setCmsDraft({ ...cmsDraft, sections: next });
  };

  const updateSectionField = (index: number, field: string, value: unknown) => {
    const next = cmsSections.map((s, idx) => (idx === index ? { ...s, [field]: value } : s));
    setCmsDraft({ ...cmsDraft, sections: next });
  };

  const saveCmsDraft = async () => {
    await apiFetch(`/api/admin/cms/${cmsTarget}/draft`, {
      method: 'PUT',
      body: JSON.stringify({ draft: cmsDraft }),
    });
    flash('ok', `Draft saved for ${cmsTarget}.`);
    loadAllAdmin();
  };

  const publishCms = async () => {
    const res = await apiFetch<{ version: number }>(`/api/admin/cms/${cmsTarget}/publish`, {
      method: 'POST',
      body: JSON.stringify({ draft: cmsDraft, note: 'Published via Visual CMS Builder' }),
    });
    flash('ok', `Published ${cmsTarget} (v${res.version}) live!`);
    loadAllAdmin();
  };

  const restoreCmsVersion = async (versionId: number) => {
    await apiFetch(`/api/admin/cms/${cmsTarget}/restore/${versionId}`, { method: 'POST' });
    flash('ok', 'CMS version restored.');
    loadAllAdmin();
  };

  // Finance handlers
  const createSettlementBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ batchCode: string }>('/api/admin/finance/settlements/create', {
        method: 'POST',
        body: JSON.stringify(batchForm),
      });
      flash('ok', `Weekly Settlement Batch ${res.batchCode} created from eligible Available earnings.`);
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Unable to create settlement batch.');
    }
  };

  const approveBatch = async (batchId: number) => {
    try {
      await apiFetch(`/api/admin/finance/settlements/${batchId}/approve`, { method: 'POST' });
      flash('ok', `Settlement Batch #${batchId} approved.`);
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Approval denied.');
    }
  };

  const executeExternalPayout = async (payoutId: number) => {
    const d = execDraft[payoutId] || { ref: '', evidence: '' };
    try {
      await apiFetch(`/api/admin/finance/payouts/${payoutId}/execute`, {
        method: 'POST',
        body: JSON.stringify({
          transferReference: d.ref,
          evidenceUrl: d.evidence || 'wallet-transfer-receipt.pdf',
        }),
      });
      flash('ok', 'External transfer recorded. Status is now VERIFICATION_REQUIRED pending independent reviewer.');
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Execution failed.');
    }
  };

  const verifyPayout = async (payoutId: number, nextStatus: 'paid' | 'rejected') => {
    const d = verifyDraft[payoutId] || { notes: '', override: false };
    try {
      await apiFetch(`/api/admin/finance/payouts/${payoutId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          nextStatus,
          notes: d.notes || `Verified as ${nextStatus}`,
          allowSuperAdminOverride: d.override,
        }),
      });
      flash('ok', `Payout #${payoutId} marked ${nextStatus.toUpperCase()}.`);
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const simulateWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setWaSimBusy(true);
    setWaSimReply(null);
    try {
      const res = await apiFetch<Record<string, unknown>>('/api/admin/whatsapp/simulate-inbound', {
        method: 'POST',
        body: JSON.stringify(waSim),
      });
      setWaSimReply(res);
      loadAllAdmin();
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'WhatsApp AI simulation failed.');
    } finally {
      setWaSimBusy(false);
    }
  };

  const renderFinance = () => {
    const payments = (financeData?.payments || []) as Array<Record<string, unknown>>;
    const ledger = (financeData?.ledger || []) as Array<Record<string, unknown>>;
    const batches = (financeData?.batches || []) as Array<Record<string, unknown>>;
    const payouts = (financeData?.payouts || []) as Array<Record<string, unknown>>;
    const wallets = (financeData?.wallets || []) as Array<Record<string, unknown>>;
    const refunds = (financeData?.refunds || []) as Array<Record<string, unknown>>;
    const unmatched = (financeData?.unmatchedPayments || []) as Array<Record<string, unknown>>;

    return (
      <div className="space-y-6">
        {/* Financial Summary KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            { label: 'Total Student Payments', val: `${Number(payStats.totalStudentPayments || 0).toFixed(0)} EGP` },
            { label: 'Platform Commission', val: `${Number(ledgerStats.totalCommission || 0).toFixed(0)} EGP` },
            { label: 'Pending Teacher Balances', val: `${Number(ledgerStats.pendingTeacherBalances || 0).toFixed(0)} EGP` },
            { label: 'Available for Settlement', val: `${Number(ledgerStats.availableTeacherBalances || 0).toFixed(0)} EGP` },
            { label: 'Paid to Teachers', val: `${Number(ledgerStats.paidTeacherBalances || 0).toFixed(0)} EGP` },
          ].map((k) => (
            <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4">
              <p className="text-xs text-slate-500">{k.label}</p>
              <p className="text-xl font-bold text-[#173D6A] font-mono-num mt-1">{k.val}</p>
            </div>
          ))}
        </div>

        {/* Reconciliation Health */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#173D6A]">Paymob-to-Ledger Reconciliation</h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Compares every successful Paymob student payment against recorded teacher earnings ledger entries.
            </p>
          </div>
          <StatusText
            status={unmatched.length === 0 ? 'success' : 'danger'}
            label={unmatched.length === 0 ? 'RECONCILED · 0 UNMATCHED' : `${unmatched.length} UNMATCHED PAYMENTS`}
          />
        </div>

        {/* Weekly Settlement Batch Creator & Batches */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#173D6A]">Weekly Settlement Batches & Dual-Control Payout Verification</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Workflow: Create Batch (from Available eligible balances) → Settlement Approval → Manual External Wallet Transfer
              (verification_required) → Independent Payout Reviewer Verification → Paid.
            </p>
          </div>

          <form onSubmit={createSettlementBatch} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end bg-[#F5F7FA] p-4 rounded-xl">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Period Start</label>
              <input
                type="date"
                value={batchForm.periodStart}
                onChange={(e) => setBatchForm({ ...batchForm, periodStart: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Period End</label>
              <input
                type="date"
                value={batchForm.periodEnd}
                onChange={(e) => setBatchForm({ ...batchForm, periodEnd: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Notes</label>
              <input
                type="text"
                value={batchForm.notes}
                onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <button type="submit" className="px-4 py-2.5 rounded-lg bg-[#173D6A] text-white text-xs font-semibold">
              Create Weekly Settlement Batch
            </button>
          </form>

          <div className="space-y-3">
            {batches.map((b) => (
              <div key={String(b.id)} className="p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#173D6A] font-mono-num">
                    {String(b.batch_code)} · {Number(b.total_net).toFixed(2)} EGP net ({String(b.item_count)} lessons)
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {String(b.period_start)} to {String(b.period_end)} · Prepared by {String(b.prepared_by_name || 'System')}
                    {b.approved_by_name ? ` · Approved by ${String(b.approved_by_name)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText
                    status={b.status === 'completed' || b.status === 'approved' ? 'success' : 'warning'}
                    label={String(b.status).toUpperCase()}
                  />
                  {(b.status === 'under_review' || b.status === 'draft') && (
                    <button
                      type="button"
                      onClick={() => void approveBatch(Number(b.id))}
                      className="px-3 py-1.5 rounded-lg bg-[#269B69] text-white text-xs font-semibold"
                    >
                      Approve Settlement Batch
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Payouts Queue (Execute Manual External Transfer & Independent Verification) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h3 className="text-base font-bold text-[#173D6A]">Teacher Payouts & Independent Verification</h3>
          <div className="space-y-3">
            {payouts.map((po) => {
              const id = Number(po.id);
              const ex = execDraft[id] || { ref: '', evidence: '' };
              const vf = verifyDraft[id] || { notes: '', override: false };
              return (
                <div key={id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#173D6A]">
                        <span className="font-mono-num">{String(po.payout_ref)}</span> · {String(po.teacher_name)} ·{' '}
                        <span className="font-mono-num text-[#269B69]">{Number(po.amount).toFixed(2)} EGP</span>
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Batch {String(po.batch_code)} · {String(po.wallet_provider)} ({String(po.wallet_number)})
                        {po.transfer_reference ? ` · External Ref: ${String(po.transfer_reference)}` : ''}
                      </p>
                    </div>
                    <StatusText
                      status={po.status === 'paid' ? 'success' : po.status === 'verification_required' ? 'info' : 'warning'}
                      label={String(po.status).toUpperCase()}
                    />
                  </div>

                  {po.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 bg-[#F5F7FA] p-3 rounded-lg">
                      <input
                        type="text"
                        placeholder="External transfer reference (e.g. VF-TX-9921)"
                        value={ex.ref}
                        onChange={(e) => setExecDraft({ ...execDraft, [id]: { ...ex, ref: e.target.value } })}
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono-num"
                      />
                      <input
                        type="text"
                        placeholder="Receipt / Evidence URL"
                        value={ex.evidence}
                        onChange={(e) => setExecDraft({ ...execDraft, [id]: { ...ex, evidence: e.target.value } })}
                        className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void executeExternalPayout(id)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#3185D8] text-white text-xs font-semibold"
                      >
                        Record Manual External Transfer
                      </button>
                    </div>
                  )}

                  {po.status === 'verification_required' && (
                    <div className="flex flex-wrap items-center gap-2 bg-blue-50 p-3 rounded-lg">
                      <input
                        type="text"
                        placeholder="Independent reviewer verification notes"
                        value={vf.notes}
                        onChange={(e) => setVerifyDraft({ ...verifyDraft, [id]: { ...vf, notes: e.target.value } })}
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      {user.subRole === 'Super Admin' && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
                          <input
                            type="checkbox"
                            checked={vf.override}
                            onChange={(e) => setVerifyDraft({ ...verifyDraft, [id]: { ...vf, override: e.target.checked } })}
                          />
                          <span>Super Admin Override</span>
                        </label>
                      )}
                      <button
                        type="button"
                        onClick={() => void verifyPayout(id, 'paid')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#269B69] text-white text-xs font-semibold"
                      >
                        Verify & Mark Paid
                      </button>
                      <button
                        type="button"
                        onClick={() => void verifyPayout(id, 'rejected')}
                        className="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 text-xs font-semibold"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Wallets, Commission Config, Paymob Payments & Refunds */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="text-base font-bold text-[#173D6A]">Teacher Wallets Verification</h3>
            {wallets.map((w) => (
              <div key={String(w.id)} className="p-3 rounded-xl bg-[#F5F7FA] flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold text-[#173D6A]">{String(w.teacher_name)}</p>
                  <p className="font-mono-num text-slate-600">
                    {String(w.provider)} · {String(w.wallet_number)} ({String(w.account_holder)})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={w.verification_status === 'verified' ? 'success' : 'warning'} label={String(w.verification_status).toUpperCase()} />
                  {w.verification_status !== 'verified' && (
                    <button
                      type="button"
                      onClick={() =>
                        void apiFetch(`/api/admin/finance/wallets/${String(w.teacher_id)}/verify`, {
                          method: 'PATCH',
                          body: JSON.stringify({ verificationStatus: 'verified' }),
                        }).then(loadAllAdmin)
                      }
                      className="px-2.5 py-1 rounded-lg bg-[#269B69] text-white font-semibold"
                    >
                      Verify
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <h3 className="text-base font-bold text-[#173D6A]">Commission & Fee Policy (Prospective Only)</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Commission %</label>
                <input
                  type="number"
                  step="0.5"
                  value={finConfigDraft.commissionRatePct}
                  onChange={(e) => setFinConfigDraft({ ...finConfigDraft, commissionRatePct: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Gateway Fee %</label>
                <input
                  type="number"
                  step="0.1"
                  value={finConfigDraft.processingFeePct}
                  onChange={(e) => setFinConfigDraft({ ...finConfigDraft, processingFeePct: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Min Payout Threshold (EGP)</label>
                <input
                  type="number"
                  value={finConfigDraft.minPayoutThreshold}
                  onChange={(e) => setFinConfigDraft({ ...finConfigDraft, minPayoutThreshold: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Holding Hours</label>
                <input
                  type="number"
                  value={finConfigDraft.holdingPeriodHours}
                  onChange={(e) => setFinConfigDraft({ ...finConfigDraft, holdingPeriodHours: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono-num"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void apiFetch('/api/admin/finance/config', {
                  method: 'PATCH',
                  body: JSON.stringify(finConfigDraft),
                }).then(() => {
                  flash('ok', 'Financial policy updated prospectively.');
                  loadAllAdmin();
                })
              }
              className="px-4 py-2 rounded-lg bg-[#173D6A] text-white text-xs font-semibold"
            >
              Save Financial Config
            </button>
          </div>
        </div>

        {/* Refunds Queue */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
          <h3 className="text-base font-bold text-[#173D6A]">Student Refunds Queue ({refunds.length})</h3>
          {refunds.map((r) => (
            <div key={String(r.id)} className="p-3 rounded-xl bg-[#F5F7FA] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-[#173D6A]">
                  {String(r.refund_ref)} · {String(r.student_name)} · {Number(r.requested_amount).toFixed(2)} EGP
                </p>
                <p className="text-slate-600">{String(r.reason)}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusText status={r.status === 'executed' ? 'success' : 'warning'} label={String(r.status).toUpperCase()} />
                {r.status === 'pending' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void apiFetch(`/api/admin/finance/refunds/${String(r.id)}/process`, {
                          method: 'POST',
                          body: JSON.stringify({ decision: 'executed' }),
                        }).then(loadAllAdmin)
                      }
                      className="px-3 py-1 rounded-lg bg-[#269B69] text-white font-semibold"
                    >
                      Approve & Reverse
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void apiFetch(`/api/admin/finance/refunds/${String(r.id)}/process`, {
                          method: 'POST',
                          body: JSON.stringify({ decision: 'rejected' }),
                        }).then(loadAllAdmin)
                      }
                      className="px-3 py-1 rounded-lg border border-red-300 text-red-700 font-semibold"
                    >
                      Reject
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Paymob Transactions & Ledger */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto space-y-3">
          <h3 className="text-base font-bold text-[#173D6A]">Paymob Student Payments & Teacher Ledger ({payments.length} tx / {ledger.length} ledger)</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-start">Paymob Tx</th>
                <th className="py-2 text-start">Booking</th>
                <th className="py-2 text-start">Student</th>
                <th className="py-2 text-start">Teacher</th>
                <th className="py-2 text-start">Method</th>
                <th className="py-2 text-end">Amount</th>
                <th className="py-2 text-start ps-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={String(p.id)} className="border-b border-slate-100">
                  <td className="py-2 font-mono-num">{String(p.paymob_tx_id || p.paymob_order_id)}</td>
                  <td className="py-2 font-mono-num">{String(p.booking_ref)}</td>
                  <td className="py-2">{String(p.student_name)}</td>
                  <td className="py-2">{String(p.teacher_name)}</td>
                  <td className="py-2 uppercase">{String(p.payment_method)}</td>
                  <td className="py-2 text-end font-mono-num font-bold">{Number(p.gross_amount).toFixed(2)} EGP</td>
                  <td className="py-2 ps-3 uppercase font-semibold">{String(p.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#173D6A] flex flex-col lg:flex-row">
      {/* Admin Dark Navy Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#173D6A] text-white z-30">
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <NexoraLogo light />
        </div>
        <div className="px-5 py-3 border-b border-white/10">
          <p className="text-[11px] uppercase tracking-wider text-blue-200">Control Center</p>
          <p className="text-sm font-semibold truncate mt-0.5">{user.fullName}</p>
          <p className="text-xs text-[#269B69] font-semibold mt-0.5">{user.subRole || 'Admin'}</p>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setTab(n.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === n.id ? 'bg-[#3185D8] text-white' : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              {n.icon}
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full py-2 rounded-xl border border-white/20 text-xs font-semibold text-white hover:bg-white/10"
          >
            View Public Site
          </button>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full py-2 rounded-xl text-xs font-semibold text-red-200 hover:bg-red-500/20 flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 h-14 bg-[#173D6A] text-white px-4 flex items-center justify-between">
        <NexoraLogo light />
        <button
          type="button"
          onClick={() => setMobileMenu(!mobileMenu)}
          className="p-2 rounded-lg border border-white/20"
          aria-label="Toggle admin menu"
        >
          {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>
      {mobileMenu && (
        <div className="lg:hidden bg-[#173D6A] text-white px-4 py-3 space-y-1">
          {navItems.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => {
                setTab(n.id);
                setMobileMenu(false);
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold ${
                tab === n.id ? 'bg-[#3185D8]' : ''
              }`}
            >
              {n.icon}
              <span>{n.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 lg:ps-64 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
        {notice && (
          <div
            role="alert"
            className={`mb-5 px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              notice.type === 'ok'
                ? 'bg-[#269B69]/10 text-[#269B69] border border-[#269B69]/30'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{notice.text}</span>
          </div>
        )}

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#3185D8]">NEXORA Operations & Financial Intelligence</p>
                <h1 className="text-2xl font-bold text-[#173D6A] mt-1">Administrative Overview</h1>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab('users')}
                  className="px-4 py-2 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold"
                >
                  Pending Teachers: {counts.pendingTeachers ?? 0}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('finance')}
                  className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-bold"
                >
                  Weekly Settlements
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Students', val: counts.students ?? 0 },
                { label: 'Teachers', val: counts.teachers ?? 0 },
                { label: 'Parents', val: counts.parents ?? 0 },
                { label: 'Bookings', val: counts.bookings ?? 0 },
                { label: 'Student Payments', val: `${Number(payStats.totalStudentPayments || 0).toFixed(0)} EGP` },
                { label: 'Commission Earned', val: `${Number(ledgerStats.totalCommission || 0).toFixed(0)} EGP` },
                { label: 'Available Balances', val: `${Number(ledgerStats.availableTeacherBalances || 0).toFixed(0)} EGP` },
                { label: 'Open Support Tickets', val: counts.openTickets ?? 0 },
              ].map((k) => (
                <div key={k.label} className="bg-white rounded-2xl border border-slate-200 p-4">
                  <p className="text-xs text-slate-500">{k.label}</p>
                  <p className="text-2xl font-bold text-[#173D6A] font-mono-num mt-1">{k.val}</p>
                </div>
              ))}
            </div>

            {/* Balance Allocation SVG Chart + Audit Feed */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h2 className="text-base font-bold text-[#173D6A] mb-4">Platform Ledger Distribution (EGP)</h2>
                {(() => {
                  const bars = [
                    { label: 'Commission', val: Number(ledgerStats.totalCommission || 0), color: '#173D6A' },
                    { label: 'Pending', val: Number(ledgerStats.pendingTeacherBalances || 0), color: '#D97706' },
                    { label: 'Available', val: Number(ledgerStats.availableTeacherBalances || 0), color: '#269B69' },
                    { label: 'In Settlement', val: Number(ledgerStats.inSettlementBalances || 0), color: '#3185D8' },
                    { label: 'Paid', val: Number(ledgerStats.paidTeacherBalances || 0), color: '#0F766E' },
                  ];
                  const maxVal = Math.max(100, ...bars.map((b) => b.val));
                  return (
                    <svg viewBox="0 0 420 180" className="w-full h-44" role="img" aria-label="Financial ledger distribution chart">
                      {bars.map((b, i) => {
                        const h = Math.max(8, Math.round((b.val / maxVal) * 120));
                        const x = 18 + i * 80;
                        return (
                          <g key={b.label}>
                            <rect x={x} y={140 - h} width={48} height={h} rx={6} fill={b.color} />
                            <text x={x + 24} y={132 - h} textAnchor="middle" fontSize="10" fill="#173D6A" fontWeight="bold">
                              {b.val.toFixed(0)}
                            </text>
                            <text x={x + 24} y={160} textAnchor="middle" fontSize="10" fill="#475569">
                              {b.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  );
                })()}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h2 className="text-base font-bold text-[#173D6A] mb-3">Recent Immutable Audit Trail</h2>
                <div className="space-y-2 max-h-52 overflow-y-auto text-xs">
                  {recentAudit.map((a) => (
                    <div key={String(a.id)} className="p-2.5 rounded-lg bg-[#F5F7FA] flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#173D6A]">{String(a.action)}</p>
                        <p className="text-slate-500">
                          {String(a.actor_name)} ({String(a.actor_role)}) · {String(a.entity_type)} #{String(a.entity_id)}
                        </p>
                      </div>
                      <span className="font-mono-num text-[10px] text-slate-400">{String(a.integrity_hash).slice(0, 10)}…</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* USERS & VERIFICATION */}
        {tab === 'users' && (
          <div className="space-y-6">
            {/* Teacher Verification Queue */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#173D6A]">Teacher Verification & Rate Governance</h2>
              <div className="space-y-3">
                {usersData.users
                  .filter((u) => u.role === 'teacher')
                  .map((t) => {
                    const tid = Number(t.id);
                    const vr = verifyRates[tid] || {
                      min: Number(t.minRateLimit || 100),
                      max: Number(t.maxRateLimit || 1500),
                      notes: '',
                    };
                    return (
                      <div key={tid} className="p-4 rounded-xl border border-slate-200 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-[#173D6A]">
                              {String(t.fullName)} · {String(t.email)}
                            </p>
                            <p className="text-xs text-slate-600">
                              {String(t.qualifications || 'Credentials submitted')} · {Number(t.experienceYears || 0)} yrs · Rate:{' '}
                              {Number(t.individualRate || 0)} EGP
                            </p>
                          </div>
                          <StatusText
                            status={t.verificationStatus === 'approved' ? 'success' : 'warning'}
                            label={String(t.verificationStatus || 'pending').toUpperCase()}
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2 bg-[#F5F7FA] p-3 rounded-lg text-xs">
                          <label className="flex items-center gap-1">
                            <span>Min EGP</span>
                            <input
                              type="number"
                              value={vr.min}
                              onChange={(e) => setVerifyRates({ ...verifyRates, [tid]: { ...vr, min: Number(e.target.value) } })}
                              className="w-20 px-2 py-1 rounded border border-slate-200 bg-white font-mono-num"
                            />
                          </label>
                          <label className="flex items-center gap-1">
                            <span>Max EGP</span>
                            <input
                              type="number"
                              value={vr.max}
                              onChange={(e) => setVerifyRates({ ...verifyRates, [tid]: { ...vr, max: Number(e.target.value) } })}
                              className="w-20 px-2 py-1 rounded border border-slate-200 bg-white font-mono-num"
                            />
                          </label>
                          <input
                            type="text"
                            placeholder="Officer verification notes"
                            value={vr.notes}
                            onChange={(e) => setVerifyRates({ ...verifyRates, [tid]: { ...vr, notes: e.target.value } })}
                            className="flex-1 min-w-[160px] px-2.5 py-1 rounded border border-slate-200 bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => void verifyTeacher(tid, 'approved')}
                            className="px-3 py-1.5 rounded-lg bg-[#269B69] text-white font-semibold"
                          >
                            Approve Teacher
                          </button>
                          <button
                            type="button"
                            onClick={() => void verifyTeacher(tid, 'docs_requested')}
                            className="px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 font-semibold"
                          >
                            Request Docs
                          </button>
                          <button
                            type="button"
                            onClick={() => void verifyTeacher(tid, 'rejected')}
                            className="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 font-semibold"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Create Admin RBAC Staff */}
            <form onSubmit={createStaffUser} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h3 className="text-base font-bold text-[#173D6A]">Provision Admin Staff / Financial Separation Role</h3>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={newStaff.fullName}
                  onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  type="email"
                  required
                  placeholder="Staff Email"
                  value={newStaff.email}
                  onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min 8)"
                  value={newStaff.password}
                  onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <select
                  value={newStaff.subRole}
                  onChange={(e) => setNewStaff({ ...newStaff, subRole: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
                >
                  {ADMIN_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-semibold">
                  Create Staff Account
                </button>
              </div>
            </form>

            {/* All Users Table */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto">
              <h3 className="text-base font-bold text-[#173D6A] mb-3">All Platform Accounts ({usersData.users.length})</h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start">Name</th>
                    <th className="py-2 text-start">Email</th>
                    <th className="py-2 text-start">Role</th>
                    <th className="py-2 text-start">Code / Sub-Role</th>
                    <th className="py-2 text-start">Status</th>
                    <th className="py-2 text-end">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {usersData.users.map((u) => (
                    <tr key={String(u.id)} className="border-b border-slate-100">
                      <td className="py-2 font-semibold text-[#173D6A]">{String(u.fullName)}</td>
                      <td className="py-2">{String(u.email)}</td>
                      <td className="py-2 uppercase">{String(u.role)}</td>
                      <td className="py-2 font-mono-num">{String(u.studentCode || u.subRole || '—')}</td>
                      <td className="py-2 uppercase">{String(u.status)}</td>
                      <td className="py-2 text-end">
                        <button
                          type="button"
                          onClick={() => void toggleUserStatus(Number(u.id), u.status === 'suspended' ? 'active' : 'suspended')}
                          className="text-xs font-semibold text-[#3185D8] hover:underline"
                        >
                          {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ACADEMICS & OPERATIONS */}
        {tab === 'academics' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#173D6A]">Subjects & Curriculum Management</h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void apiFetch('/api/admin/subjects', { method: 'POST', body: JSON.stringify(newSubject) }).then(() => {
                    setNewSubject({ nameEn: '', nameAr: '', category: 'Core' });
                    flash('ok', 'Subject added.');
                    loadAllAdmin();
                  });
                }}
                className="grid grid-cols-1 sm:grid-cols-4 gap-3"
              >
                <input
                  type="text"
                  required
                  placeholder="English Name"
                  value={newSubject.nameEn}
                  onChange={(e) => setNewSubject({ ...newSubject, nameEn: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Arabic Name"
                  value={newSubject.nameAr}
                  onChange={(e) => setNewSubject({ ...newSubject, nameAr: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  placeholder="Category"
                  value={newSubject.category}
                  onChange={(e) => setNewSubject({ ...newSubject, category: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#173D6A] text-white text-xs font-semibold">
                  Add Subject
                </button>
              </form>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {((opsData?.subjects || []) as Array<Record<string, unknown>>).map((s) => (
                  <div key={String(s.id)} className="p-3 rounded-xl bg-[#F5F7FA]">
                    <p className="font-bold text-[#173D6A]">{String(s.name_en)}</p>
                    <p className="text-slate-500">{String(s.name_ar)}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Bookings Administration */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
              <h3 className="text-base font-bold text-[#173D6A]">Bookings & Reschedule Administration</h3>
              {((opsData?.bookings || []) as Array<Record<string, unknown>>).map((b) => {
                const bid = Number(b.id);
                const draft = rescheduleDraft[bid] || { date: String(b.lesson_date), time: String(b.start_time) };
                return (
                  <div key={bid} className="p-3.5 rounded-xl bg-[#F5F7FA] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#173D6A]">
                        {String(b.booking_ref)} · {String(b.subject_en)} ({String(b.student_name)} → {String(b.teacher_name)})
                      </p>
                      <p className="font-mono-num text-slate-600">
                        {String(b.lesson_date)} {String(b.start_time)} · {String(b.booking_status)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="date"
                        value={draft.date}
                        onChange={(e) => setRescheduleDraft({ ...rescheduleDraft, [bid]: { ...draft, date: e.target.value } })}
                        className="px-2 py-1 rounded border border-slate-200 bg-white"
                      />
                      <input
                        type="time"
                        value={draft.time}
                        onChange={(e) => setRescheduleDraft({ ...rescheduleDraft, [bid]: { ...draft, time: e.target.value } })}
                        className="px-2 py-1 rounded border border-slate-200 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void apiFetch(`/api/admin/bookings/${bid}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ lessonDate: draft.date, startTime: draft.time }),
                          }).then(() => {
                            flash('ok', 'Booking rescheduled & WhatsApp alert sent.');
                            loadAllAdmin();
                          })
                        }
                        className="px-2.5 py-1 rounded bg-[#3185D8] text-white font-semibold"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void apiFetch(`/api/admin/bookings/${bid}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ bookingStatus: 'cancelled' }),
                          }).then(loadAllAdmin)
                        }
                        className="px-2.5 py-1 rounded border border-red-300 text-red-700 font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Support Tickets */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
              <h3 className="text-base font-bold text-[#173D6A]">Support Tickets</h3>
              {((opsData?.tickets || []) as Array<Record<string, unknown>>).map((t) => {
                const tid = Number(t.id);
                const td = ticketDraft[tid] || { status: String(t.status), resolution: String(t.resolution || '') };
                return (
                  <div key={tid} className="p-3 rounded-xl bg-[#F5F7FA] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#173D6A]">
                        {String(t.ticket_ref)} · {String(t.subject)} ({String(t.user_name)})
                      </p>
                      <p className="text-slate-600">{String(t.description)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Resolution note"
                        value={td.resolution}
                        onChange={(e) => setTicketDraft({ ...ticketDraft, [tid]: { ...td, resolution: e.target.value } })}
                        className="px-2.5 py-1 rounded border border-slate-200 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void apiFetch(`/api/admin/support/${tid}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'resolved', resolution: td.resolution || 'Resolved by Support' }),
                          }).then(loadAllAdmin)
                        }
                        className="px-3 py-1 rounded bg-[#269B69] text-white font-semibold"
                      >
                        Resolve
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* VISUAL CMS, FEATURE FLAGS & MEDIA LIBRARY */}
        {tab === 'cms' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#173D6A]">Visual CMS & Page Builder</h2>
                  <p className="text-xs text-slate-500">
                    Reorder sections, edit bilingual EN/AR copy, preview Desktop/Mobile & LTR/RTL, save drafts, publish, or restore versions.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(['public_website', 'student_app', 'teacher_app', 'parent_app'] as const).map((tgt) => (
                    <button
                      key={tgt}
                      type="button"
                      onClick={() => setCmsTarget(tgt)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        cmsTarget === tgt ? 'bg-[#173D6A] text-white' : 'bg-[#F5F7FA] text-slate-700'
                      }`}
                    >
                      {tgt.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                {/* Editor Controls */}
                <div className="xl:col-span-6 space-y-3 max-h-[540px] overflow-y-auto pe-1">
                  {cmsSections.map((sec, idx) => (
                    <div key={String(sec.id)} className="p-4 rounded-xl border border-slate-200 bg-[#F5F7FA] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase text-[#173D6A]">
                          #{idx + 1} · {String(sec.type)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <label className="text-[11px] flex items-center gap-1 me-2">
                            <input
                              type="checkbox"
                              checked={Boolean(sec.visible)}
                              onChange={(e) => updateSectionField(idx, 'visible', e.target.checked)}
                            />
                            Visible
                          </label>
                          <button
                            type="button"
                            onClick={() => moveSection(idx, -1)}
                            className="p-1 rounded border border-slate-200 bg-white"
                            aria-label="Move section up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSection(idx, 1)}
                            className="p-1 rounded border border-slate-200 bg-white"
                            aria-label="Move section down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <input
                          type="text"
                          value={String(sec.titleEn || '')}
                          onChange={(e) => updateSectionField(idx, 'titleEn', e.target.value)}
                          placeholder="English Title"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                        <input
                          type="text"
                          dir="rtl"
                          value={String(sec.titleAr || '')}
                          onChange={(e) => updateSectionField(idx, 'titleAr', e.target.value)}
                          placeholder="Arabic Title"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                        <input
                          type="text"
                          value={String(sec.subtitleEn || '')}
                          onChange={(e) => updateSectionField(idx, 'subtitleEn', e.target.value)}
                          placeholder="English Subtitle"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                        <input
                          type="text"
                          dir="rtl"
                          value={String(sec.subtitleAr || '')}
                          onChange={(e) => updateSectionField(idx, 'subtitleAr', e.target.value)}
                          placeholder="Arabic Subtitle"
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => void saveCmsDraft()}
                      className="px-4 py-2 rounded-xl border border-[#173D6A] text-[#173D6A] text-xs font-semibold"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => void publishCms()}
                      className="px-4 py-2 rounded-xl bg-[#269B69] text-white text-xs font-semibold"
                    >
                      Publish Changes Live
                    </button>
                  </div>
                </div>

                {/* Live Preview Frame */}
                <div className="xl:col-span-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F5F7FA] p-2.5 rounded-xl">
                    <span className="text-xs font-bold text-[#173D6A] inline-flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5" /> Live CMS Preview
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('desktop')}
                        className={`px-2.5 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 ${
                          previewDevice === 'desktop' ? 'bg-[#173D6A] text-white' : 'bg-white text-slate-600'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" /> Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewDevice('mobile')}
                        className={`px-2.5 py-1 rounded text-xs font-semibold inline-flex items-center gap-1 ${
                          previewDevice === 'mobile' ? 'bg-[#173D6A] text-white' : 'bg-white text-slate-600'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" /> Mobile (390px)
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewLang(previewLang === 'en' ? 'ar' : 'en')}
                        className="px-2.5 py-1 rounded bg-white border border-slate-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Globe className="w-3.5 h-3.5" /> {previewLang.toUpperCase()}
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-100 p-4 rounded-xl flex justify-center overflow-x-auto">
                    <div
                      dir={previewLang === 'ar' ? 'rtl' : 'ltr'}
                      className={`bg-white rounded-xl border border-slate-200 p-4 space-y-3 transition-all ${
                        previewDevice === 'mobile' ? 'w-[340px]' : 'w-full'
                      }`}
                    >
                      {cmsSections
                        .filter((s) => Boolean(s.visible))
                        .map((s) => (
                          <div key={String(s.id)} className="p-3 rounded-lg bg-[#F5F7FA] border border-slate-200">
                            <p className="text-[10px] font-bold uppercase text-[#3185D8]">{String(s.type)}</p>
                            <p className="text-sm font-bold text-[#173D6A]">
                              {previewLang === 'ar' ? String(s.titleAr || '') : String(s.titleEn || '')}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {previewLang === 'ar' ? String(s.subtitleAr || '') : String(s.subtitleEn || '')}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Version History */}
              <div className="pt-4 border-t border-slate-100">
                <h3 className="text-sm font-bold text-[#173D6A] mb-2">Version History & One-Click Restore</h3>
                <div className="flex flex-wrap gap-2">
                  {((cmsData?.versions || []) as Array<Record<string, unknown>>).slice(0, 8).map((v) => (
                    <button
                      key={String(v.id)}
                      type="button"
                      onClick={() => void restoreCmsVersion(Number(v.id))}
                      className="px-3 py-1.5 rounded-lg bg-[#F5F7FA] border border-slate-200 text-xs font-semibold hover:border-[#3185D8]"
                    >
                      v{String(v.version)} · {String(v.note)} (Restore)
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Feature Flags */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
              <h3 className="text-base font-bold text-[#173D6A] flex items-center gap-2">
                <Flag className="w-4 h-4 text-[#3185D8]" /> Module Feature Flags (14 Modules)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {((cmsData?.flags || []) as Array<Record<string, unknown>>).map((f) => (
                  <div key={String(f.key)} className="p-3 rounded-xl bg-[#F5F7FA] flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-[#173D6A]">{String(f.label_en)}</p>
                      <p className="font-mono-num text-slate-400">{String(f.key)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void apiFetch(`/api/admin/feature-flags/${String(f.key)}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ enabled: !Boolean(f.enabled) }),
                        }).then(loadAllAdmin)
                      }
                      className={`px-3 py-1 rounded-lg font-semibold ${
                        f.enabled ? 'bg-[#269B69] text-white' : 'bg-slate-300 text-slate-700'
                      }`}
                    >
                      {f.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Media Library + Settings */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                <h3 className="text-base font-bold text-[#173D6A] flex items-center gap-2">
                  <ImageIcon className="w-4 h-4 text-[#3185D8]" /> Media Library (Reference Protected)
                </h3>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void apiFetch('/api/admin/media', { method: 'POST', body: JSON.stringify(newMedia) }).then(() => {
                      setNewMedia({ title: '', category: 'banner', url: '' });
                      loadAllAdmin();
                    });
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    required
                    placeholder="Title"
                    value={newMedia.title}
                    onChange={(e) => setNewMedia({ ...newMedia, title: e.target.value })}
                    className="w-1/3 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="URL"
                    value={newMedia.url}
                    onChange={(e) => setNewMedia({ ...newMedia, url: e.target.value })}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#173D6A] text-white text-xs font-semibold">
                    Add
                  </button>
                </form>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {((cmsData?.media || []) as Array<Record<string, unknown>>).map((m) => (
                    <div key={String(m.id)} className="p-2.5 rounded-lg bg-[#F5F7FA] flex items-center justify-between text-xs">
                      <div className="truncate">
                        <p className="font-semibold text-[#173D6A]">{String(m.title)}</p>
                        <p className="text-[10px] text-slate-500">{String(m.referenced_by || 'Unreferenced')}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void apiFetch(`/api/admin/media/${String(m.id)}`, { method: 'DELETE' })
                            .then(() => {
                              flash('ok', 'Media deleted.');
                              loadAllAdmin();
                            })
                            .catch((err) => flash('err', err instanceof Error ? err.message : 'Cannot delete referenced asset.'))
                        }
                        className="text-red-700 font-semibold"
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                <h3 className="text-base font-bold text-[#173D6A] flex items-center gap-2">
                  <Settings className="w-4 h-4 text-[#3185D8]" /> General Platform Settings
                </h3>
                <div className="space-y-2 text-xs">
                  <input
                    type="text"
                    value={String(settingsDraft.platformName || 'NEXORA')}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, platformName: e.target.value })}
                    placeholder="Platform Name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                  <input
                    type="text"
                    value={String(settingsDraft.supportEmail || 'support@nexora.edu')}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, supportEmail: e.target.value })}
                    placeholder="Support Email"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                  <input
                    type="text"
                    value={String(settingsDraft.supportPhone || '')}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, supportPhone: e.target.value })}
                    placeholder="Support Phone"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void apiFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify(settingsDraft) }).then(() =>
                        flash('ok', 'General platform settings saved.')
                      )
                    }
                    className="px-4 py-2 rounded-lg bg-[#173D6A] text-white font-semibold"
                  >
                    Save Settings
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* FINANCE & SETTLEMENTS */}
        {tab === 'finance' && renderFinance()}

        {/* ROLES & AUDIT LOGS */}
        {tab === 'roles_audit' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
              <h2 className="text-lg font-bold text-[#173D6A]">15 Administrative RBAC Roles & Permissions</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {((cmsData?.roles || []) as Array<Record<string, unknown>>).map((r) => (
                  <div key={String(r.id)} className="p-3.5 rounded-xl bg-[#F5F7FA] border border-slate-200">
                    <p className="font-bold text-[#173D6A]">{String(r.name)}</p>
                    <p className="text-slate-500 mt-0.5">{String(r.description)}</p>
                    <p className="font-mono-num text-[10px] text-[#3185D8] mt-1.5 break-all">{String(r.permissions_json)}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto">
              <h3 className="text-base font-bold text-[#173D6A] mb-3 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#269B69]" /> Immutable Cryptographic Audit Log ({auditLogs.length})
              </h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start">Time</th>
                    <th className="py-2 text-start">Actor</th>
                    <th className="py-2 text-start">Action</th>
                    <th className="py-2 text-start">Target</th>
                    <th className="py-2 text-start">Details</th>
                    <th className="py-2 text-start">SHA-256 Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={String(l.id)} className="border-b border-slate-100">
                      <td className="py-2 font-mono-num text-[11px]">{String(l.created_at).slice(0, 19)}</td>
                      <td className="py-2">
                        {String(l.actor_name)} ({String(l.actor_role)})
                      </td>
                      <td className="py-2 font-bold text-[#173D6A]">{String(l.action)}</td>
                      <td className="py-2 font-mono-num">
                        {String(l.entity_type)}:{String(l.entity_id)}
                      </td>
                      <td className="py-2 text-slate-600">{String(l.new_value || l.reason || '—')}</td>
                      <td className="py-2 font-mono-num text-[10px] text-slate-400">{String(l.integrity_hash).slice(0, 14)}…</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* WHATSAPP AI CONTROL CENTER */}
        {tab === 'whatsapp' && (
          <div className="space-y-6">
            {(() => {
              const cfg = (waData?.config || {}) as Record<string, unknown>;
              const templates = (waData?.templates || []) as Array<Record<string, unknown>>;
              const kb = (waData?.kb || []) as Array<Record<string, unknown>>;
              const messages = (waData?.messages || []) as Array<Record<string, unknown>>;
              const reminders = (waData?.reminders || []) as Array<Record<string, unknown>>;

              const toggleCfg = (field: string, current: unknown) =>
                void apiFetch('/api/admin/whatsapp/config', {
                  method: 'PATCH',
                  body: JSON.stringify({ [field]: !Boolean(current) }),
                }).then(loadAllAdmin);

              return (
                <>
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-bold text-[#173D6A]">NEXORA Official WhatsApp Cloud API & Gemini AI Center</h2>
                        <p className="text-xs text-slate-600">
                          Manage automated lesson reminders (24h, 60m, daily summary), templates, knowledge base, and test AI responses.
                        </p>
                      </div>
                      <StatusText status="info" label="META GRAPH API + GEMINI" />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
                      {[
                        { key: 'aiEnabled', db: 'ai_enabled', label: 'AI Assistant' },
                        { key: 'autoBooking', db: 'auto_booking', label: 'Booking Alerts' },
                        { key: 'autoDailySummary', db: 'auto_daily_summary', label: 'Daily Summary' },
                        { key: 'auto24h', db: 'auto_24h', label: '24h Reminder' },
                        { key: 'auto60m', db: 'auto_60m', label: '60m Reminder' },
                        { key: 'autoCancel', db: 'auto_cancel', label: 'Cancel Alert' },
                        { key: 'autoReschedule', db: 'auto_reschedule', label: 'Reschedule' },
                      ].map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => toggleCfg(t.key, cfg[t.db])}
                          className={`p-2.5 rounded-xl border text-center font-semibold ${
                            cfg[t.db]
                              ? 'bg-[#269B69]/10 border-[#269B69] text-[#269B69]'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          <p>{t.label}</p>
                          <p className="text-[10px] mt-0.5">{cfg[t.db] ? 'ENABLED' : 'OFF'}</p>
                        </button>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-700">AI System Prompt & Guardrails</label>
                      <textarea
                        rows={2}
                        value={waPromptDraft}
                        onChange={(e) => setWaPromptDraft(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void apiFetch('/api/admin/whatsapp/config', {
                            method: 'PATCH',
                            body: JSON.stringify({ systemPrompt: waPromptDraft }),
                          }).then(() => flash('ok', 'AI system prompt updated.'))
                        }
                        className="px-4 py-2 rounded-lg bg-[#173D6A] text-white text-xs font-semibold"
                      >
                        Save System Prompt
                      </button>
                    </div>
                  </div>

                  {/* Live Gemini WhatsApp Inbound Simulator */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                    <h3 className="text-base font-bold text-[#173D6A]">Test Inbound WhatsApp AI Query (Gemini)</h3>
                    <form onSubmit={simulateWhatsApp} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={waSim.phone}
                        onChange={(e) => setWaSim({ ...waSim, phone: e.target.value })}
                        placeholder="+201011223344 (Sara Student)"
                        className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono-num"
                      />
                      <input
                        type="text"
                        required
                        value={waSim.message}
                        onChange={(e) => setWaSim({ ...waSim, message: e.target.value })}
                        placeholder="Ask about schedule, homework, or policies..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={waSimBusy}
                        className="px-4 py-2 rounded-xl bg-[#3185D8] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{waSimBusy ? 'Processing…' : 'Simulate Inbound'}</span>
                      </button>
                    </form>
                    {waSimReply && (
                      <div className="p-4 rounded-xl bg-[#F5F7FA] border border-slate-200 text-xs space-y-1">
                        <p className="font-bold text-[#173D6A]">
                          AI Reply ({String(waSimReply.escalated ? 'ESCALATED TO STAFF' : 'ANSWERED')})
                        </p>
                        <p className="text-slate-700 whitespace-pre-wrap">{String(waSimReply.reply)}</p>
                      </div>
                    )}
                  </div>

                  {/* Templates & Knowledge Base */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 max-h-[420px] overflow-y-auto">
                      <h3 className="text-base font-bold text-[#173D6A]">Bilingual WhatsApp Templates</h3>
                      {templates.map((tpl) => (
                        <div key={String(tpl.id)} className="p-3 rounded-xl bg-[#F5F7FA] text-xs space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold font-mono-num text-[#173D6A]">{String(tpl.template_key)}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void apiFetch(`/api/admin/whatsapp/templates/${String(tpl.id)}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({ enabled: !Boolean(tpl.enabled) }),
                                }).then(loadAllAdmin)
                              }
                              className={`px-2 py-0.5 rounded font-semibold ${
                                tpl.enabled ? 'bg-[#269B69] text-white' : 'bg-slate-300 text-slate-700'
                              }`}
                            >
                              {tpl.enabled ? 'Active' : 'Disabled'}
                            </button>
                          </div>
                          <p className="text-slate-600">{String(tpl.body_en)}</p>
                          <p className="text-slate-600" dir="rtl">
                            {String(tpl.body_ar)}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                      <h3 className="text-base font-bold text-[#173D6A]">AI Knowledge Base</h3>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void apiFetch('/api/admin/whatsapp/kb', { method: 'POST', body: JSON.stringify(waKbForm) }).then(() => {
                            setWaKbForm({ category: 'Policy', titleEn: '', titleAr: '', contentEn: '', contentAr: '' });
                            loadAllAdmin();
                          });
                        }}
                        className="space-y-2 text-xs"
                      >
                        <input
                          type="text"
                          required
                          placeholder="KB Title (EN)"
                          value={waKbForm.titleEn}
                          onChange={(e) => setWaKbForm({ ...waKbForm, titleEn: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                        />
                        <textarea
                          required
                          rows={2}
                          placeholder="Policy / FAQ content (EN)"
                          value={waKbForm.contentEn}
                          onChange={(e) => setWaKbForm({ ...waKbForm, contentEn: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                        />
                        <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#173D6A] text-white font-semibold">
                          Add KB Article
                        </button>
                      </form>
                      <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
                        {kb.map((k) => (
                          <div key={String(k.id)} className="p-2.5 rounded-lg bg-[#F5F7FA] flex items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-[#173D6A]">{String(k.title_en)}</p>
                              <p className="text-slate-600">{String(k.content_en)}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void apiFetch(`/api/admin/whatsapp/kb/${String(k.id)}`, { method: 'DELETE' }).then(loadAllAdmin)}
                              className="text-red-700 font-semibold"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Delivery Logs & Scheduled Reminders */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-6 overflow-x-auto space-y-3">
                    <h3 className="text-base font-bold text-[#173D6A]">
                      WhatsApp Message Logs ({messages.length}) & Scheduled Reminders ({reminders.length})
                    </h3>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 text-start">Dir</th>
                          <th className="py-2 text-start">Phone</th>
                          <th className="py-2 text-start">Template</th>
                          <th className="py-2 text-start">Body</th>
                          <th className="py-2 text-start">Status</th>
                          <th className="py-2 text-end">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {messages.slice(0, 15).map((m) => (
                          <tr key={String(m.id)} className="border-b border-slate-100">
                            <td className="py-2 uppercase font-semibold">{String(m.direction)}</td>
                            <td className="py-2 font-mono-num">{String(m.phone)}</td>
                            <td className="py-2 font-mono-num">{String(m.template_key || '—')}</td>
                            <td className="py-2 max-w-xs truncate">{String(m.body)}</td>
                            <td className="py-2 uppercase font-semibold">{String(m.status)}</td>
                            <td className="py-2 text-end">
                              {m.direction === 'outbound' && (
                                <button
                                  type="button"
                                  onClick={() => void apiFetch(`/api/admin/whatsapp/retry/${String(m.id)}`, { method: 'POST' }).then(loadAllAdmin)}
                                  className="text-[#3185D8] font-semibold hover:underline"
                                >
                                  Retry
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </main>
    </div>
  );
}
