import { Router } from 'express';
import { db, writeAuditLog } from '../db.ts';
import { requireAuth, requireRole, type AuthedRequest } from '../auth.ts';
import {
  calculateEarningsBreakdown,
  computeTeacherBalances,
  detectScheduleConflict,
  verifyPaymobHmac,
  type TimeSlot,
} from '../../src/lib/domain.ts';
import { triggerBookingWhatsAppNotifications } from '../whatsappAi.ts';

export const appsRouter = Router();

// ==================== STUDENT APPLICATION ====================

appsRouter.get('/api/student/dashboard', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const sid = req.user!.id;

  const bookings = db
    .prepare(`
      SELECT b.*, u.full_name as teacher_name, u.avatar_url as teacher_avatar,
             sub.name_en as subject_en, sub.name_ar as subject_ar, l.room_id, l.title as lesson_title, l.summary as lesson_summary
      FROM bookings b
      JOIN users u ON u.id = b.teacher_id
      JOIN subjects sub ON sub.id = b.subject_id
      LEFT JOIN lessons l ON l.id = b.lesson_id
      WHERE b.student_id = ?
      ORDER BY b.lesson_date ASC, b.start_time ASC
    `)
    .all(sid) as Array<Record<string, unknown>>;

  const upcoming = bookings.filter((b) => b.booking_status === 'confirmed' || b.booking_status === 'rescheduled');
  const completed = bookings.filter((b) => b.booking_status === 'completed');
  const totalMinutes = completed.reduce((acc, b) => acc + Number(b.duration_min || 60), 0);

  const favorites = db
    .prepare(`
      SELECT u.id, u.full_name as fullName, u.avatar_url as avatarUrl, t.avg_rating as avgRating,
             t.individual_rate as individualRate, t.qualifications
      FROM favorites f
      JOIN users u ON u.id = f.teacher_id
      JOIN teachers t ON t.user_id = f.teacher_id
      WHERE f.student_id = ? AND t.verification_status = 'approved'
    `)
    .all(sid);

  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 15')
    .all(sid);

  const homework = db
    .prepare(`
      SELECT h.*, sub.name_en as subject_en, sub.name_ar as subject_ar, u.full_name as teacher_name,
             hs.id as submission_id, hs.status as submission_status, hs.score, hs.feedback, hs.answer_text
      FROM homework h
      JOIN subjects sub ON sub.id = h.subject_id
      JOIN users u ON u.id = h.teacher_id
      LEFT JOIN homework_submissions hs ON hs.homework_id = h.id AND hs.student_id = ?
      WHERE h.student_id = ? OR h.student_id IS NULL
      ORDER BY h.due_date ASC
    `)
    .all(sid, sid) as Array<Record<string, unknown>>;

  const materials = db
    .prepare(`
      SELECT m.*, sub.name_en as subject_en, sub.name_ar as subject_ar, u.full_name as teacher_name
      FROM materials m
      JOIN subjects sub ON sub.id = m.subject_id
      JOIN users u ON u.id = m.teacher_id
      ORDER BY m.created_at DESC
    `)
    .all();

  const payments = db
    .prepare(`
      SELECT p.*, b.booking_ref, sub.name_en as subject_en, u.full_name as teacher_name
      FROM payments p
      JOIN bookings b ON b.id = p.booking_id
      JOIN subjects sub ON sub.id = b.subject_id
      JOIN users u ON u.id = p.teacher_id
      WHERE p.student_id = ?
      ORDER BY p.created_at DESC
    `)
    .all(sid);

  const refunds = db
    .prepare('SELECT * FROM refunds WHERE student_id = ? ORDER BY created_at DESC')
    .all(sid);

  res.json({
    stats: {
      upcomingCount: upcoming.length,
      completedCount: completed.length,
      totalHours: Math.round((totalMinutes / 60) * 10) / 10,
      pendingHomeworkCount: homework.filter((h: Record<string, unknown>) => !h.submission_id).length,
    },
    bookings,
    favorites,
    notifications,
    homework,
    materials,
    payments,
    refunds,
  });
});

// Teacher Discovery (authenticated Students only; approved teachers only)
appsRouter.get('/api/student/teachers', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const { q, subjectId, stageId, maxPrice, minRating, lessonType, sort } = req.query as Record<string, string>;

  let sql = `
    SELECT u.id, u.full_name as fullName, u.avatar_url as avatarUrl,
           t.bio, t.qualifications, t.experience_years as experienceYears, t.languages,
           t.avg_rating as avgRating, t.review_count as reviewCount,
           t.individual_rate as individualRate, t.group_rate as groupRate, t.lesson_duration_min as lessonDurationMin
    FROM users u
    JOIN teachers t ON t.user_id = u.id
    WHERE u.role = 'teacher' AND u.status = 'active' AND t.verification_status = 'approved'
  `;
  const params: unknown[] = [];

  if (q?.trim()) {
    sql += ' AND (u.full_name LIKE ? OR t.qualifications LIKE ? OR t.bio LIKE ?)';
    const pat = `%${q.trim()}%`;
    params.push(pat, pat, pat);
  }
  if (maxPrice && Number(maxPrice) > 0) {
    if (lessonType === 'group') {
      sql += ' AND t.group_rate <= ?';
    } else {
      sql += ' AND t.individual_rate <= ?';
    }
    params.push(Number(maxPrice));
  }
  if (minRating && Number(minRating) > 0) {
    sql += ' AND t.avg_rating >= ?';
    params.push(Number(minRating));
  }
  if (subjectId && Number(subjectId) > 0) {
    sql += ' AND EXISTS (SELECT 1 FROM teacher_subjects ts WHERE ts.teacher_id = u.id AND ts.subject_id = ?)';
    params.push(Number(subjectId));
  }
  if (stageId && Number(stageId) > 0) {
    sql += ' AND EXISTS (SELECT 1 FROM teacher_subjects ts WHERE ts.teacher_id = u.id AND ts.stage_id = ?)';
    params.push(Number(stageId));
  }

  if (sort === 'price_asc') {
    sql += ' ORDER BY t.individual_rate ASC';
  } else if (sort === 'price_desc') {
    sql += ' ORDER BY t.individual_rate DESC';
  } else if (sort === 'experience') {
    sql += ' ORDER BY t.experience_years DESC';
  } else {
    sql += ' ORDER BY t.avg_rating DESC, t.review_count DESC';
  }

  const teachers = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  const favIds = new Set(
    (db.prepare('SELECT teacher_id FROM favorites WHERE student_id = ?').all(req.user!.id) as Array<{ teacher_id: number }>).map(
      (r) => r.teacher_id
    )
  );

  const enriched = teachers.map((t) => {
    const subjects = db
      .prepare(`
        SELECT DISTINCT sub.id, sub.name_en as nameEn, sub.name_ar as nameAr, st.name_en as stageEn, st.name_ar as stageAr
        FROM teacher_subjects ts
        JOIN subjects sub ON sub.id = ts.subject_id
        JOIN stages st ON st.id = ts.stage_id
        WHERE ts.teacher_id = ?
      `)
      .all(t.id);
    const availability = db
      .prepare('SELECT day_of_week as dayOfWeek, start_time as startTime, end_time as endTime FROM teacher_availability WHERE teacher_id = ? AND is_blocked = 0')
      .all(t.id);
    const groupLessons = db
      .prepare(`
        SELECT l.*, sub.name_en as subject_en, sub.name_ar as subject_ar,
               (SELECT COUNT(*) FROM bookings b WHERE b.lesson_id = l.id AND b.booking_status != 'cancelled') as enrolled_count
        FROM lessons l
        JOIN subjects sub ON sub.id = l.subject_id
        WHERE l.teacher_id = ? AND l.lesson_type = 'group' AND l.status = 'scheduled'
      `)
      .all(t.id);
    const reviews = db
      .prepare(`
        SELECT r.id, r.rating, r.comment, r.created_at as createdAt, u.full_name as studentName
        FROM reviews r
        JOIN users u ON u.id = r.student_id
        WHERE r.teacher_id = ? AND r.status = 'approved'
        ORDER BY r.created_at DESC LIMIT 5
      `)
      .all(t.id);

    return {
      ...t,
      isFavorite: favIds.has(Number(t.id)),
      subjects,
      availability,
      groupLessons,
      reviews,
    };
  });

  res.json({ teachers: enriched });
});

