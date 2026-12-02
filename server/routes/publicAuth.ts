import { Router } from 'express';
import crypto from 'node:crypto';
import { db, hashPassword, verifyPassword, writeAuditLog } from '../db.ts';
import {
  createSession,
  setSessionCookie,
  clearSessionCookie,
  extractToken,
  getUserFromToken,
  requireAuth,
  type AuthedRequest,
} from '../auth.ts';
import { generateStudentCode } from '../../src/lib/domain.ts';

export const publicAuthRouter = Router();

// Public Website Bootstrap — strictly excludes private teacher profiles, prices, bookings, and admin paths
publicAuthRouter.get('/api/public/bootstrap', (_req, res) => {
  const cmsRow = db
    .prepare("SELECT target, slug, title_en, title_ar, status, version, published_json, published_at, updated_at FROM cms_pages WHERE target = 'public_website'")
    .get() as
    | {
        target: string;
        slug: string;
        title_en: string;
        title_ar: string;
        status: string;
        version: number;
        published_json: string;
        published_at: string;
        updated_at: string;
      }
    | undefined;

  const stages = db
    .prepare('SELECT id, name_en as nameEn, name_ar as nameAr, description_en as descriptionEn, description_ar as descriptionAr, image_url as imageUrl, sort_order as sortOrder, active FROM stages WHERE active = 1 ORDER BY sort_order ASC')
    .all();

  const grades = db
    .prepare('SELECT id, stage_id as stageId, name_en as nameEn, name_ar as nameAr, sort_order as sortOrder FROM grades ORDER BY sort_order ASC')
    .all();

  const subjects = db
    .prepare('SELECT id, name_en as nameEn, name_ar as nameAr, category, description_en as descriptionEn, description_ar as descriptionAr, icon_name as iconName, active FROM subjects WHERE active = 1 ORDER BY id ASC')
    .all();

  const flags = db
    .prepare('SELECT key, label_en as labelEn, label_ar as labelAr, enabled, maintenance_msg_en as maintenanceMsgEn, maintenance_msg_ar as maintenanceMsgAr FROM feature_flags')
    .all() as Array<{ key: string; labelEn: string; labelAr: string; enabled: number; maintenanceMsgEn: string; maintenanceMsgAr: string }>;

  const settingsRow = db.prepare("SELECT value_json FROM platform_settings WHERE key = 'general'").get() as { value_json: string } | undefined;

  const parsedCms = cmsRow ? JSON.parse(cmsRow.published_json) : { theme: {}, sections: [] };

  res.json({
    cms: {
      target: cmsRow?.target ?? 'public_website',
      titleEn: cmsRow?.title_en ?? 'NEXORA',
      titleAr: cmsRow?.title_ar ?? 'نيكسورا',
      version: cmsRow?.version ?? 1,
      ...parsedCms,
    },
    stages,
    grades,
    subjects,
    featureFlags: flags.map((f) => ({ ...f, enabled: Boolean(f.enabled) })),
    settings: settingsRow ? JSON.parse(settingsRow.value_json) : {},
  });
});

// Public contact form
publicAuthRouter.post('/api/public/contact', (req, res) => {
  const { name, email, subject, message } = req.body as Record<string, string>;
  if (!name?.trim() || !email?.trim() || !message?.trim()) {
    res.status(400).json({ error: 'Name, email, and message are required.' });
    return;
  }
  const ref = `INQ-${Date.now().toString().slice(-6)}`;
  writeAuditLog({
    actorId: null,
    actorName: name.trim(),
    actorRole: 'visitor',
    action: 'PUBLIC_CONTACT_INQUIRY',
    entityType: 'inquiry',
    entityId: ref,
    newValue: `${email.trim()} | ${subject || 'General'} | ${message.slice(0, 120)}`,
  });
  res.json({ ok: true, reference: ref, message: 'Inquiry received by NEXORA Support.' });
});

