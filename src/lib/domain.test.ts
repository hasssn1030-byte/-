import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateStudentCode,
  calculateEarningsBreakdown,
  detectScheduleConflict,
  computeTeacherBalances,
  buildSettlementBatchSummary,
  validatePayoutStateTransition,
  hasAdminPermission,
  isWithinQuietHours,
} from './domain';

test('generateStudentCode formats deterministic student IDs', () => {
  assert.equal(generateStudentCode(1, 2026), 'NX-2026-0001');
  assert.equal(generateStudentCode(142, 2026), 'NX-2026-0142');
});

test('calculateEarningsBreakdown computes commission, fee, and net teacher earnings accurately', () => {
  const res = calculateEarningsBreakdown(500, 50, 15, 2.5);
  assert.equal(res.payableAmount, 450);
  assert.equal(res.platformCommission, 67.5);
  assert.equal(res.paymentFee, 11.25);
  assert.equal(res.netTeacherEarnings, 371.25);
});

test('detectScheduleConflict prevents overlapping lessons and ignores cancelled slots', () => {
  const existing = [
    { date: '2026-12-10', startTime: '14:00', durationMin: 60, status: 'confirmed' },
    { date: '2026-12-10', startTime: '16:00', durationMin: 60, status: 'cancelled' },
  ];
  assert.equal(detectScheduleConflict(existing, { date: '2026-12-10', startTime: '14:30', durationMin: 60 }), true);
  assert.equal(detectScheduleConflict(existing, { date: '2026-12-10', startTime: '15:00', durationMin: 60 }), false);
  assert.equal(detectScheduleConflict(existing, { date: '2026-12-10', startTime: '16:00', durationMin: 60 }), false);
});

test('computeTeacherBalances separates buckets without double counting', () => {
  const balances = computeTeacherBalances([
    { id: 1, teacherId: 2, grossAmount: 200, platformCommission: 30, paymentFee: 5, netEarnings: 165, balanceBucket: 'pending', eligibilityStatus: 'pending' },
    { id: 2, teacherId: 2, grossAmount: 200, platformCommission: 30, paymentFee: 5, netEarnings: 165, balanceBucket: 'available', eligibilityStatus: 'eligible' },
    { id: 3, teacherId: 2, grossAmount: 200, platformCommission: 30, paymentFee: 5, netEarnings: 165, balanceBucket: 'in_settlement', eligibilityStatus: 'eligible' },
    { id: 4, teacherId: 2, grossAmount: 200, platformCommission: 30, paymentFee: 5, netEarnings: 165, balanceBucket: 'paid', eligibilityStatus: 'eligible' },
    { id: 5, teacherId: 2, grossAmount: 200, platformCommission: 30, paymentFee: 5, netEarnings: 165, balanceBucket: 'reversed', eligibilityStatus: 'refunded' },
  ]);
  assert.equal(balances.pending, 165);
  assert.equal(balances.available, 165);
  assert.equal(balances.inSettlement, 165);
  assert.equal(balances.paid, 165);
  assert.equal(balances.reversed, 165);
  assert.equal(balances.totalEarned, 660);
});

test('buildSettlementBatchSummary enforces minimum threshold and groups by teacher', () => {
  const summary = buildSettlementBatchSummary(
    [
      { id: 1, teacherId: 10, teacherName: 'Dr. Tariq', grossAmount: 300, platformCommission: 45, paymentFee: 7.5, netEarnings: 247.5, balanceBucket: 'available', eligibilityStatus: 'eligible' },
      { id: 2, teacherId: 10, teacherName: 'Dr. Tariq', grossAmount: 300, platformCommission: 45, paymentFee: 7.5, netEarnings: 247.5, balanceBucket: 'available', eligibilityStatus: 'eligible' },
      { id: 3, teacherId: 11, teacherName: 'Ms. Salma', grossAmount: 100, platformCommission: 15, paymentFee: 2.5, netEarnings: 82.5, balanceBucket: 'available', eligibilityStatus: 'eligible' },
    ],
    200
  );
  assert.equal(summary.eligibleGroups.length, 1);
  assert.equal(summary.excludedGroups.length, 1);
  assert.equal(summary.totalNet, 495);
});

test('validatePayoutStateTransition enforces segregation of duties and verification before PAID', () => {
  // Cannot jump directly from pending to paid
  const direct = validatePayoutStateTransition({
    currentStatus: 'pending',
    nextStatus: 'paid',
    actorId: 99,
    transferOperatorId: 50,
  });
  assert.equal(direct.ok, false);

  // Transfer operator cannot verify their own payout
  const selfVerify = validatePayoutStateTransition({
    currentStatus: 'verification_required',
    nextStatus: 'paid',
    actorId: 50,
    transferOperatorId: 50,
  });
  assert.equal(selfVerify.ok, false);

  // Independent reviewer succeeds
  const valid = validatePayoutStateTransition({
    currentStatus: 'verification_required',
    nextStatus: 'paid',
    actorId: 99,
    transferOperatorId: 50,
    settlementApprovedBy: 40,
  });
  assert.equal(valid.ok, true);
});

test('hasAdminPermission supports Super Admin wildcard and scoped permissions', () => {
  assert.equal(hasAdminPermission(['*'], 'finance:approve'), true);
  assert.equal(hasAdminPermission(['finance:view', 'finance:approve'], 'finance:approve'), true);
  assert.equal(hasAdminPermission(['finance:view'], 'finance:approve'), false);
});

test('isWithinQuietHours handles daytime and overnight windows', () => {
  assert.equal(isWithinQuietHours('23:30', '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours('06:15', '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours('14:00', '22:00', '07:00'), false);
});