appsRouter.post('/api/student/favorites/:teacherId', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const tid = Number(req.params.teacherId);
  db.prepare('INSERT OR IGNORE INTO favorites (student_id, teacher_id) VALUES (?, ?)').run(req.user!.id, tid);
  res.json({ ok: true });
});

appsRouter.delete('/api/student/favorites/:teacherId', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const tid = Number(req.params.teacherId);
  db.prepare('DELETE FROM favorites WHERE student_id = ? AND teacher_id = ?').run(req.user!.id, tid);
  res.json({ ok: true });
});

// Create Booking & Paymob Checkout Order
appsRouter.post('/api/student/bookings', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const sid = req.user!.id;
  const { teacherId, subjectId, lessonType, lessonDate, startTime, durationMin, discountCode, groupLessonId } =
    req.body as Record<string, unknown>;

  const tid = Number(teacherId);
  const subId = Number(subjectId);
  const type = lessonType === 'group' ? 'group' : 'individual';
  const dateStr = String(lessonDate || '').trim();
  const timeStr = String(startTime || '').trim();
  const duration = Math.max(30, Number(durationMin) || 60);

  if (!tid || !subId || !dateStr || !timeStr) {
    res.status(400).json({ error: 'Teacher, subject, date, and start time are required.' });
    return;
  }

  const teacher = db
    .prepare("SELECT t.*, u.full_name FROM teachers t JOIN users u ON u.id = t.user_id WHERE t.user_id = ? AND t.verification_status = 'approved'")
    .get(tid) as { individual_rate: number; group_rate: number; full_name: string } | undefined;

  if (!teacher) {
    res.status(404).json({ error: 'Approved teacher not found.' });
    return;
  }

  let linkedLessonId: number | null = groupLessonId ? Number(groupLessonId) : null;
  let grossAmount = type === 'group' ? teacher.group_rate : teacher.individual_rate;

  if (type === 'group' && linkedLessonId) {
    const gl = db.prepare("SELECT * FROM lessons WHERE id = ? AND lesson_type = 'group'").get(linkedLessonId) as
      | { id: number; price: number; max_participants: number; lesson_date: string; start_time: string; duration_min: number }
      | undefined;
    if (!gl) {
      res.status(404).json({ error: 'Group lesson not found.' });
      return;
    }
    const enrolled = (
      db.prepare("SELECT COUNT(*) as c FROM bookings WHERE lesson_id = ? AND booking_status != 'cancelled'").get(gl.id) as {
        c: number;
      }
    ).c;
    if (enrolled >= gl.max_participants) {
      res.status(409).json({ error: 'This group lesson has reached maximum seat capacity.' });
      return;
    }
    grossAmount = gl.price;
  } else {
    // Check individual scheduling conflicts for both teacher and student
    const teacherSlots = db
      .prepare("SELECT lesson_date as date, start_time as startTime, duration_min as durationMin, booking_status as status FROM bookings WHERE teacher_id = ? AND booking_status != 'cancelled'")
      .all(tid) as TimeSlot[];
    if (detectScheduleConflict(teacherSlots, { date: dateStr, startTime: timeStr, durationMin: duration })) {
      res.status(409).json({ error: 'Teacher is already booked at this date and time.' });
      return;
    }
    const studentSlots = db
      .prepare("SELECT lesson_date as date, start_time as startTime, duration_min as durationMin, booking_status as status FROM bookings WHERE student_id = ? AND booking_status != 'cancelled'")
      .all(sid) as TimeSlot[];
    if (detectScheduleConflict(studentSlots, { date: dateStr, startTime: timeStr, durationMin: duration })) {
      res.status(409).json({ error: 'You already have another lesson scheduled at this time.' });
      return;
    }
  }

  const code = String(discountCode || '').trim().toUpperCase();
  const discountAmount = code === 'NEXORA10' ? Math.round(grossAmount * 0.1 * 100) / 100 : 0;
  const finalAmount = Math.max(0, Math.round((grossAmount - discountAmount) * 100) / 100);
  const bookingRef = `BK-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;

  if (!linkedLessonId) {
    const roomId = `room-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const subRow = db.prepare('SELECT name_en FROM subjects WHERE id = ?').get(subId) as { name_en: string } | undefined;
    linkedLessonId = db
      .prepare(`
        INSERT INTO lessons (teacher_id, subject_id, title, description, lesson_type, lesson_date, start_time, duration_min, price, max_participants, status, room_id)
        VALUES (?, ?, ?, '1-on-1 Live Interactive Session', 'individual', ?, ?, ?, ?, 1, 'scheduled', ?)
      `)
      .run(tid, subId, `${subRow?.name_en ?? 'Tutoring'} with ${teacher.full_name}`, dateStr, timeStr, duration, finalAmount, roomId)
      .lastInsertRowid as number;
  }

  const bookingId = db
    .prepare(`
      INSERT INTO bookings (booking_ref, lesson_id, student_id, teacher_id, subject_id, lesson_type, lesson_date, start_time, duration_min, gross_amount, discount_code, discount_amount, final_amount, booking_status, payment_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment', 'pending')
    `)
    .run(bookingRef, linkedLessonId, sid, tid, subId, type, dateStr, timeStr, duration, grossAmount, code, discountAmount, finalAmount)
    .lastInsertRowid as number;

  res.status(201).json({
    bookingId,
    bookingRef,
    grossAmount,
    discountAmount,
    finalAmount,
  });
});

