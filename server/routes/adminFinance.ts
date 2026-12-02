import { Router } from 'express';
import { db, hashPassword, verifyPassword, writeAuditLog } from '../db.ts';
import {
  createSession,
  setSessionCookie,
  requireAuth,
  requireRole,
  requireAdminPermission,
  type AuthedRequest,
} from '../auth.ts';
import { buildSettlementBatchSummary, validatePayoutStateTransition, type LedgerEntryInput } from '../../src/lib/domain.ts';
import { dispatchWhatsAppMessage, handleWhatsAppAiQuery, triggerBookingWhatsAppNotifications } from '../whatsappAi.ts';

export const adminFinanceRouter = Router();

// ==================== SECURE ADMIN AUTHENTICATION (/secure-control) ====================

adminFinanceRouter.get('/api/admin/status', (_req, res) => {
  const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
  const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    needsFirstRunSetup: adminCount === 0 && !envPasscodeConfigured,
    envPasscodeConfigured,
  });
});

adminFinanceRouter.post('/api/admin/bootstrap', (req, res) => {
  const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
  const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  if (adminCount > 0 || envPasscodeConfigured) {
    res.status(403).json({ error: 'Super Admin bootstrap is already completed.' });
    return;
  }

  const { fullName, email, password } = req.body as { fullName?: string; email?: string; password?: string };
  if (!fullName?.trim() || !email?.trim() || !password || password.length < 8) {
    res.status(400).json({ error: 'Full name, email, and password (min 8 chars) are required.' });
    return;
  }

  const adminId = db
    .prepare(`
      INSERT INTO users (email, phone, password_hash, role, sub_role, full_name, status, preferred_lang)
      VALUES (?, '+201000000001', ?, 'admin', 'Super Admin', ?, 'active', 'en')
    `)
    .run(email.trim().toLowerCase(), hashPassword(password), fullName.trim()).lastInsertRowid as number;

  writeAuditLog({
    actorId: adminId,
    actorName: fullName.trim(),
    actorRole: 'Super Admin',
    action: 'SUPER_ADMIN_CLAIMED',
    entityType: 'user',
    entityId: String(adminId),
  });

  const token = createSession(adminId, req.ip, req.headers['user-agent']);
  setSessionCookie(res, token);
  res.status(201).json({ ok: true, token });
});

adminFinanceRouter.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();

  if (envPasscode && password === envPasscode) {
    let superAdmin = db.prepare("SELECT id, full_name, sub_role FROM users WHERE role = 'admin' LIMIT 1").get() as
      | { id: number; full_name: string; sub_role: string | null }
      | undefined;
    if (!superAdmin) {
      const id = db
        .prepare("INSERT INTO users (email, phone, password_hash, role, sub_role, full_name, status) VALUES ('admin@nexora.edu', '+201000000001', ?, 'admin', 'Super Admin', 'NEXORA Super Admin', 'active')")
        .run(hashPassword(envPasscode)).lastInsertRowid as number;
      superAdmin = { id, full_name: 'NEXORA Super Admin', sub_role: 'Super Admin' };
    }
    const token = createSession(superAdmin.id, req.ip, req.headers['user-agent']);
    setSessionCookie(res, token);
    writeAuditLog({
      actorId: superAdmin.id,
      actorName: superAdmin.full_name,
      actorRole: superAdmin.sub_role ?? 'Super Admin',
      action: 'ADMIN_LOGIN',
      entityType: 'session',
      entityId: String(superAdmin.id),
    });
    res.json({ ok: true, token });
    return;
  }

  if (!email?.trim() || !password) {
    res.status(400).json({ error: 'Admin email and password are required.' });
    return;
  }

  const adminUser = db
    .prepare("SELECT id, email, password_hash, full_name, sub_role, status FROM users WHERE email = ? AND role = 'admin'")
    .get(email.trim().toLowerCase()) as
    | { id: number; email: string; password_hash: string; full_name: string; sub_role: string | null; status: string }
    | undefined;

  if (!adminUser || !verifyPassword(password, adminUser.password_hash)) {
    res.status(401).json({ error: 'Invalid administrative credentials.' });
    return;
  }

  const token = createSession(adminUser.id, req.ip, req.headers['user-agent']);
  setSessionCookie(res, token);
  writeAuditLog({
    actorId: adminUser.id,
    actorName: adminUser.full_name,
    actorRole: adminUser.sub_role ?? 'admin',
    action: 'ADMIN_LOGIN',
    entityType: 'session',
    entityId: String(adminUser.id),
  });
  res.json({ ok: true, token });
});

// ==================== PROTECTED ADMIN ENDPOINTS ====================

