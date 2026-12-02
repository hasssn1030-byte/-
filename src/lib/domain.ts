import crypto from 'node:crypto';

export interface TimeSlot {
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  durationMin: number;
  status?: string;
}

export interface LedgerEntryInput {
  id: number;
  teacherId: number;
  teacherName?: string;
  grossAmount: number;
  platformCommission: number;
  paymentFee: number;
  netEarnings: number;
  balanceBucket: 'pending' | 'available' | 'held' | 'in_settlement' | 'paid' | 'reversed';
  eligibilityStatus: string;
}

export interface EarningsBreakdown {
  grossAmount: number;
  discountAmount: number;
  payableAmount: number;
  platformCommission: number;
  paymentFee: number;
  netTeacherEarnings: number;
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function generateStudentCode(sequenceNumber: number, year = new Date().getFullYear()): string {
  const padded = String(Math.max(1, sequenceNumber)).padStart(4, '0');
  return `NX-${year}-${padded}`;
}

export function calculateEarningsBreakdown(
  grossAmount: number,
  discountAmount: number,
  commissionRatePct: number,
  processingFeePct: number
): EarningsBreakdown {
  const safeGross = Math.max(0, roundMoney(grossAmount));
  const safeDiscount = Math.min(safeGross, Math.max(0, roundMoney(discountAmount)));
  const payableAmount = roundMoney(safeGross - safeDiscount);
  const platformCommission = roundMoney((payableAmount * Math.max(0, commissionRatePct)) / 100);
  const paymentFee = roundMoney((payableAmount * Math.max(0, processingFeePct)) / 100);
  const netTeacherEarnings = Math.max(0, roundMoney(payableAmount - platformCommission - paymentFee));

  return {
    grossAmount: safeGross,
    discountAmount: safeDiscount,
    payableAmount,
    platformCommission,
    paymentFee,
    netTeacherEarnings,
  };
}

export function timeToMinutes(hhmm: string): number {
  const parts = hhmm.split(':');
  if (parts.length !== 2) return -1;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

export function detectScheduleConflict(existingSlots: TimeSlot[], candidate: TimeSlot): boolean {
  const candStart = timeToMinutes(candidate.startTime);
  if (candStart < 0 || candidate.durationMin <= 0) return true;
  const candEnd = candStart + candidate.durationMin;

  for (const slot of existingSlots) {
    if (slot.status === 'cancelled' || slot.status === 'rejected') continue;
    if (slot.date !== candidate.date) continue;
    const slotStart = timeToMinutes(slot.startTime);
    if (slotStart < 0) continue;
    const slotEnd = slotStart + slot.durationMin;
    if (candStart < slotEnd && candEnd > slotStart) {
      return true;
    }
  }
  return false;
}

export interface BalanceSummary {
  pending: number;
  available: number;
  held: number;
  inSettlement: number;
  paid: number;
  reversed: number;
  totalEarned: number;
}

export function computeTeacherBalances(entries: LedgerEntryInput[]): BalanceSummary {
  const summary: BalanceSummary = {
    pending: 0,
    available: 0,
    held: 0,
    inSettlement: 0,
    paid: 0,
    reversed: 0,
    totalEarned: 0,
  };

  for (const entry of entries) {
    const net = roundMoney(entry.netEarnings);
    switch (entry.balanceBucket) {
      case 'pending':
        summary.pending = roundMoney(summary.pending + net);
        break;
      case 'available':
        summary.available = roundMoney(summary.available + net);
        break;
      case 'held':
        summary.held = roundMoney(summary.held + net);
        break;
      case 'in_settlement':
        summary.inSettlement = roundMoney(summary.inSettlement + net);
        break;
      case 'paid':
        summary.paid = roundMoney(summary.paid + net);
        break;
      case 'reversed':
        summary.reversed = roundMoney(summary.reversed + net);
        break;
    }
    if (entry.balanceBucket !== 'reversed') {
      summary.totalEarned = roundMoney(summary.totalEarned + net);
    }
  }

  return summary;
}

export interface TeacherSettlementGroup {
  teacherId: number;
  teacherName: string;
  entryIds: number[];
  lessonCount: number;
  totalGross: number;
  totalCommission: number;
  totalFees: number;
  totalNet: number;
  eligibleForPayout: boolean;
  exceptionReason?: string;
}

export function buildSettlementBatchSummary(
  entries: LedgerEntryInput[],
  minPayoutThreshold: number
): {
  groups: TeacherSettlementGroup[];
  eligibleGroups: TeacherSettlementGroup[];
  excludedGroups: TeacherSettlementGroup[];
  totalGross: number;
  totalCommission: number;
  totalFees: number;
  totalNet: number;
} {
  const byTeacher = new Map<number, TeacherSettlementGroup>();

  for (const entry of entries) {
    if (entry.balanceBucket !== 'available' || entry.eligibilityStatus !== 'eligible') {
      continue;
    }
    const existing = byTeacher.get(entry.teacherId) ?? {
      teacherId: entry.teacherId,
      teacherName: entry.teacherName ?? `Teacher #${entry.teacherId}`,
      entryIds: [],
      lessonCount: 0,
      totalGross: 0,
      totalCommission: 0,
      totalFees: 0,
      totalNet: 0,
      eligibleForPayout: false,
    };
    existing.entryIds.push(entry.id);
    existing.lessonCount += 1;
    existing.totalGross = roundMoney(existing.totalGross + entry.grossAmount);
    existing.totalCommission = roundMoney(existing.totalCommission + entry.platformCommission);
    existing.totalFees = roundMoney(existing.totalFees + entry.paymentFee);
    existing.totalNet = roundMoney(existing.totalNet + entry.netEarnings);
    byTeacher.set(entry.teacherId, existing);
  }

  const groups = Array.from(byTeacher.values()).map((g) => {
    if (g.totalNet < minPayoutThreshold) {
      return {
        ...g,
        eligibleForPayout: false,
        exceptionReason: `Below minimum payout threshold (${minPayoutThreshold})`,
      };
    }
    return { ...g, eligibleForPayout: true };
  });

  const eligibleGroups = groups.filter((g) => g.eligibleForPayout);
  const excludedGroups = groups.filter((g) => !g.eligibleForPayout);

  return {
    groups,
    eligibleGroups,
    excludedGroups,
    totalGross: roundMoney(eligibleGroups.reduce((s, g) => s + g.totalGross, 0)),
    totalCommission: roundMoney(eligibleGroups.reduce((s, g) => s + g.totalCommission, 0)),
    totalFees: roundMoney(eligibleGroups.reduce((s, g) => s + g.totalFees, 0)),
    totalNet: roundMoney(eligibleGroups.reduce((s, g) => s + g.totalNet, 0)),
  };
}

export function validatePayoutStateTransition(params: {
  currentStatus: string;
  nextStatus: string;
  actorId: number;
  transferOperatorId?: number | null;
  settlementApprovedBy?: number | null;
}): { ok: boolean; error?: string } {
  const { currentStatus, nextStatus, actorId, transferOperatorId, settlementApprovedBy } = params;

  const allowedTransitions: Record<string, string[]> = {
    pending: ['processing', 'verification_required', 'rejected', 'failed'],
    processing: ['verification_required', 'failed', 'rejected'],
    verification_required: ['paid', 'rejected', 'partial', 'failed'],
    paid: ['reversed'],
    partial: ['verification_required', 'paid', 'reversed'],
    failed: ['processing', 'pending'],
    rejected: ['pending'],
    reversed: [],
  };

  const allowed = allowedTransitions[currentStatus] ?? [];
  if (!allowed.includes(nextStatus)) {
    return {
      ok: false,
      error: `Invalid payout transition from '${currentStatus}' to '${nextStatus}'.`,
    };
  }

  if (nextStatus === 'paid') {
    if (currentStatus !== 'verification_required' && currentStatus !== 'partial') {
      return {
        ok: false,
        error: 'Payout can only become PAID after independent verification.',
      };
    }
    if (transferOperatorId && transferOperatorId === actorId) {
      return {
        ok: false,
        error: 'Segregation of duties violation: Transfer operator cannot verify their own payout.',
      };
    }
    if (settlementApprovedBy && settlementApprovedBy === actorId) {
      return {
        ok: false,
        error: 'Segregation of duties violation: Settlement approver must be separate from payout verifier.',
      };
    }
  }

  return { ok: true };
}

export function hasAdminPermission(userPermissions: string[], requiredPermission: string): boolean {
  if (userPermissions.includes('*')) return true;
  if (userPermissions.includes(requiredPermission)) return true;
  const [domain] = requiredPermission.split(':');
  if (domain && userPermissions.includes(`${domain}:*`)) return true;
  return false;
}

export function isWithinQuietHours(
  currentHHMM: string,
  startHHMM: string | null,
  endHHMM: string | null
): boolean {
  if (!startHHMM || !endHHMM) return false;
  const current = timeToMinutes(currentHHMM);
  const start = timeToMinutes(startHHMM);
  const end = timeToMinutes(endHHMM);
  if (current < 0 || start < 0 || end < 0) return false;
  if (start === end) return false;
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight quiet hours e.g. 22:00 -> 07:00
  return current >= start || current < end;
}

export function verifyPaymobHmac(concatenatedFields: string, receivedHmac: string, secret: string): boolean {
  if (!secret || !receivedHmac) return false;
  const computed = crypto.createHmac('sha512', secret).update(concatenatedFields).digest('hex');
  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(receivedHmac.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