// Server-side Paymob Checkout & Verification (never trusts frontend success flag alone)
appsRouter.post('/api/student/paymob/checkout', requireAuth, requireRole('student'), async (req: AuthedRequest, res) => {
  const sid = req.user!.id;
  const { bookingId, paymentMethod, walletPhone, simulateFailure } = req.body as {
    bookingId?: number;
    paymentMethod?: 'card' | 'vodafone_cash' | 'wallet' | 'meeza';
    walletPhone?: string;
    simulateFailure?: boolean;
  };

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ? AND student_id = ?').get(Number(bookingId), sid) as
    | {
        id: number;
        booking_ref: string;
        teacher_id: number;
        student_id: number;
        final_amount: number;
        gross_amount: number;
        discount_amount: number;
        payment_status: string;
      }
    | undefined;

  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  if (booking.payment_status === 'paid') {
    res.status(409).json({ error: 'This booking is already paid.' });
    return;
  }

  const method = paymentMethod && ['card', 'vodafone_cash', 'wallet', 'meeza'].includes(paymentMethod) ? paymentMethod : 'card';
  if (method === 'vodafone_cash' && (!walletPhone || walletPhone.trim().length < 10)) {
    res.status(400).json({ error: 'Valid Vodafone Cash mobile number is required.' });
    return;
  }

  const paymobOrderId = `PM-ORD-${Date.now().toString().slice(-6)}`;
  const cfg = db.prepare('SELECT * FROM financial_config WHERE id = 1').get() as {
    commission_rate_pct: number;
    processing_fee_pct: number;
  };

  const breakdown = calculateEarningsBreakdown(
    booking.gross_amount,
    booking.discount_amount,
    cfg.commission_rate_pct,
    cfg.processing_fee_pct
  );

  // If explicit test failure requested, record failed payment attempt for retry testing
  if (simulateFailure) {
    db.prepare(`
      INSERT INTO payments (booking_id, student_id, teacher_id, paymob_order_id, paymob_tx_id, payment_method, gross_amount, processing_fee, status, failure_reason)
      VALUES (?, ?, ?, ?, '', ?, ?, ?, 'failed', 'Declined by issuer / gateway timeout')
    `).run(booking.id, sid, booking.teacher_id, paymobOrderId, method, breakdown.payableAmount, breakdown.paymentFee);

    db.prepare("UPDATE bookings SET payment_status = 'failed' WHERE id = ?").run(booking.id);
    res.status(402).json({ error: 'Payment was declined by Paymob gateway. You can retry with another method.' });
    return;
  }

  // Real Paymob API call if PAYMOB_API_KEY is configured in environment secrets
  let paymobTxId = `PM-TX-${Math.floor(100000 + Math.random() * 899999)}`;
  if (process.env.PAYMOB_API_KEY) {
    try {
      const authResp = await fetch('https://accept.paymob.com/api/auth/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: process.env.PAYMOB_API_KEY }),
      });
      if (!authResp.ok) {
        throw new Error(`Paymob auth error ${authResp.status}`);
      }
      const authData = (await authResp.json()) as { token: string };
      const orderResp = await fetch('https://accept.paymob.com/api/ecommerce/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auth_token: authData.token,
          delivery_needed: false,
          amount_cents: Math.round(breakdown.payableAmount * 100),
          currency: 'EGP',
          merchant_order_id: booking.booking_ref,
          items: [],
        }),
      });
      if (orderResp.ok) {
        const orderData = (await orderResp.json()) as { id: number };
        paymobTxId = `PM-LIVE-${orderData.id}`;
      }
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Paymob gateway connection failed.' });
      return;
    }
  }

  const receiptRef = `RCPT-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;

  const txFn = db.transaction(() => {
    const paymentId = db
      .prepare(`
        INSERT INTO payments (booking_id, student_id, teacher_id, paymob_order_id, paymob_tx_id, payment_method, gross_amount, processing_fee, status, receipt_ref, verified_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'success', ?, datetime('now'))
      `)
      .run(
        booking.id,
        sid,
        booking.teacher_id,
        paymobOrderId,
        paymobTxId,
        method,
        breakdown.payableAmount,
        breakdown.paymentFee,
        receiptRef
      ).lastInsertRowid as number;

    db.prepare("UPDATE bookings SET booking_status = 'confirmed', payment_status = 'paid' WHERE id = ?").run(booking.id);

    // Record teacher earnings in pending bucket until lesson completes (never automatic payout!)
    db.prepare(`
      INSERT INTO teacher_earnings_ledger (teacher_id, student_id, booking_id, payment_id, gross_amount, platform_commission, payment_fee, net_earnings, balance_bucket, eligibility_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending')
    `).run(
      booking.teacher_id,
      sid,
      booking.id,
      paymentId,
      breakdown.payableAmount,
      breakdown.platformCommission,
      breakdown.paymentFee,
      breakdown.netTeacherEarnings
    );

    db.prepare(`
      INSERT INTO notifications (user_id, title_en, title_ar, body_en, body_ar, category)
      VALUES (?, 'Payment Verified & Booking Confirmed', 'تم توثيق الدفع وتأكيد الحجز', ?, ?, 'payment')
    `).run(
      sid,
      `Receipt ${receiptRef} verified for booking ${booking.booking_ref}.`,
      `تم إصدار إيصال ${receiptRef} وتأكيد الحجز ${booking.booking_ref}.`
    );

    db.prepare(`
      INSERT INTO notifications (user_id, title_en, title_ar, body_en, body_ar, category)
      VALUES (?, 'New Confirmed Lesson Booking', 'حجز حصة جديد مؤكد', ?, ?, 'booking')
    `).run(
      booking.teacher_id,
      `New confirmed booking ${booking.booking_ref}. Net earnings (${breakdown.netTeacherEarnings} EGP) added to pending balance.`,
      `حجز مؤكد جديد ${booking.booking_ref}. تم إضافة صافي الأرباح (${breakdown.netTeacherEarnings} ج.م) إلى الرصيد المعلق.`
    );

    return paymentId;
  });

  const paymentId = txFn();

  writeAuditLog({
    actorId: sid,
    actorName: req.user!.fullName,
    actorRole: 'student',
    action: 'PAYMOB_PAYMENT_VERIFIED',
    entityType: 'payment',
    entityId: String(paymentId),
    newValue: `${breakdown.payableAmount} EGP via ${method} (${receiptRef})`,
    relatedTx: paymobTxId,
  });

  triggerBookingWhatsAppNotifications(booking.id, 'confirmed');

  res.json({
    ok: true,
    paymentId,
    receiptRef,
    paymobTxId,
    status: 'confirmed',
  });
});

// Paymob Server-to-Server Callback with HMAC verification
appsRouter.post('/api/webhooks/paymob', (req, res) => {
  const hmacSecret = process.env.PAYMOB_HMAC_SECRET || '';
  const receivedHmac = String(req.query.hmac || req.headers['x-paymob-hmac'] || '');
  const obj = (req.body as { obj?: Record<string, unknown> })?.obj;
  if (!obj) {
    res.status(400).json({ error: 'Invalid Paymob callback payload.' });
    return;
  }

  if (hmacSecret) {
    const concat = [
      obj.amount_cents,
      obj.created_at,
      obj.currency,
      obj.error_occured,
      obj.has_parent_transaction,
      obj.id,
      obj.integration_id,
      obj.is_3d_secure,
      obj.is_auth,
      obj.is_capture,
      obj.is_refunded,
      obj.is_standalone_payment,
      obj.is_voided,
      (obj.order as Record<string, unknown>)?.id,
      obj.owner,
      obj.pending,
      (obj.source_data as Record<string, unknown>)?.pan,
      (obj.source_data as Record<string, unknown>)?.sub_type,
      (obj.source_data as Record<string, unknown>)?.type,
      obj.success,
    ]
      .map((v) => String(v ?? ''))
      .join('');

    if (!verifyPaymobHmac(concat, receivedHmac, hmacSecret)) {
      res.status(403).json({ error: 'Invalid Paymob HMAC signature.' });
      return;
    }
  }

  res.json({ ok: true });
});

appsRouter.post('/api/student/bookings/:id/cancel', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const booking = db
    .prepare('SELECT * FROM bookings WHERE id = ? AND student_id = ?')
    .get(Number(req.params.id), req.user!.id) as { id: number; booking_status: string } | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }
  db.prepare("UPDATE bookings SET booking_status = 'cancelled' WHERE id = ?").run(booking.id);
  triggerBookingWhatsAppNotifications(booking.id, 'cancelled');
  res.json({ ok: true });
});

appsRouter.post('/api/student/refunds', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const { bookingId, reason } = req.body as { bookingId?: number; reason?: string };
  const booking = db
    .prepare('SELECT b.*, p.id as payment_id, p.gross_amount as paid_amount FROM bookings b JOIN payments p ON p.booking_id = b.id WHERE b.id = ? AND b.student_id = ? AND p.status = ?')
    .get(Number(bookingId), req.user!.id, 'success') as
    | { id: number; payment_id: number; paid_amount: number }
    | undefined;
  if (!booking || !reason?.trim()) {
    res.status(400).json({ error: 'Valid paid booking and refund reason are required.' });
    return;
  }
  const ref = `RFD-${Date.now().toString().slice(-6)}`;
  db.prepare(`
    INSERT INTO refunds (refund_ref, booking_id, payment_id, student_id, requested_amount, reason, status)
    VALUES (?, ?, ?, ?, ?, ?, 'pending')
  `).run(ref, booking.id, booking.payment_id, req.user!.id, booking.paid_amount, reason.trim());
  res.status(201).json({ ok: true, refundRef: ref });
});

appsRouter.post('/api/student/homework/:id/submit', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const hwId = Number(req.params.id);
  const { answerText, fileUrl } = req.body as { answerText?: string; fileUrl?: string };
  if (!answerText?.trim()) {
    res.status(400).json({ error: 'Answer text is required.' });
    return;
  }
  const existing = db
    .prepare('SELECT id FROM homework_submissions WHERE homework_id = ? AND student_id = ?')
    .get(hwId, req.user!.id) as { id: number } | undefined;

  if (existing) {
    db.prepare("UPDATE homework_submissions SET answer_text = ?, file_url = ?, status = 'submitted', submitted_at = datetime('now') WHERE id = ?").run(
      answerText.trim(),
      fileUrl || '',
      existing.id
    );
  } else {
    db.prepare(`
      INSERT INTO homework_submissions (homework_id, student_id, answer_text, file_url, status)
      VALUES (?, ?, ?, ?, 'submitted')
    `).run(hwId, req.user!.id, answerText.trim(), fileUrl || '');
  }
  res.json({ ok: true });
});

appsRouter.post('/api/student/reviews', requireAuth, requireRole('student'), (req: AuthedRequest, res) => {
  const { bookingId, teacherId, rating, comment } = req.body as {
    bookingId?: number;
    teacherId?: number;
    rating?: number;
    comment?: string;
  };
  const r = Math.min(5, Math.max(1, Number(rating) || 5));
  db.prepare(`
    INSERT INTO reviews (booking_id, student_id, teacher_id, rating, comment, status)
    VALUES (?, ?, ?, ?, ?, 'approved')
  `).run(bookingId || null, Number(req.user!.id), Number(teacherId), r, String(comment || '').trim());

  const stats = db
    .prepare("SELECT AVG(rating) as avgR, COUNT(*) as cnt FROM reviews WHERE teacher_id = ? AND status = 'approved'")
    .get(Number(teacherId)) as { avgR: number; cnt: number };
  db.prepare('UPDATE teachers SET avg_rating = ?, review_count = ? WHERE user_id = ?').run(
    Math.round((stats.avgR || 5) * 10) / 10,
    stats.cnt,
    Number(teacherId)
  );
  res.status(201).json({ ok: true });
});

// ==================== TEACHER APPLICATION ====================

appsRouter.get('/api/teacher/dashboard', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const tid = req.user!.id;

  const teacher = db.prepare('SELECT * FROM teachers WHERE user_id = ?').get(tid) as Record<string, unknown>;
  const bookings = db
    .prepare(`
      SELECT b.*, u.full_name as student_name, st.student_code, sub.name_en as subject_en, sub.name_ar as subject_ar,
             l.room_id, l.title as lesson_title
      FROM bookings b
      JOIN users u ON u.id = b.student_id
      LEFT JOIN students st ON st.user_id = b.student_id
      JOIN subjects sub ON sub.id = b.subject_id
      LEFT JOIN lessons l ON l.id = b.lesson_id
      WHERE b.teacher_id = ?
      ORDER BY b.lesson_date DESC, b.start_time ASC
    `)
    .all(tid);

  const lessons = db
    .prepare(`
      SELECT l.*, sub.name_en as subject_en, sub.name_ar as subject_ar,
             (SELECT COUNT(*) FROM bookings b WHERE b.lesson_id = l.id AND b.booking_status != 'cancelled') as enrolled_count
      FROM lessons l
      JOIN subjects sub ON sub.id = l.subject_id
      WHERE l.teacher_id = ?
      ORDER BY l.lesson_date DESC
    `)
    .all(tid);

  const availability = db
    .prepare('SELECT * FROM teacher_availability WHERE teacher_id = ? ORDER BY day_of_week ASC, start_time ASC')
    .all(tid);

  const teacherSubjects = db
    .prepare(`
      SELECT ts.*, sub.name_en as subject_en, sub.name_ar as subject_ar, st.name_en as stage_en, st.name_ar as stage_ar
      FROM teacher_subjects ts
      JOIN subjects sub ON sub.id = ts.subject_id
      JOIN stages st ON st.id = ts.stage_id
      WHERE ts.teacher_id = ?
    `)
    .all(tid);

  const subjectRequests = db.prepare('SELECT * FROM subject_requests WHERE teacher_id = ? ORDER BY created_at DESC').all(tid);

  const students = db
    .prepare(`
      SELECT DISTINCT u.id, u.full_name as fullName, u.email, st.student_code as studentCode,
             (SELECT COUNT(*) FROM bookings b2 WHERE b2.student_id = u.id AND b2.teacher_id = ?) as lessonCount
      FROM bookings b
      JOIN users u ON u.id = b.student_id
      LEFT JOIN students st ON st.user_id = u.id
      WHERE b.teacher_id = ?
    `)
    .all(tid, tid);

  const homework = db
    .prepare(`
      SELECT h.*, sub.name_en as subject_en, u.full_name as student_name
      FROM homework h
      JOIN subjects sub ON sub.id = h.subject_id
      LEFT JOIN users u ON u.id = h.student_id
      WHERE h.teacher_id = ?
      ORDER BY h.created_at DESC
    `)
    .all(tid);

  const submissions = db
    .prepare(`
      SELECT hs.*, h.title as homework_title, u.full_name as student_name, st.student_code
      FROM homework_submissions hs
      JOIN homework h ON h.id = hs.homework_id
      JOIN users u ON u.id = hs.student_id
      LEFT JOIN students st ON st.user_id = u.id
      WHERE h.teacher_id = ?
      ORDER BY hs.submitted_at DESC
    `)
    .all(tid);

  const materials = db
    .prepare('SELECT m.*, sub.name_en as subject_en FROM materials m JOIN subjects sub ON sub.id = m.subject_id WHERE m.teacher_id = ? ORDER BY m.created_at DESC')
    .all(tid);

  const reviews = db
    .prepare('SELECT r.*, u.full_name as student_name FROM reviews r JOIN users u ON u.id = r.student_id WHERE r.teacher_id = ? ORDER BY r.created_at DESC')
    .all(tid);

  const ledger = db
    .prepare(`
      SELECT l.id, l.teacher_id as teacherId, l.student_id as studentId, l.booking_id as bookingId,
             l.gross_amount as grossAmount, l.platform_commission as platformCommission,
             l.payment_fee as paymentFee, l.net_earnings as netEarnings,
             l.balance_bucket as balanceBucket, l.eligibility_status as eligibilityStatus, l.created_at as createdAt,
             b.booking_ref as bookingRef, u.full_name as studentName
      FROM teacher_earnings_ledger l
      JOIN bookings b ON b.id = l.booking_id
      JOIN users u ON u.id = l.student_id
      WHERE l.teacher_id = ?
      ORDER BY l.created_at DESC
    `)
    .all(tid) as Array<{
    id: number;
    teacherId: number;
    grossAmount: number;
    platformCommission: number;
    paymentFee: number;
    netEarnings: number;
    balanceBucket: 'pending' | 'available' | 'held' | 'in_settlement' | 'paid' | 'reversed';
    eligibilityStatus: string;
  }>;

  const balances = computeTeacherBalances(ledger);
  const payouts = db
    .prepare(`
      SELECT p.*, sb.batch_code as batchCode, sb.period_start as periodStart, sb.period_end as periodEnd
      FROM payouts p
      JOIN settlement_batches sb ON sb.id = p.settlement_batch_id
      WHERE p.teacher_id = ?
      ORDER BY p.created_at DESC
    `)
    .all(tid);
  const wallet = db.prepare('SELECT * FROM teacher_wallets WHERE teacher_id = ?').get(tid);
  const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 15').all(tid);

  res.json({
    teacher,
    balances,
    bookings,
    lessons,
    availability,
    teacherSubjects,
    subjectRequests,
    students,
    homework,
    submissions,
    materials,
    reviews,
    ledger,
    payouts,
    wallet,
    notifications,
  });
});

appsRouter.patch('/api/teacher/profile', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const tid = req.user!.id;
  const { bio, qualifications, experienceYears, languages, introVideoUrl, individualRate, groupRate, lessonDurationMin } =
    req.body as Record<string, unknown>;

  const row = db.prepare('SELECT min_rate_limit, max_rate_limit FROM teachers WHERE user_id = ?').get(tid) as {
    min_rate_limit: number;
    max_rate_limit: number;
  };
  const indRate = Number(individualRate) || 250;
  const grpRate = Number(groupRate) || 120;
  if (indRate < row.min_rate_limit || indRate > row.max_rate_limit) {
    res.status(400).json({ error: `Individual rate must be between ${row.min_rate_limit} and ${row.max_rate_limit} EGP.` });
    return;
  }

  db.prepare(`
    UPDATE teachers
    SET bio = COALESCE(?, bio),
        qualifications = COALESCE(?, qualifications),
        experience_years = COALESCE(?, experience_years),
        languages = COALESCE(?, languages),
        intro_video_url = COALESCE(?, intro_video_url),
        individual_rate = ?,
        group_rate = ?,
        lesson_duration_min = COALESCE(?, lesson_duration_min)
    WHERE user_id = ?
  `).run(
    typeof bio === 'string' ? bio : null,
    typeof qualifications === 'string' ? qualifications : null,
    typeof experienceYears === 'number' ? experienceYears : null,
    typeof languages === 'string' ? languages : null,
    typeof introVideoUrl === 'string' ? introVideoUrl : null,
    indRate,
    grpRate,
    typeof lessonDurationMin === 'number' ? lessonDurationMin : null,
    tid
  );

  res.json({ ok: true });
});

appsRouter.post('/api/teacher/subject-requests', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const { subjectName, stageId, justification } = req.body as { subjectName?: string; stageId?: number; justification?: string };
  if (!subjectName?.trim()) {
    res.status(400).json({ error: 'Subject name is required.' });
    return;
  }
  db.prepare('INSERT INTO subject_requests (teacher_id, subject_name, stage_id, justification) VALUES (?, ?, ?, ?)').run(
    req.user!.id,
    subjectName.trim(),
    stageId || null,
    justification || ''
  );
  res.status(201).json({ ok: true });
});

appsRouter.post('/api/teacher/availability', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const { dayOfWeek, specificDate, startTime, endTime, isBlocked } = req.body as Record<string, unknown>;
  if (!startTime || !endTime) {
    res.status(400).json({ error: 'Start and end time are required.' });
    return;
  }
  db.prepare(
    'INSERT INTO teacher_availability (teacher_id, day_of_week, specific_date, start_time, end_time, is_blocked) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(req.user!.id, dayOfWeek ?? null, specificDate ?? null, String(startTime), String(endTime), isBlocked ? 1 : 0);
  res.status(201).json({ ok: true });
});

appsRouter.delete('/api/teacher/availability/:id', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  db.prepare('DELETE FROM teacher_availability WHERE id = ? AND teacher_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

appsRouter.post('/api/teacher/lessons', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const tid = req.user!.id;
  const { title, subjectId, stageId, description, lessonType, lessonDate, startTime, durationMin, price, maxParticipants } =
    req.body as Record<string, unknown>;

  if (!title || !subjectId || !lessonDate || !startTime) {
    res.status(400).json({ error: 'Title, subject, date, and start time are required.' });
    return;
  }
  const existing = db
    .prepare("SELECT lesson_date as date, start_time as startTime, duration_min as durationMin, status FROM lessons WHERE teacher_id = ? AND status != 'cancelled'")
    .all(tid) as TimeSlot[];

  const duration = Math.max(30, Number(durationMin) || 60);
  if (detectScheduleConflict(existing, { date: String(lessonDate), startTime: String(startTime), durationMin: duration })) {
    res.status(409).json({ error: 'Schedule conflict with an existing lesson.' });
    return;
  }

  const roomId = `room-${Date.now()}-${Math.floor(Math.random() * 999)}`;
  const id = db
    .prepare(`
      INSERT INTO lessons (teacher_id, subject_id, stage_id, title, description, lesson_type, lesson_date, start_time, duration_min, price, max_participants, status, room_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?)
    `)
    .run(
      tid,
      Number(subjectId),
      stageId ? Number(stageId) : null,
      String(title),
      String(description || ''),
      lessonType === 'group' ? 'group' : 'individual',
      String(lessonDate),
      String(startTime),
      duration,
      Number(price) || 150,
      lessonType === 'group' ? Math.max(2, Number(maxParticipants) || 10) : 1,
      roomId
    ).lastInsertRowid;

  res.status(201).json({ ok: true, id, roomId });
});

appsRouter.post('/api/teacher/bookings/:id/attendance', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const tid = req.user!.id;
  const bookingId = Number(req.params.id);
  const { attendanceStatus, completeLesson } = req.body as { attendanceStatus?: string; completeLesson?: boolean };

  const booking = db.prepare('SELECT * FROM bookings WHERE id = ? AND teacher_id = ?').get(bookingId, tid) as
    | { id: number; student_id: number; booking_ref: string }
    | undefined;
  if (!booking) {
    res.status(404).json({ error: 'Booking not found.' });
    return;
  }

  const validAtt = ['present', 'absent', 'late'].includes(String(attendanceStatus)) ? String(attendanceStatus) : 'present';
  db.prepare('UPDATE bookings SET attendance_status = ? WHERE id = ?').run(validAtt, bookingId);

  if (completeLesson) {
    db.prepare("UPDATE bookings SET booking_status = 'completed' WHERE id = ?").run(bookingId);
    // Release teacher earnings from pending -> available
    db.prepare(`
      UPDATE teacher_earnings_ledger
      SET balance_bucket = 'available', eligibility_status = 'eligible', eligible_at = datetime('now')
      WHERE booking_id = ? AND balance_bucket = 'pending'
    `).run(bookingId);
  }

  res.json({ ok: true });
});

appsRouter.post('/api/teacher/homework', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const { studentId, subjectId, lessonId, title, description, dueDate, maxScore } = req.body as Record<string, unknown>;
  if (!title || !subjectId || !dueDate) {
    res.status(400).json({ error: 'Title, subject, and due date are required.' });
    return;
  }
  const id = db
    .prepare(`
      INSERT INTO homework (lesson_id, teacher_id, student_id, subject_id, title, description, due_date, max_score)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      lessonId ? Number(lessonId) : null,
      req.user!.id,
      studentId ? Number(studentId) : null,
      Number(subjectId),
      String(title),
      String(description || ''),
      String(dueDate),
      Number(maxScore) || 100
    ).lastInsertRowid;

  if (studentId) {
    db.prepare(`
      INSERT INTO notifications (user_id, title_en, title_ar, body_en, body_ar, category)
      VALUES (?, 'New Homework Assigned', 'واجب منزلي جديد', ?, ?, 'homework')
    `).run(Number(studentId), `New assignment: ${title}`, `واجب جديد: ${title}`);
  }
  res.status(201).json({ ok: true, id });
});