adminFinanceRouter.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const counts = {
    students: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as { c: number }).c,
    teachers: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'teacher'").get() as { c: number }).c,
    pendingTeachers: (db.prepare("SELECT COUNT(*) as c FROM teachers WHERE verification_status = 'pending'").get() as { c: number }).c,
    parents: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'parent'").get() as { c: number }).c,
    bookings: (db.prepare('SELECT COUNT(*) as c FROM bookings').get() as { c: number }).c,
    liveLessons: (db.prepare("SELECT COUNT(*) as c FROM lessons WHERE status IN ('scheduled','live')").get() as { c: number }).c,
    openTickets: (db.prepare("SELECT COUNT(*) as c FROM support_tickets WHERE status IN ('open','in_progress','reopened')").get() as { c: number }).c,
  };

  const payStats = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'success' THEN gross_amount ELSE 0 END), 0) as totalStudentPayments,
        COALESCE(SUM(CASE WHEN status = 'success' THEN processing_fee ELSE 0 END), 0) as totalProcessingFees,
        COUNT(CASE WHEN status = 'success' THEN 1 END) as successfulCount,
        COUNT(CASE WHEN status = 'failed' THEN 1 END) as failedCount,
        COUNT(CASE WHEN status = 'pending' THEN 1 END) as pendingCount
      FROM payments
    `)
    .get();

  const ledgerStats = db
    .prepare(`
      SELECT
        COALESCE(SUM(platform_commission), 0) as totalCommission,
        COALESCE(SUM(CASE WHEN balance_bucket = 'pending' THEN net_earnings ELSE 0 END), 0) as pendingTeacherBalances,
        COALESCE(SUM(CASE WHEN balance_bucket = 'available' THEN net_earnings ELSE 0 END), 0) as availableTeacherBalances,
        COALESCE(SUM(CASE WHEN balance_bucket = 'held' THEN net_earnings ELSE 0 END), 0) as heldTeacherBalances,
        COALESCE(SUM(CASE WHEN balance_bucket = 'in_settlement' THEN net_earnings ELSE 0 END), 0) as inSettlementBalances,
        COALESCE(SUM(CASE WHEN balance_bucket = 'paid' THEN net_earnings ELSE 0 END), 0) as paidTeacherBalances
      FROM teacher_earnings_ledger
    `)
    .get();

  const recentAudit = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 12').all();

  res.json({ counts, payStats, ledgerStats, recentAudit });
});

// Users & Verification
adminFinanceRouter.get('/api/admin/users', requireAuth, requireRole('admin'), (_req, res) => {
  const users = db
    .prepare(`
      SELECT u.id, u.email, u.phone, u.role, u.sub_role as subRole, u.full_name as fullName, u.status, u.created_at as createdAt,
             s.student_code as studentCode, t.verification_status as verificationStatus, t.qualifications,
             t.experience_years as experienceYears, t.verification_docs_json as docsJson,
             t.individual_rate as individualRate, t.group_rate as groupRate, t.min_rate_limit as minRateLimit, t.max_rate_limit as maxRateLimit
      FROM users u
      LEFT JOIN students s ON s.user_id = u.id
      LEFT JOIN teachers t ON t.user_id = u.id
      ORDER BY u.id DESC
    `)
    .all();

  const parentLinks = db
    .prepare(`
      SELECT pc.*, pu.full_name as parent_name, su.full_name as student_name
      FROM parent_children pc
      JOIN users pu ON pu.id = pc.parent_id
      JOIN users su ON su.id = pc.student_id
      ORDER BY pc.requested_at DESC
    `)
    .all();

  res.json({ users, parentLinks });
});

adminFinanceRouter.post('/api/admin/users', requireAuth, requireRole('admin'), requireAdminPermission('users:create'), (req: AuthedRequest, res) => {
  const { fullName, email, phone, password, role, subRole } = req.body as Record<string, string>;
  if (!fullName?.trim() || !email?.trim() || !password || password.length < 8) {
    res.status(400).json({ error: 'Name, email, and password (min 8 chars) are required.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (existing) {
    res.status(409).json({ error: 'Email already exists.' });
    return;
  }
  const userId = db
    .prepare(`
      INSERT INTO users (email, phone, password_hash, role, sub_role, full_name, status)
      VALUES (?, ?, ?, ?, ?, ?, 'active')
    `)
    .run(email.trim().toLowerCase(), phone || '', hashPassword(password), role || 'admin', subRole || null, fullName.trim())
    .lastInsertRowid as number;

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'ADMIN_CREATED_USER',
    entityType: 'user',
    entityId: String(userId),
    newValue: `${role}:${subRole || ''}:${email}`,
  });

  res.status(201).json({ ok: true, id: userId });
});

adminFinanceRouter.patch('/api/admin/users/:id/status', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const { status, subRole, reason } = req.body as { status?: string; subRole?: string; reason?: string };
  const prev = db.prepare('SELECT status, sub_role FROM users WHERE id = ?').get(targetId) as { status: string; sub_role: string | null } | undefined;
  if (!prev) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (status && ['active', 'pending', 'suspended'].includes(status)) {
    db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, targetId);
  }
  if (subRole !== undefined) {
    db.prepare('UPDATE users SET sub_role = ? WHERE id = ?').run(subRole, targetId);
  }
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'USER_STATUS_CHANGED',
    entityType: 'user',
    entityId: String(targetId),
    previousValue: `${prev.status}:${prev.sub_role ?? ''}`,
    newValue: `${status ?? prev.status}:${subRole ?? prev.sub_role ?? ''}`,
    reason: reason ?? '',
  });
  res.json({ ok: true });
});

adminFinanceRouter.post('/api/admin/teachers/:id/verify', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const tid = Number(req.params.id);
  const { decision, notes, minRateLimit, maxRateLimit } = req.body as {
    decision?: 'approved' | 'rejected' | 'docs_requested';
    notes?: string;
    minRateLimit?: number;
    maxRateLimit?: number;
  };
  if (!decision || !['approved', 'rejected', 'docs_requested'].includes(decision)) {
    res.status(400).json({ error: 'Valid verification decision is required.' });
    return;
  }

  db.prepare(`
    UPDATE teachers
    SET verification_status = ?,
        verification_notes = ?,
        min_rate_limit = COALESCE(?, min_rate_limit),
        max_rate_limit = COALESCE(?, max_rate_limit)
    WHERE user_id = ?
  `).run(decision, notes ?? '', minRateLimit ?? null, maxRateLimit ?? null, tid);

  if (decision === 'approved') {
    db.prepare("UPDATE users SET status = 'active' WHERE id = ?").run(tid);
  }

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'TEACHER_VERIFICATION_DECISION',
    entityType: 'teacher',
    entityId: String(tid),
    newValue: decision,
    reason: notes ?? '',
  });
  res.json({ ok: true });
});

// Subjects, Bookings, Reviews, Subscriptions, Support
adminFinanceRouter.get('/api/admin/operations', requireAuth, requireRole('admin'), (_req, res) => {
  const subjects = db.prepare('SELECT * FROM subjects ORDER BY id ASC').all();
  const stages = db.prepare('SELECT * FROM stages ORDER BY sort_order ASC').all();
  const subjectRequests = db
    .prepare('SELECT sr.*, u.full_name as teacher_name FROM subject_requests sr JOIN users u ON u.id = sr.teacher_id ORDER BY sr.created_at DESC')
    .all();
  const bookings = db
    .prepare(`
      SELECT b.*, su.full_name as student_name, tu.full_name as teacher_name, sub.name_en as subject_en, l.room_id
      FROM bookings b
      JOIN users su ON su.id = b.student_id
      JOIN users tu ON tu.id = b.teacher_id
      JOIN subjects sub ON sub.id = b.subject_id
      LEFT JOIN lessons l ON l.id = b.lesson_id
      ORDER BY b.created_at DESC
    `)
    .all();
  const reviews = db
    .prepare('SELECT r.*, su.full_name as student_name, tu.full_name as teacher_name FROM reviews r JOIN users su ON su.id = r.student_id JOIN users tu ON tu.id = r.teacher_id ORDER BY r.created_at DESC')
    .all();
  const subscriptions = db.prepare('SELECT * FROM subscriptions ORDER BY id ASC').all();
  const tickets = db
    .prepare('SELECT t.*, u.full_name as user_name, u.role as user_role FROM support_tickets t JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC')
    .all();

  res.json({ subjects, stages, subjectRequests, bookings, reviews, subscriptions, tickets });
});

adminFinanceRouter.post('/api/admin/subjects', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { nameEn, nameAr, category, descriptionEn, descriptionAr } = req.body as Record<string, string>;
  if (!nameEn?.trim() || !nameAr?.trim()) {
    res.status(400).json({ error: 'English and Arabic subject names are required.' });
    return;
  }
  db.prepare('INSERT INTO subjects (name_en, name_ar, category, description_en, description_ar, active) VALUES (?, ?, ?, ?, ?, 1)').run(
    nameEn.trim(),
    nameAr.trim(),
    category || 'Core',
    descriptionEn || '',
    descriptionAr || ''
  );
  res.status(201).json({ ok: true });
});

adminFinanceRouter.post('/api/admin/subject-requests/:id/review', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { status } = req.body as { status?: 'approved' | 'rejected' };
  const sr = db.prepare('SELECT * FROM subject_requests WHERE id = ?').get(Number(req.params.id)) as
    | { id: number; teacher_id: number; subject_name: string; stage_id: number | null }
    | undefined;
  if (!sr || !status) {
    res.status(400).json({ error: 'Invalid request.' });
    return;
  }
  db.prepare('UPDATE subject_requests SET status = ? WHERE id = ?').run(status, sr.id);
  if (status === 'approved') {
    const newSubId = db
      .prepare('INSERT INTO subjects (name_en, name_ar, category, active) VALUES (?, ?, ?, 1)')
      .run(sr.subject_name, sr.subject_name, 'Elective').lastInsertRowid as number;
    db.prepare('INSERT INTO teacher_subjects (teacher_id, subject_id, stage_id) VALUES (?, ?, ?)').run(
      sr.teacher_id,
      newSubId,
      sr.stage_id ?? 3
    );
  }
  res.json({ ok: true });
});

adminFinanceRouter.patch('/api/admin/bookings/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { bookingStatus, lessonDate, startTime } = req.body as { bookingStatus?: string; lessonDate?: string; startTime?: string };
  const prev = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as
    | { id: number; lesson_date: string; start_time: string; booking_status: string }
    | undefined;
  if (!prev) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (bookingStatus === 'cancelled') {
    db.prepare("UPDATE bookings SET booking_status = 'cancelled' WHERE id = ?").run(id);
    triggerBookingWhatsAppNotifications(id, 'cancelled');
  } else if (lessonDate && startTime) {
    db.prepare("UPDATE bookings SET booking_status = 'rescheduled', lesson_date = ?, start_time = ? WHERE id = ?").run(
      lessonDate,
      startTime,
      id
    );
    triggerBookingWhatsAppNotifications(id, 'rescheduled', {
      oldSchedule: `${prev.lesson_date} ${prev.start_time}`,
      newSchedule: `${lessonDate} ${startTime}`,
    });
  }
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'BOOKING_ADMIN_UPDATE',
    entityType: 'booking',
    entityId: String(id),
    previousValue: `${prev.booking_status} ${prev.lesson_date} ${prev.start_time}`,
    newValue: `${bookingStatus ?? prev.booking_status} ${lessonDate ?? prev.lesson_date} ${startTime ?? prev.start_time}`,
  });
  res.json({ ok: true });
});

adminFinanceRouter.patch('/api/admin/support/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { status, resolution } = req.body as { status?: string; resolution?: string };
  db.prepare("UPDATE support_tickets SET status = COALESCE(?, status), resolution = COALESCE(?, resolution), updated_at = datetime('now') WHERE id = ?").run(
    status || null,
    resolution || null,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

adminFinanceRouter.post('/api/admin/subscriptions', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { nameEn, nameAr, price, durationDays, features } = req.body as Record<string, unknown>;
  db.prepare('INSERT INTO subscriptions (name_en, name_ar, price, duration_days, features_json, active) VALUES (?, ?, ?, ?, ?, 1)').run(
    String(nameEn || 'Plan'),
    String(nameAr || 'باقة'),
    Number(price) || 199,
    Number(durationDays) || 30,
    JSON.stringify(Array.isArray(features) ? features : ['Full platform access'])
  );
  res.status(201).json({ ok: true });
});

// ==================== VISUAL CMS, FEATURE FLAGS, MEDIA, ROLES, SETTINGS & AUDIT ====================

adminFinanceRouter.get('/api/admin/cms', requireAuth, requireRole('admin'), (_req, res) => {
  const pages = db.prepare('SELECT * FROM cms_pages ORDER BY id ASC').all() as Array<Record<string, unknown>>;
  const versions = db.prepare('SELECT * FROM cms_versions ORDER BY id DESC LIMIT 40').all();
  const flags = db.prepare('SELECT * FROM feature_flags ORDER BY key ASC').all();
  const media = db.prepare('SELECT * FROM media_assets ORDER BY id DESC').all();
  const roles = db.prepare('SELECT * FROM admin_roles ORDER BY id ASC').all();
  const settingsRow = db.prepare("SELECT value_json FROM platform_settings WHERE key = 'general'").get() as { value_json: string } | undefined;

  res.json({
    pages: pages.map((p) => ({
      ...p,
      draft: JSON.parse(String(p.draft_json)),
      published: JSON.parse(String(p.published_json)),
    })),
    versions,
    flags,
    media,
    roles,
    settings: settingsRow ? JSON.parse(settingsRow.value_json) : {},
  });
});

adminFinanceRouter.put('/api/admin/cms/:target/draft', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const target = req.params.target;
  const { draft } = req.body as { draft?: Record<string, unknown> };
  if (!draft) {
    res.status(400).json({ error: 'Draft payload is required.' });
    return;
  }
  db.prepare("UPDATE cms_pages SET draft_json = ?, status = 'draft', updated_by = ?, updated_at = datetime('now') WHERE target = ?").run(
    JSON.stringify(draft),
    req.user!.id,
    target
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'CMS_DRAFT_SAVED',
    entityType: 'cms_page',
    entityId: target,
  });
  res.json({ ok: true });
});

adminFinanceRouter.post('/api/admin/cms/:target/publish', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const target = req.params.target;
  const { draft, note } = req.body as { draft?: Record<string, unknown>; note?: string };
  const page = db.prepare('SELECT * FROM cms_pages WHERE target = ?').get(target) as
    | { id: number; version: number; draft_json: string }
    | undefined;
  if (!page) {
    res.status(404).json({ error: 'CMS target not found.' });
    return;
  }
  const contentJson = draft ? JSON.stringify(draft) : page.draft_json;
  const nextVersion = page.version + 1;

  db.prepare(`
    UPDATE cms_pages
    SET draft_json = ?, published_json = ?, status = 'published', version = ?, updated_by = ?, published_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ?
  `).run(contentJson, contentJson, nextVersion, req.user!.id, page.id);

  db.prepare('INSERT INTO cms_versions (page_id, version, content_json, created_by, note) VALUES (?, ?, ?, ?, ?)').run(
    page.id,
    nextVersion,
    contentJson,
    req.user!.id,
    note || `Published v${nextVersion}`
  );

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'CMS_PUBLISHED',
    entityType: 'cms_page',
    entityId: target,
    newValue: `v${nextVersion}`,
  });
  res.json({ ok: true, version: nextVersion });
});

adminFinanceRouter.post('/api/admin/cms/:target/restore/:versionId', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const ver = db.prepare('SELECT * FROM cms_versions WHERE id = ?').get(Number(req.params.versionId)) as
    | { id: number; page_id: number; version: number; content_json: string }
    | undefined;
  if (!ver) {
    res.status(404).json({ error: 'Version not found.' });
    return;
  }
  db.prepare("UPDATE cms_pages SET draft_json = ?, published_json = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?").run(
    ver.content_json,
    ver.content_json,
    req.user!.id,
    ver.page_id
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'CMS_VERSION_RESTORED',
    entityType: 'cms_page',
    entityId: req.params.target,
    newValue: `Restored v${ver.version}`,
  });
  res.json({ ok: true });
});

adminFinanceRouter.patch('/api/admin/feature-flags/:key', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { enabled, maintenanceMsgEn, maintenanceMsgAr } = req.body as {
    enabled?: boolean;
    maintenanceMsgEn?: string;
    maintenanceMsgAr?: string;
  };
  db.prepare(`
    UPDATE feature_flags
    SET enabled = COALESCE(?, enabled),
        maintenance_msg_en = COALESCE(?, maintenance_msg_en),
        maintenance_msg_ar = COALESCE(?, maintenance_msg_ar),
        updated_at = datetime('now')
    WHERE key = ?
  `).run(
    typeof enabled === 'boolean' ? (enabled ? 1 : 0) : null,
    maintenanceMsgEn ?? null,
    maintenanceMsgAr ?? null,
    req.params.key
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'FEATURE_FLAG_TOGGLED',
    entityType: 'feature_flag',
    entityId: req.params.key,
    newValue: String(enabled),
  });
  res.json({ ok: true });
});

adminFinanceRouter.post('/api/admin/media', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { title, category, url, mimeType } = req.body as Record<string, string>;
  if (!title?.trim() || !url?.trim()) {
    res.status(400).json({ error: 'Title and URL are required.' });
    return;
  }
  db.prepare('INSERT INTO media_assets (title, category, url, mime_type, uploaded_by) VALUES (?, ?, ?, ?, ?)').run(
    title.trim(),
    category || 'general',
    url.trim(),
    mimeType || 'image/jpeg',
    req.user!.id
  );
  res.status(201).json({ ok: true });
});

adminFinanceRouter.delete('/api/admin/media/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const asset = db.prepare('SELECT * FROM media_assets WHERE id = ?').get(Number(req.params.id)) as
    | { id: number; referenced_by: string }
    | undefined;
  if (!asset) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }
  if (asset.referenced_by) {
    res.status(409).json({ error: `Cannot delete referenced media asset (${asset.referenced_by}). Replace references first.` });
    return;
  }
  db.prepare('DELETE FROM media_assets WHERE id = ?').run(asset.id);
  res.json({ ok: true });
});

adminFinanceRouter.put('/api/admin/roles/:id', requireAuth, requireRole('admin'), requireAdminPermission('manage_permissions'), (req: AuthedRequest, res) => {
  const { permissions } = req.body as { permissions?: string[] };
  if (!Array.isArray(permissions)) {
    res.status(400).json({ error: 'Permissions array required.' });
    return;
  }
  db.prepare('UPDATE admin_roles SET permissions_json = ? WHERE id = ?').run(JSON.stringify(permissions), Number(req.params.id));
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'ROLE_PERMISSIONS_UPDATED',
    entityType: 'admin_role',
    entityId: req.params.id,
    newValue: JSON.stringify(permissions),
  });
  res.json({ ok: true });
});

adminFinanceRouter.put('/api/admin/settings', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  db.prepare("UPDATE platform_settings SET value_json = ?, updated_at = datetime('now') WHERE key = 'general'").run(
    JSON.stringify(req.body)
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'PLATFORM_SETTINGS_UPDATED',
    entityType: 'settings',
    entityId: 'general',
  });
  res.json({ ok: true });
});

adminFinanceRouter.get('/api/admin/audit-logs', requireAuth, requireRole('admin'), (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150').all();
  res.json({ logs });
});

// ==================== FINANCIAL MANAGEMENT, SETTLEMENTS, PAYOUTS & RECONCILIATION ====================

adminFinanceRouter.get('/api/admin/finance/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const config = db.prepare('SELECT * FROM financial_config WHERE id = 1').get();
  const payments = db
    .prepare(`
      SELECT p.*, b.booking_ref, su.full_name as student_name, tu.full_name as teacher_name
      FROM payments p
      JOIN bookings b ON b.id = p.booking_id
      JOIN users su ON su.id = p.student_id
      JOIN users tu ON tu.id = p.teacher_id
      ORDER BY p.created_at DESC
    `)
    .all();

  const ledger = db
    .prepare(`
      SELECT l.*, b.booking_ref, su.full_name as student_name, tu.full_name as teacher_name
      FROM teacher_earnings_ledger l
      JOIN bookings b ON b.id = l.booking_id
      JOIN users su ON su.id = l.student_id
      JOIN users tu ON tu.id = l.teacher_id
      ORDER BY l.created_at DESC
    `)
    .all();

  const batches = db
    .prepare(`
      SELECT sb.*, pu.full_name as prepared_by_name, au.full_name as approved_by_name
      FROM settlement_batches sb
      LEFT JOIN users pu ON pu.id = sb.prepared_by
      LEFT JOIN users au ON au.id = sb.approved_by
      ORDER BY sb.created_at DESC
    `)
    .all();

  const payouts = db
    .prepare(`
      SELECT po.*, tu.full_name as teacher_name, sb.batch_code, sb.approved_by as settlement_approved_by,
             ou.full_name as operator_name, vu.full_name as verifier_name
      FROM payouts po
      JOIN users tu ON tu.id = po.teacher_id
      JOIN settlement_batches sb ON sb.id = po.settlement_batch_id
      LEFT JOIN users ou ON ou.id = po.transfer_operator_id
      LEFT JOIN users vu ON vu.id = po.verified_by
      ORDER BY po.created_at DESC
    `)
    .all();

  const wallets = db
    .prepare('SELECT w.*, u.full_name as teacher_name FROM teacher_wallets w JOIN users u ON u.id = w.teacher_id ORDER BY w.updated_at DESC')
    .all();

  const refunds = db
    .prepare('SELECT r.*, b.booking_ref, u.full_name as student_name FROM refunds r JOIN bookings b ON b.id = r.booking_id JOIN users u ON u.id = r.student_id ORDER BY r.created_at DESC')
    .all();

  // Reconciliation check: compare successful Paymob payments vs ledger rows
  const unmatchedPayments = db
    .prepare(`
      SELECT p.id, p.paymob_tx_id, p.gross_amount
      FROM payments p
      LEFT JOIN teacher_earnings_ledger l ON l.payment_id = p.id
      WHERE p.status = 'success' AND l.id IS NULL
    `)
    .all();

  res.json({ config, payments, ledger, batches, payouts, wallets, refunds, unmatchedPayments });
});

adminFinanceRouter.patch('/api/admin/finance/config', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { commissionRatePct, processingFeePct, minPayoutThreshold, holdingPeriodHours, reason } = req.body as Record<string, unknown>;
  const prev = db.prepare('SELECT * FROM financial_config WHERE id = 1').get();
  db.prepare(`
    UPDATE financial_config
    SET commission_rate_pct = COALESCE(?, commission_rate_pct),
        processing_fee_pct = COALESCE(?, processing_fee_pct),
        min_payout_threshold = COALESCE(?, min_payout_threshold),
        holding_period_hours = COALESCE(?, holding_period_hours),
        updated_by = ?,
        updated_at = datetime('now')
    WHERE id = 1
  `).run(
    typeof commissionRatePct === 'number' ? commissionRatePct : null,
    typeof processingFeePct === 'number' ? processingFeePct : null,
    typeof minPayoutThreshold === 'number' ? minPayoutThreshold : null,
    typeof holdingPeriodHours === 'number' ? holdingPeriodHours : null,
    req.user!.id
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'FINANCIAL_CONFIG_UPDATED',
    entityType: 'financial_config',
    entityId: '1',
    previousValue: JSON.stringify(prev),
    newValue: JSON.stringify(req.body),
    reason: String(reason || 'Updated commission/fee policy (historical records preserved)'),
  });
  res.json({ ok: true });
});

adminFinanceRouter.patch('/api/admin/finance/wallets/:teacherId/verify', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { verificationStatus } = req.body as { verificationStatus?: 'verified' | 'rejected' };
  db.prepare("UPDATE teacher_wallets SET verification_status = ?, updated_at = datetime('now') WHERE teacher_id = ?").run(
    verificationStatus === 'rejected' ? 'rejected' : 'verified',
    Number(req.params.teacherId)
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'WALLET_VERIFICATION_UPDATED',
    entityType: 'teacher_wallet',
    entityId: req.params.teacherId,
    newValue: verificationStatus ?? 'verified',
  });
  res.json({ ok: true });
});

// Step 5 of Financial Workflow: Create Weekly Settlement Batch from eligible available earnings
adminFinanceRouter.post('/api/admin/finance/settlements/create', requireAuth, requireRole('admin'), requireAdminPermission('finance:prepare_batch'), (req: AuthedRequest, res) => {
  const { periodStart, periodEnd, notes } = req.body as { periodStart?: string; periodEnd?: string; notes?: string };
  const cfg = db.prepare('SELECT min_payout_threshold FROM financial_config WHERE id = 1').get() as { min_payout_threshold: number };

  const availableEntries = db
    .prepare(`
      SELECT l.id, l.teacher_id as teacherId, u.full_name as teacherName, l.gross_amount as grossAmount,
             l.platform_commission as platformCommission, l.payment_fee as paymentFee,
             l.net_earnings as netEarnings, l.balance_bucket as balanceBucket, l.eligibility_status as eligibilityStatus
      FROM teacher_earnings_ledger l
      JOIN users u ON u.id = l.teacher_id
      WHERE l.balance_bucket = 'available' AND l.eligibility_status = 'eligible'
    `)
    .all() as LedgerEntryInput[];

  const summary = buildSettlementBatchSummary(availableEntries, cfg.min_payout_threshold);
  if (summary.eligibleGroups.length === 0) {
    res.status(400).json({
      error: 'No eligible teacher balances meet the minimum payout threshold for a settlement batch.',
      excludedGroups: summary.excludedGroups,
    });
    return;
  }

  const batchCode = `STL-${new Date().getFullYear()}-W${Math.floor(10 + Math.random() * 89)}`;
  const pStart = periodStart || new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const pEnd = periodEnd || new Date().toISOString().slice(0, 10);

  const batchId = db.transaction(() => {
    const bId = db
      .prepare(`
        INSERT INTO settlement_batches (batch_code, period_start, period_end, status, total_gross, total_commission, total_fees, total_net, item_count, prepared_by, notes)
        VALUES (?, ?, ?, 'under_review', ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        batchCode,
        pStart,
        pEnd,
        summary.totalGross,
        summary.totalCommission,
        summary.totalFees,
        summary.totalNet,
        summary.eligibleGroups.reduce((s, g) => s + g.lessonCount, 0),
        req.user!.id,
        notes || ''
      ).lastInsertRowid as number;

    for (const grp of summary.eligibleGroups) {
      const wallet = db.prepare('SELECT * FROM teacher_wallets WHERE teacher_id = ?').get(grp.teacherId) as
        | { provider: string; wallet_number: string; account_holder: string }
        | undefined;
      const payoutRef = `PAY-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
      const payoutId = db
        .prepare(`
          INSERT INTO payouts (payout_ref, settlement_batch_id, teacher_id, wallet_provider, wallet_number, account_holder, amount, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
        `)
        .run(
          payoutRef,
          bId,
          grp.teacherId,
          wallet?.provider ?? 'Unconfigured',
          wallet?.wallet_number ?? '',
          wallet?.account_holder ?? grp.teacherName,
          grp.totalNet
        ).lastInsertRowid as number;

      const placeholders = grp.entryIds.map(() => '?').join(',');
      db.prepare(`
        UPDATE teacher_earnings_ledger
        SET balance_bucket = 'in_settlement', settlement_batch_id = ?, payout_id = ?
        WHERE id IN (${placeholders})
      `).run(bId, payoutId, ...grp.entryIds);
    }

    return bId;
  })();

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'SETTLEMENT_BATCH_CREATED',
    entityType: 'settlement_batch',
    entityId: batchCode,
    newValue: `${summary.totalNet} EGP across ${summary.eligibleGroups.length} teachers`,
  });

  res.status(201).json({ ok: true, batchId, batchCode, excludedGroups: summary.excludedGroups });
});

// Step 7: Settlement Approval
adminFinanceRouter.post('/api/admin/finance/settlements/:id/approve', requireAuth, requireRole('admin'), requireAdminPermission('finance:approve_settlement'), (req: AuthedRequest, res) => {
  const batchId = Number(req.params.id);
  const batch = db.prepare('SELECT * FROM settlement_batches WHERE id = ?').get(batchId) as
    | { id: number; batch_code: string; status: string; prepared_by: number | null }
    | undefined;
  if (!batch) {
    res.status(404).json({ error: 'Settlement batch not found.' });
    return;
  }
  if (batch.status !== 'under_review' && batch.status !== 'draft') {
    res.status(400).json({ error: 'Settlement batch is already processed.' });
    return;
  }
  db.prepare("UPDATE settlement_batches SET status = 'approved', approved_by = ?, approved_at = datetime('now') WHERE id = ?").run(
    req.user!.id,
    batchId
  );
  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'SETTLEMENT_BATCH_APPROVED',
    entityType: 'settlement_batch',
    entityId: batch.batch_code,
    newValue: 'approved',
  });
  res.json({ ok: true });
});

// Step 8-9: Manual External Payout Execution (moves status to verification_required; NEVER directly to paid!)
adminFinanceRouter.post('/api/admin/finance/payouts/:id/execute', requireAuth, requireRole('admin'), requireAdminPermission('finance:execute_payout'), (req: AuthedRequest, res) => {
  const payoutId = Number(req.params.id);
  const { transferReference, evidenceUrl } = req.body as { transferReference?: string; evidenceUrl?: string };
  if (!transferReference?.trim()) {
    res.status(400).json({ error: 'External transfer reference is required.' });
    return;
  }
  const payout = db
    .prepare('SELECT po.*, sb.status as batch_status FROM payouts po JOIN settlement_batches sb ON sb.id = po.settlement_batch_id WHERE po.id = ?')
    .get(payoutId) as { id: number; payout_ref: string; status: string; batch_status: string } | undefined;

  if (!payout) {
    res.status(404).json({ error: 'Payout record not found.' });
    return;
  }
  if (payout.batch_status !== 'approved' && payout.batch_status !== 'completed') {
    res.status(400).json({ error: 'Settlement batch must be approved before executing external payouts.' });
    return;
  }

  db.prepare(`
    UPDATE payouts
    SET status = 'verification_required',
        transfer_reference = ?,
        evidence_url = ?,
        transfer_operator_id = ?,
        executed_at = datetime('now')
    WHERE id = ?
  `).run(transferReference.trim(), evidenceUrl?.trim() || 'transfer-receipt-uploaded.pdf', req.user!.id, payoutId);

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'EXTERNAL_PAYOUT_EXECUTED',
    entityType: 'payout',
    entityId: payout.payout_ref,
    newValue: `verification_required | Ref: ${transferReference.trim()}`,
    relatedTx: transferReference.trim(),
  });
  res.json({ ok: true, status: 'verification_required' });
});

// Step 10-11: Independent Payout Verification (separate reviewer marks PAID)
adminFinanceRouter.post('/api/admin/finance/payouts/:id/verify', requireAuth, requireRole('admin'), requireAdminPermission('finance:verify_payout'), (req: AuthedRequest, res) => {
  const payoutId = Number(req.params.id);
  const { nextStatus, notes, allowSuperAdminOverride } = req.body as {
    nextStatus?: 'paid' | 'rejected' | 'failed' | 'partial';
    notes?: string;
    allowSuperAdminOverride?: boolean;
  };

  const payout = db
    .prepare('SELECT po.*, sb.approved_by as settlement_approved_by FROM payouts po JOIN settlement_batches sb ON sb.id = po.settlement_batch_id WHERE po.id = ?')
    .get(payoutId) as
    | {
        id: number;
        payout_ref: string;
        settlement_batch_id: number;
        teacher_id: number;
        amount: number;
        status: string;
        transfer_operator_id: number | null;
        settlement_approved_by: number | null;
      }
    | undefined;

  if (!payout || !nextStatus) {
    res.status(400).json({ error: 'Payout and verification decision are required.' });
    return;
  }

  const check = validatePayoutStateTransition({
    currentStatus: payout.status,
    nextStatus,
    actorId: req.user!.id,
    transferOperatorId: allowSuperAdminOverride && req.user!.subRole === 'Super Admin' ? null : payout.transfer_operator_id,
    settlementApprovedBy: allowSuperAdminOverride && req.user!.subRole === 'Super Admin' ? null : payout.settlement_approved_by,
  });

  if (!check.ok) {
    res.status(403).json({ error: check.error });
    return;
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE payouts
      SET status = ?, verified_by = ?, verified_at = datetime('now'), verification_notes = ?
      WHERE id = ?
    `).run(nextStatus, req.user!.id, notes ?? '', payoutId);

    if (nextStatus === 'paid') {
      db.prepare("UPDATE teacher_earnings_ledger SET balance_bucket = 'paid' WHERE payout_id = ?").run(payoutId);
      const remaining = (
        db
          .prepare("SELECT COUNT(*) as c FROM payouts WHERE settlement_batch_id = ? AND status != 'paid'")
          .get(payout.settlement_batch_id) as { c: number }
      ).c;
      if (remaining === 0) {
        db.prepare("UPDATE settlement_batches SET status = 'completed' WHERE id = ?").run(payout.settlement_batch_id);
      }
      db.prepare(`
        INSERT INTO notifications (user_id, title_en, title_ar, body_en, body_ar, category)
        VALUES (?, 'Payout Verified & Paid', 'تم تأكيد وصرف مستحقاتك', ?, ?, 'finance')
      `).run(
        payout.teacher_id,
        `Payout ${payout.payout_ref} (${payout.amount} EGP) has been verified and marked Paid.`,
        `تم التحقق من التحويل ${payout.payout_ref} بمبلغ ${payout.amount} ج.م واعتماده كمدفوع.`
      );
    }
  })();

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'PAYOUT_VERIFIED',
    entityType: 'payout',
    entityId: payout.payout_ref,
    previousValue: payout.status,
    newValue: nextStatus,
    reason: notes ?? '',
  });
  res.json({ ok: true, status: nextStatus });
});