// Independent Role Registration (Student, Teacher, Parent)
publicAuthRouter.post('/api/auth/register', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const role = String(body.role || '');
  const fullName = String(body.fullName || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const password = String(body.password || '');
  const preferredLang = body.preferredLang === 'ar' ? 'ar' : 'en';

  if (!['student', 'teacher', 'parent'].includes(role)) {
    res.status(400).json({ error: 'Invalid account type selected.' });
    return;
  }
  if (!fullName || !email || !phone || password.length < 8) {
    res.status(400).json({ error: 'Full name, email, phone, and a password of at least 8 characters are required.' });
    return;
  }

  const flagKey = `${role}_registration`;
  const flag = db.prepare('SELECT enabled, maintenance_msg_en FROM feature_flags WHERE key = ?').get(flagKey) as
    | { enabled: number; maintenance_msg_en: string }
    | undefined;
  if (flag && !flag.enabled) {
    res.status(503).json({ error: flag.maintenance_msg_en });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = hashPassword(password);
  const initialStatus = role === 'teacher' ? 'pending' : 'active';

  const insertUser = db.prepare(`
    INSERT INTO users (email, phone, password_hash, role, full_name, status, preferred_lang, whatsapp_verified, whatsapp_consent)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const userId = insertUser.run(
    email,
    phone,
    passwordHash,
    role,
    fullName,
    initialStatus,
    preferredLang,
    body.whatsappConsent ? 1 : 0
  ).lastInsertRowid as number;

  if (role === 'student') {
    const stageId = Number(body.stageId) || 1;
    const gradeId = Number(body.gradeId) || 1;
    const countRow = db.prepare('SELECT COUNT(*) as c FROM students').get() as { c: number };
    const studentCode = generateStudentCode(countRow.c + 1);
    db.prepare('INSERT INTO students (user_id, student_code, stage_id, grade_id, bio) VALUES (?, ?, ?, ?, ?)').run(
      userId,
      studentCode,
      stageId,
      gradeId,
      ''
    );
  } else if (role === 'teacher') {
    const qualifications = String(body.qualifications || '').trim();
    const experienceYears = Math.max(0, Number(body.experienceYears) || 1);
    const bio = String(body.bio || '').trim();
    const subjectIds = Array.isArray(body.subjectIds) ? body.subjectIds.map(Number).filter(Boolean) : [];
    const stageId = Number(body.stageId) || 3;
    const certificateName = String(body.certificateName || 'Academic_Certificate.pdf').trim();

    if (!qualifications) {
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      res.status(400).json({ error: 'Teacher qualifications are required for verification.' });
      return;
    }

    db.prepare(`
      INSERT INTO teachers (user_id, bio, qualifications, experience_years, verification_status, verification_docs_json)
      VALUES (?, ?, ?, ?, 'pending', ?)
    `).run(
      userId,
      bio,
      qualifications,
      experienceYears,
      JSON.stringify([{ name: certificateName, status: 'pending_review' }])
    );

    for (const subId of subjectIds) {
      db.prepare('INSERT INTO teacher_subjects (teacher_id, subject_id, stage_id) VALUES (?, ?, ?)').run(
        userId,
        subId,
        stageId
      );
    }
    db.prepare('INSERT INTO teacher_wallets (teacher_id, account_holder) VALUES (?, ?)').run(userId, fullName);
  } else if (role === 'parent') {
    db.prepare('INSERT INTO parents (user_id, address) VALUES (?, ?)').run(userId, String(body.address || ''));
  }

  writeAuditLog({
    actorId: userId,
    actorName: fullName,
    actorRole: role,
    action: 'USER_REGISTERED',
    entityType: 'user',
    entityId: String(userId),
    newValue: `${role}:${email}`,
  });

  const token = createSession(userId, req.ip, req.headers['user-agent']);
  setSessionCookie(res, token);

  res.status(201).json({
    token,
    role,
    redirectTo: `/${role}`,
    pendingVerification: role === 'teacher',
  });
});

// Standard login for Student, Teacher, Parent
publicAuthRouter.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email?.trim() || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as
    | {
        id: number;
        email: string;
        password_hash: string;
        role: 'student' | 'teacher' | 'parent' | 'admin';
        sub_role: string | null;
        full_name: string;
        status: string;
      }
    | undefined;

  if (!user || user.role === 'admin' || !verifyPassword(password, user.password_hash)) {
    db.prepare('INSERT INTO login_history (user_id, email, role, status, ip) VALUES (?, ?, ?, ?, ?)').run(
      user?.id ?? null,
      normalizedEmail,
      user?.role ?? 'unknown',
      'failed',
      req.ip ?? ''
    );
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended by administration.' });
    return;
  }

  db.prepare('INSERT INTO login_history (user_id, email, role, status, ip) VALUES (?, ?, ?, ?, ?)').run(
    user.id,
    user.email,
    user.role,
    'success',
    req.ip ?? ''
  );

  writeAuditLog({
    actorId: user.id,
    actorName: user.full_name,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'user',
    entityId: String(user.id),
  });

  const token = createSession(user.id, req.ip, req.headers['user-agent']);
  setSessionCookie(res, token);

  res.json({
    token,
    role: user.role,
    redirectTo: `/${user.role}`,
  });
});

// Explicit non-admin demo persona preview login (Student, Teacher, Parent only)
publicAuthRouter.post('/api/auth/demo-session', (req, res) => {
  const { role } = req.body as { role?: string };
  const emailMap: Record<string, string> = {
    student: 'sara.student@nexora.edu',
    teacher: 'dr.tariq@nexora.edu',
    parent: 'nadia.parent@nexora.edu',
  };
  const targetEmail = role ? emailMap[role] : undefined;
  if (!targetEmail) {
    res.status(400).json({ error: 'Invalid demo persona role.' });
    return;
  }
  const user = db.prepare('SELECT id, role, full_name FROM users WHERE email = ?').get(targetEmail) as
    | { id: number; role: string; full_name: string }
    | undefined;
  if (!user) {
    res.status(404).json({ error: 'Demo persona unavailable.' });
    return;
  }
  const token = createSession(user.id, req.ip, req.headers['user-agent']);
  setSessionCookie(res, token);
  res.json({ token, role: user.role, redirectTo: `/${user.role}` });
});

publicAuthRouter.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionToken) {
    const hash = crypto.createHash('sha256').update(req.sessionToken).digest('hex');
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

publicAuthRouter.post('/api/auth/recover', (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email?.trim()) {
    res.status(400).json({ error: 'Please provide your registered email.' });
    return;
  }
  // Never reveal account existence publicly
  res.json({
    ok: true,
    message: 'If an account matches this email, password recovery instructions have been dispatched.',
  });
});

publicAuthRouter.get('/api/auth/me', (req: AuthedRequest, res) => {
  const u = getUserFromToken(extractToken(req));
  if (!u || u.status === 'suspended') {
    const flags = db
      .prepare('SELECT key, label_en as labelEn, label_ar as labelAr, enabled, maintenance_msg_en as maintenanceMsgEn, maintenance_msg_ar as maintenanceMsgAr FROM feature_flags')
      .all() as Array<{ key: string; enabled: number }>;
    res.json({
      user: null,
      appCms: null,
      featureFlags: flags.map((f) => ({ ...f, enabled: Boolean(f.enabled) })),
    });
    return;
  }
  const row = db
    .prepare(`
      SELECT id, email, phone, role, sub_role as subRole, full_name as fullName, avatar_url as avatarUrl,
             status, mfa_enabled as mfaEnabled, preferred_lang as preferredLang,
             whatsapp_verified as whatsappVerified, whatsapp_consent as whatsappConsent,
             whatsapp_daily_summary as whatsappDailySummary, whatsapp_daily_time as whatsappDailyTime,
             quiet_hours_start as quietHoursStart, quiet_hours_end as quietHoursEnd
      FROM users WHERE id = ?
    `)
    .get(u.id) as Record<string, unknown>;

  let extra: Record<string, unknown> = {};
  if (u.role === 'student') {
    const st = db
      .prepare(`
        SELECT s.student_code as studentCode, s.stage_id as stageId, s.grade_id as gradeId, s.bio,
               st.name_en as stageNameEn, st.name_ar as stageNameAr, g.name_en as gradeNameEn, g.name_ar as gradeNameAr
        FROM students s
        LEFT JOIN stages st ON st.id = s.stage_id
        LEFT JOIN grades g ON g.id = s.grade_id
        WHERE s.user_id = ?
      `)
      .get(u.id) as Record<string, unknown> | undefined;
    extra = st ?? {};
  } else if (u.role === 'teacher') {
    const tc = db
      .prepare(`
        SELECT bio, qualifications, experience_years as experienceYears, languages, intro_video_url as introVideoUrl,
               verification_status as verificationStatus, avg_rating as avgRating, review_count as reviewCount,
               individual_rate as individualRate, group_rate as groupRate, lesson_duration_min as lessonDurationMin,
               min_rate_limit as minRateLimit, max_rate_limit as maxRateLimit
        FROM teachers WHERE user_id = ?
      `)
      .get(u.id) as Record<string, unknown> | undefined;
    extra = tc ?? {};
  }

  const targetMap: Record<string, string> = {
    student: 'student_app',
    teacher: 'teacher_app',
    parent: 'parent_app',
  };
  let appCms = null;
  if (targetMap[u.role]) {
    const cms = db.prepare('SELECT published_json FROM cms_pages WHERE target = ?').get(targetMap[u.role]) as
      | { published_json: string }
      | undefined;
    appCms = cms ? JSON.parse(cms.published_json) : null;
  }

  const flags = db
    .prepare('SELECT key, label_en as labelEn, label_ar as labelAr, enabled, maintenance_msg_en as maintenanceMsgEn, maintenance_msg_ar as maintenanceMsgAr FROM feature_flags')
    .all() as Array<{ key: string; enabled: number }>;

  res.json({
    user: {
      ...row,
      mfaEnabled: Boolean(row.mfaEnabled),
      whatsappVerified: Boolean(row.whatsappVerified),
      whatsappConsent: Boolean(row.whatsappConsent),
      whatsappDailySummary: Boolean(row.whatsappDailySummary),
      permissions: u.permissions,
      ...extra,
    },
    appCms,
    featureFlags: flags.map((f) => ({ ...f, enabled: Boolean(f.enabled) })),
  });
});

publicAuthRouter.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const u = req.user!;
  const body = req.body as Record<string, unknown>;

  const updates: string[] = [];
  const params: unknown[] = [];

  if (typeof body.fullName === 'string' && body.fullName.trim()) {
    updates.push('full_name = ?');
    params.push(body.fullName.trim());
  }
  if (typeof body.phone === 'string' && body.phone.trim()) {
    updates.push('phone = ?');
    params.push(body.phone.trim());
  }
  if (body.preferredLang === 'en' || body.preferredLang === 'ar') {
    updates.push('preferred_lang = ?');
    params.push(body.preferredLang);
  }
  if (typeof body.mfaEnabled === 'boolean') {
    updates.push('mfa_enabled = ?');
    params.push(body.mfaEnabled ? 1 : 0);
  }
  if (typeof body.whatsappConsent === 'boolean') {
    updates.push('whatsapp_consent = ?');
    params.push(body.whatsappConsent ? 1 : 0);
  }
  if (typeof body.whatsappDailySummary === 'boolean') {
    updates.push('whatsapp_daily_summary = ?');
    params.push(body.whatsappDailySummary ? 1 : 0);
  }
  if (typeof body.whatsappDailyTime === 'string') {
    updates.push('whatsapp_daily_time = ?');
    params.push(body.whatsappDailyTime);
  }
  if (typeof body.quietHoursStart === 'string' || body.quietHoursStart === null) {
    updates.push('quiet_hours_start = ?');
    params.push(body.quietHoursStart);
  }
  if (typeof body.quietHoursEnd === 'string' || body.quietHoursEnd === null) {
    updates.push('quiet_hours_end = ?');
    params.push(body.quietHoursEnd);
  }
  if (typeof body.newPassword === 'string' && body.newPassword.length >= 8) {
    updates.push('password_hash = ?');
    params.push(hashPassword(body.newPassword));
  }

  if (updates.length > 0) {
    params.push(u.id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    writeAuditLog({
      actorId: u.id,
      actorName: u.fullName,
      actorRole: u.role,
      action: 'PROFILE_UPDATED',
      entityType: 'user',
      entityId: String(u.id),
    });
  }

  res.json({ ok: true });
});