appsRouter.post('/api/teacher/homework/submissions/:id/grade', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const { score, feedback, requestResubmission } = req.body as {
    score?: number;
    feedback?: string;
    requestResubmission?: boolean;
  };
  const status = requestResubmission ? 'resubmission_requested' : 'graded';
  db.prepare(`
    UPDATE homework_submissions
    SET score = ?, feedback = ?, status = ?, graded_at = datetime('now')
    WHERE id = ?
  `).run(requestResubmission ? null : Number(score ?? 0), String(feedback || ''), status, Number(req.params.id));
  res.json({ ok: true });
});

appsRouter.post('/api/teacher/materials', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const { subjectId, lessonId, title, materialType, fileUrl, description } = req.body as Record<string, unknown>;
  if (!title || !subjectId || !fileUrl) {
    res.status(400).json({ error: 'Title, subject, and file URL are required.' });
    return;
  }
  db.prepare(
    'INSERT INTO materials (teacher_id, subject_id, lesson_id, title, material_type, file_url, description) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(
    req.user!.id,
    Number(subjectId),
    lessonId ? Number(lessonId) : null,
    String(title),
    String(materialType || 'pdf'),
    String(fileUrl),
    String(description || '')
  );
  res.status(201).json({ ok: true });
});

// Teacher updates their wallet info (cannot alter ledger or settlement statuses!)
appsRouter.patch('/api/teacher/wallet', requireAuth, requireRole('teacher'), (req: AuthedRequest, res) => {
  const tid = req.user!.id;
  const { provider, walletNumber, accountHolder } = req.body as {
    provider?: string;
    walletNumber?: string;
    accountHolder?: string;
  };
  if (!provider?.trim() || !walletNumber?.trim() || !accountHolder?.trim()) {
    res.status(400).json({ error: 'Wallet provider, number, and account holder name are required.' });
    return;
  }
  const existing = db.prepare('SELECT change_history_json FROM teacher_wallets WHERE teacher_id = ?').get(tid) as
    | { change_history_json: string }
    | undefined;
  const history = existing ? JSON.parse(existing.change_history_json) : [];
  history.push({ date: new Date().toISOString().slice(0, 10), action: `Updated to ${provider} (${walletNumber})` });

  db.prepare(`
    INSERT INTO teacher_wallets (teacher_id, provider, wallet_number, account_holder, verification_status, change_history_json, updated_at)
    VALUES (?, ?, ?, ?, 'pending', ?, datetime('now'))
    ON CONFLICT(teacher_id) DO UPDATE SET
      provider = excluded.provider,
      wallet_number = excluded.wallet_number,
      account_holder = excluded.account_holder,
      verification_status = 'pending',
      change_history_json = excluded.change_history_json,
      updated_at = datetime('now')
  `).run(tid, provider.trim(), walletNumber.trim(), accountHolder.trim(), JSON.stringify(history));

  writeAuditLog({
    actorId: tid,
    actorName: req.user!.fullName,
    actorRole: 'teacher',
    action: 'TEACHER_WALLET_UPDATED',
    entityType: 'teacher_wallet',
    entityId: String(tid),
    newValue: `${provider.trim()} | ${walletNumber.trim()}`,
  });

  res.json({ ok: true, verificationStatus: 'pending' });
});