adminFinanceRouter.post('/api/admin/finance/refunds/:id/process', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const refundId = Number(req.params.id);
  const { decision, notes } = req.body as { decision?: 'executed' | 'rejected'; notes?: string };
  const refund = db.prepare('SELECT * FROM refunds WHERE id = ?').get(refundId) as
    | { id: number; refund_ref: string; booking_id: number; payment_id: number; requested_amount: number }
    | undefined;
  if (!refund || !decision) {
    res.status(400).json({ error: 'Invalid refund request.' });
    return;
  }

  db.transaction(() => {
    db.prepare(`
      UPDATE refunds
      SET status = ?, reviewed_by = ?, executed_at = CASE WHEN ? = 'executed' THEN datetime('now') ELSE NULL END, notes = ?
      WHERE id = ?
    `).run(decision, req.user!.id, decision, notes ?? '', refundId);

    if (decision === 'executed') {
      db.prepare("UPDATE payments SET status = 'refunded' WHERE id = ?").run(refund.payment_id);
      db.prepare("UPDATE bookings SET payment_status = 'refunded', booking_status = 'cancelled' WHERE id = ?").run(refund.booking_id);
      db.prepare("UPDATE teacher_earnings_ledger SET balance_bucket = 'reversed', eligibility_status = 'refunded' WHERE payment_id = ?").run(
        refund.payment_id
      );
    }
  })();

  writeAuditLog({
    actorId: req.user!.id,
    actorName: req.user!.fullName,
    actorRole: req.user!.subRole ?? 'admin',
    action: 'REFUND_PROCESSED',
    entityType: 'refund',
    entityId: refund.refund_ref,
    newValue: decision,
    reason: notes ?? '',
  });
  res.json({ ok: true });
});

// ==================== WHATSAPP AI CONTROL CENTER & CLOUD WEBHOOK ====================

adminFinanceRouter.get('/api/admin/whatsapp/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const config = db.prepare('SELECT * FROM whatsapp_config WHERE id = 1').get();
  const templates = db.prepare('SELECT * FROM whatsapp_templates ORDER BY id ASC').all();
  const kb = db.prepare('SELECT * FROM whatsapp_knowledge_base ORDER BY id DESC').all();
  const messages = db
    .prepare(`
      SELECT wm.*, u.full_name as user_name
      FROM whatsapp_messages wm
      LEFT JOIN users u ON u.id = wm.user_id
      ORDER BY wm.id DESC LIMIT 50
    `)
    .all();
  const reminders = db
    .prepare(`
      SELECT sr.*, u.full_name as user_name, b.booking_ref
      FROM scheduled_reminders sr
      JOIN users u ON u.id = sr.user_id
      LEFT JOIN bookings b ON b.id = sr.booking_id
      ORDER BY sr.id DESC LIMIT 40
    `)
    .all();
  res.json({ config, templates, kb, messages, reminders });
});

adminFinanceRouter.patch('/api/admin/whatsapp/config', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const body = req.body as Record<string, unknown>;
  db.prepare(`
    UPDATE whatsapp_config
    SET ai_enabled = COALESCE(?, ai_enabled),
        auto_booking = COALESCE(?, auto_booking),
        auto_daily_summary = COALESCE(?, auto_daily_summary),
        auto_24h = COALESCE(?, auto_24h),
        auto_60m = COALESCE(?, auto_60m),
        auto_cancel = COALESCE(?, auto_cancel),
        auto_reschedule = COALESCE(?, auto_reschedule),
        system_prompt = COALESCE(?, system_prompt),
        updated_at = datetime('now')
    WHERE id = 1
  `).run(
    typeof body.aiEnabled === 'boolean' ? (body.aiEnabled ? 1 : 0) : null,
    typeof body.autoBooking === 'boolean' ? (body.autoBooking ? 1 : 0) : null,
    typeof body.autoDailySummary === 'boolean' ? (body.autoDailySummary ? 1 : 0) : null,
    typeof body.auto24h === 'boolean' ? (body.auto24h ? 1 : 0) : null,
    typeof body.auto60m === 'boolean' ? (body.auto60m ? 1 : 0) : null,
    typeof body.autoCancel === 'boolean' ? (body.autoCancel ? 1 : 0) : null,
    typeof body.autoReschedule === 'boolean' ? (body.autoReschedule ? 1 : 0) : null,
    typeof body.systemPrompt === 'string' ? body.systemPrompt : null
  );
  res.json({ ok: true });
});