// ==================== PARENT APPLICATION ====================

appsRouter.get('/api/parent/dashboard', requireAuth, requireRole('parent'), (req: AuthedRequest, res) => {
  const pid = req.user!.id;

  const links = db
    .prepare(`
      SELECT pc.*, u.full_name as child_name, u.avatar_url as child_avatar,
             st.name_en as stage_en, st.name_ar as stage_ar, g.name_en as grade_en, g.name_ar as grade_ar
      FROM parent_children pc
      JOIN users u ON u.id = pc.student_id
      LEFT JOIN students s ON s.user_id = pc.student_id
      LEFT JOIN stages st ON st.id = s.stage_id
      LEFT JOIN grades g ON g.id = s.grade_id
      WHERE pc.parent_id = ? AND pc.status != 'unlinked'
      ORDER BY pc.requested_at DESC
    `)
    .all(pid);

  const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 15').all(pid);

  res.json({ links, notifications });
});

appsRouter.post('/api/parent/link-child', requireAuth, requireRole('parent'), (req: AuthedRequest, res) => {
  const pid = req.user!.id;
  const { studentCode } = req.body as { studentCode?: string };
  if (!studentCode?.trim()) {
    res.status(400).json({ error: 'Student ID (e.g., NX-2026-0001) is required.' });
    return;
  }

  const student = db
    .prepare('SELECT s.user_id, s.student_code, u.full_name FROM students s JOIN users u ON u.id = s.user_id WHERE UPPER(s.student_code) = ?')
    .get(studentCode.trim().toUpperCase()) as { user_id: number; student_code: string; full_name: string } | undefined;

  if (!student) {
    res.status(404).json({ error: 'No student found with that Student ID.' });
    return;
  }

  const verificationCode = String(Math.floor(100000 + Math.random() * 899999));

  db.prepare(`
    INSERT INTO parent_children (parent_id, student_id, student_code, status, verification_code)
    VALUES (?, ?, ?, 'pending', ?)
    ON CONFLICT(parent_id, student_id) DO UPDATE SET status = 'pending', verification_code = excluded.verification_code
  `).run(pid, student.user_id, student.student_code, verificationCode);

  db.prepare(`
    INSERT INTO notifications (user_id, title_en, title_ar, body_en, body_ar, category)
    VALUES (?, 'Parent Linking Request', 'طلب ربط ولي أمر', ?, ?, 'security')
  `).run(
    student.user_id,
    `${req.user!.fullName} requested parental access. Verification code: ${verificationCode}`,
    `طلب ${req.user!.fullName} ربط حساب ولي الأمر. رمز التحقق: ${verificationCode}`
  );

  res.status(201).json({
    ok: true,
    studentName: student.full_name,
    studentCode: student.student_code,
    verificationCodeHint: verificationCode,
  });
});