adminFinanceRouter.patch('/api/admin/whatsapp/templates/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { bodyEn, bodyAr, enabled } = req.body as { bodyEn?: string; bodyAr?: string; enabled?: boolean };
  db.prepare('UPDATE whatsapp_templates SET body_en = COALESCE(?, body_en), body_ar = COALESCE(?, body_ar), enabled = COALESCE(?, enabled) WHERE id = ?').run(
    bodyEn ?? null,
    bodyAr ?? null,
    typeof enabled === 'boolean' ? (enabled ? 1 : 0) : null,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

adminFinanceRouter.post('/api/admin/whatsapp/kb', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  const { category, titleEn, titleAr, contentEn, contentAr } = req.body as Record<string, string>;
  if (!titleEn?.trim() || !contentEn?.trim()) {
    res.status(400).json({ error: 'Title and content are required.' });
    return;
  }
  db.prepare('INSERT INTO whatsapp_knowledge_base (category, title_en, title_ar, content_en, content_ar, active) VALUES (?, ?, ?, ?, ?, 1)').run(
    category || 'General',
    titleEn.trim(),
    titleAr?.trim() || titleEn.trim(),
    contentEn.trim(),
    contentAr?.trim() || contentEn.trim()
  );
  res.status(201).json({ ok: true });
});

adminFinanceRouter.delete('/api/admin/whatsapp/kb/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM whatsapp_knowledge_base WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

adminFinanceRouter.post('/api/admin/whatsapp/simulate-inbound', requireAuth, requireRole('admin'), async (req: AuthedRequest, res) => {
  const { phone, message } = req.body as { phone?: string; message?: string };
  if (!phone?.trim() || !message?.trim()) {
    res.status(400).json({ error: 'Phone number and message are required.' });
    return;
  }
  try {
    const result = await handleWhatsAppAiQuery({ phone: phone.trim(), message: message.trim() });
    res.json(result);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to process WhatsApp AI reply.',
    });
  }
});

adminFinanceRouter.post('/api/admin/whatsapp/retry/:id', requireAuth, requireRole('admin'), async (req: AuthedRequest, res) => {
  const msg = db.prepare('SELECT * FROM whatsapp_messages WHERE id = ?').get(Number(req.params.id)) as
    | { id: number; user_id: number | null; phone: string; role: string; body: string; template_key: string }
    | undefined;
  if (!msg) {
    res.status(404).json({ error: 'Message not found.' });
    return;
  }
  const result = await dispatchWhatsAppMessage({
    userId: msg.user_id,
    phone: msg.phone,
    role: msg.role,
    templateKey: msg.template_key,
    body: msg.body,
  });
  res.json(result);
});

// Official Meta WhatsApp Cloud API Webhook verification & inbound message handler
adminFinanceRouter.get('/api/webhooks/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || 'nexora-verify-cloud-api';
  if (mode === 'subscribe' && token === expectedToken) {
    res.status(200).send(String(challenge || ''));
    return;
  }
  res.sendStatus(403);
});

adminFinanceRouter.post('/api/webhooks/whatsapp', async (req, res) => {
  try {
    const entry = (req.body as { entry?: Array<{ changes?: Array<{ value?: { messages?: Array<{ from: string; text?: { body: string } }> } }> }> })
      ?.entry?.[0];
    const msg = entry?.changes?.[0]?.value?.messages?.[0];
    if (msg?.from && msg?.text?.body) {
      await handleWhatsAppAiQuery({ phone: `+${msg.from.replace(/[^0-9]/g, '')}`, message: msg.text.body });
    }
    res.sendStatus(200);
  } catch {
    res.sendStatus(200);
  }
});