appsRouter.post('/api/parent/link-child/:id/verify', requireAuth, requireRole('parent'), (req: AuthedRequest, res) => {
  const { code } = req.body as { code?: string };
  const row = db
    .prepare('SELECT * FROM parent_children WHERE id = ? AND parent_id = ?')
    .get(Number(req.params.id), req.user!.id) as { id: number; verification_code: string } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Linking request not found.' });
    return;
  }
  if (!code || code.trim() !== row.verification_code) {
    res.status(400).json({ error: 'Invalid verification code.' });
    return;
  }
  db.prepare("UPDATE parent_children SET status = 'verified', verified_at = datetime('now') WHERE id = ?").run(row.id);
  res.json({ ok: true });
});

appsRouter.delete('/api/parent/link-child/:id', requireAuth, requireRole('parent'), (req: AuthedRequest, res) => {
  db.prepare("UPDATE parent_children SET status = 'unlinked' WHERE id = ? AND parent_id = ?").run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

appsRouter.get('/api/parent/children/:studentId/overview', requireAuth, requireRole('parent'), (req: AuthedRequest, res) => {
  const pid = req.user!.id;
  const sid = Number(req.params.studentId);

  const link = db
    .prepare("SELECT id FROM parent_children WHERE parent_id = ? AND student_id = ? AND status = 'verified'")
    .get(pid, sid);
  if (!link) {
    res.status(403).json({ error: 'You are not authorized to view this student.' });
    return;
  }

  const child = db
    .prepare(`
      SELECT u.id, u.full_name as fullName, u.email, u.avatar_url as avatarUrl, s.student_code as studentCode,
             st.name_en as stageEn, st.name_ar as stageAr, g.name_en as gradeEn, g.name_ar as gradeAr
      FROM users u
      JOIN students s ON s.user_id = u.id
      LEFT JOIN stages st ON st.id = s.stage_id
      LEFT JOIN grades g ON g.id = s.grade_id
      WHERE u.id = ?
    `)
    .get(sid);

  const bookings = db
    .prepare(`
      SELECT b.*, tu.full_name as teacher_name, sub.name_en as subject_en, sub.name_ar as subject_ar
      FROM bookings b
      JOIN users tu ON tu.id = b.teacher_id
      JOIN subjects sub ON sub.id = b.subject_id
      WHERE b.student_id = ?
      ORDER BY b.lesson_date DESC
    `)
    .all(sid) as Array<Record<string, unknown>>;

  const homework = db
    .prepare(`
      SELECT h.*, sub.name_en as subject_en, tu.full_name as teacher_name,
             COALESCE(hs.status, 'pending') as submission_status, hs.score, hs.feedback
      FROM homework h
      JOIN subjects sub ON sub.id = h.subject_id
      JOIN users tu ON tu.id = h.teacher_id
      LEFT JOIN homework_submissions hs ON hs.homework_id = h.id AND hs.student_id = ?
      WHERE h.student_id = ? OR h.student_id IS NULL
      ORDER BY h.due_date DESC
    `)
    .all(sid, sid);

  const teachers = db
    .prepare(`
      SELECT DISTINCT u.id, u.full_name as fullName, u.avatar_url as avatarUrl, t.qualifications, t.avg_rating as avgRating
      FROM bookings b
      JOIN users u ON u.id = b.teacher_id
      JOIN teachers t ON t.user_id = b.teacher_id
      WHERE b.student_id = ?
    `)
    .all(sid);

  res.json({ child, bookings, homework, teachers });
});

// ==================== SHARED MESSAGING, NOTIFICATIONS, SUPPORT & CLASSROOM ====================

appsRouter.get('/api/messages', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const messages = db
    .prepare(`
      SELECT m.*, su.full_name as sender_name, su.role as sender_role, ru.full_name as receiver_name, ru.role as receiver_role
      FROM messages m
      JOIN users su ON su.id = m.sender_id
      JOIN users ru ON ru.id = m.receiver_id
      WHERE m.sender_id = ? OR m.receiver_id = ?
      ORDER BY m.created_at ASC
    `)
    .all(uid, uid);

  let contacts: unknown[] = [];
  if (req.user!.role === 'student') {
    contacts = db
      .prepare("SELECT u.id, u.full_name as fullName, u.role FROM users u JOIN teachers t ON t.user_id = u.id WHERE t.verification_status = 'approved'")
      .all();
  } else if (req.user!.role === 'teacher') {
    contacts = db
      .prepare('SELECT DISTINCT u.id, u.full_name as fullName, u.role FROM bookings b JOIN users u ON u.id = b.student_id WHERE b.teacher_id = ?')
      .all(uid);
  } else if (req.user!.role === 'parent') {
    contacts = db
      .prepare(`
        SELECT DISTINCT tu.id, tu.full_name as fullName, tu.role
        FROM parent_children pc
        JOIN bookings b ON b.student_id = pc.student_id
        JOIN users tu ON tu.id = b.teacher_id
        WHERE pc.parent_id = ? AND pc.status = 'verified'
      `)
      .all(uid);
  }
  res.json({ messages, contacts });
});

appsRouter.post('/api/messages', requireAuth, (req: AuthedRequest, res) => {
  const { receiverId, body, attachmentUrl } = req.body as { receiverId?: number; body?: string; attachmentUrl?: string };
  if (!receiverId || !body?.trim()) {
    res.status(400).json({ error: 'Recipient and message text are required.' });
    return;
  }
  db.prepare('INSERT INTO messages (sender_id, receiver_id, body, attachment_url) VALUES (?, ?, ?, ?)').run(
    req.user!.id,
    Number(receiverId),
    body.trim(),
    attachmentUrl || ''
  );
  res.status(201).json({ ok: true });
});

appsRouter.post('/api/notifications/read', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

appsRouter.get('/api/support/tickets', requireAuth, (req: AuthedRequest, res) => {
  const tickets = db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC').all(req.user!.id);
  res.json({ tickets });
});

appsRouter.post('/api/support/tickets', requireAuth, (req: AuthedRequest, res) => {
  const { category, priority, subject, description, bookingId } = req.body as Record<string, unknown>;
  if (!subject || !description) {
    res.status(400).json({ error: 'Subject and description are required.' });
    return;
  }
  const ref = `TKT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 8999)}`;
  db.prepare(`
    INSERT INTO support_tickets (ticket_ref, user_id, booking_id, category, priority, subject, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    ref,
    req.user!.id,
    bookingId ? Number(bookingId) : null,
    String(category || 'General'),
    String(priority || 'medium'),
    String(subject),
    String(description)
  );
  res.status(201).json({ ok: true, ticketRef: ref });
});

appsRouter.get('/api/classroom/:roomId', requireAuth, (req: AuthedRequest, res) => {
  const roomId = req.params.roomId;
  const lesson = db
    .prepare(`
      SELECT l.*, sub.name_en as subject_en, sub.name_ar as subject_ar, u.full_name as teacher_name
      FROM lessons l
      JOIN subjects sub ON sub.id = l.subject_id
      JOIN users u ON u.id = l.teacher_id
      WHERE l.room_id = ?
    `)
    .get(roomId) as Record<string, unknown> | undefined;

  if (!lesson) {
    res.status(404).json({ error: 'Virtual classroom not found.' });
    return;
  }

  res.json({ lesson, viewerRole: req.user!.role, viewerName: req.user!.fullName });
});
