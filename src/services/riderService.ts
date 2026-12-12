import {
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import {
  Rider,
  RiderAccountMapping,
  RiderAssignment,
  RiderAssignmentStatus,
  RiderCashLedgerEntry,
  RiderFinancialLedgerEntry,
  RiderOpsConfig,
  RiderOvertimeRequest,
  RiderSlot,
  RiderSlotBooking,
  RiderStatus,
} from '../types/rider';

export const DEFAULT_CONFIG: RiderOpsConfig = {
  defaultFullTimeSalary: 15000,
  defaultShiftStartTime: '10:00',
  defaultShiftEndTime: '21:00',
  defaultBreakMinutes: 45,
  defaultWorkingDays: [0, 1, 2, 3, 4, 5],
  overtimeRiderPct: 80,
  partTimeRiderPct: 90,
  payoutBaseRs: 15,
  payoutPerKmAfter1KmRs: 4,
  payoutMaxDistanceBonusRs: 16,
  payoutFullTimeMinRs: 20,
  payoutFullTimeMaxRs: 35,
  payoutOvertimeMaxRs: 50,
  payoutPartTimeMinRs: 20,
  payoutPartTimeMaxRs: 50,
  nightShiftStartTime: '21:00',
  nightShiftEndTime: '00:00',
  payoutNightMinRs: 30,
  payoutNightMaxRs: 60,
  assignmentAckTimeoutSeconds: 120,
  missedAssignmentPenaltyRs: 50,
  slotCancellationWindowMinutes: 60,
  zones: ['Hetauda Central', 'Hetauda Main Road', 'Chaughada', 'Hatiya', 'Basamadi', 'TCN Road'],
};

export function toSafeNumber(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function formatRs(val: unknown): string {
  return `Rs. ${Math.round(toSafeNumber(val, 0)).toLocaleString('en-NP')}`;
}

export function todayDateString(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function timeStringToMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

export function isTimeWithinRange(nowMins: number, startHHMM: string, endHHMM: string): boolean {
  const s = timeStringToMinutes(startHHMM);
  const e = endHHMM === '00:00' ? 24 * 60 : timeStringToMinutes(endHHMM);
  if (e >= s) return nowMins >= s && nowMins <= e;
  return nowMins >= s || nowMins <= e;
}

export function buildRiderAuthEmail(usernameOrEmail: string): string {
  const trimmed = usernameOrEmail.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const clean = trimmed.replace(/[^a-z0-9._-]/g, '');
  return `${clean}@rider.gozi.app`;
}

export async function signInRiderWithUsername(usernameOrEmail: string, password: string): Promise<{
  rider: Rider;
  account: RiderAccountMapping;
}> {
  const email = buildRiderAuthEmail(usernameOrEmail);
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, email, password);
  } catch (err: any) {
    const code = err?.code || '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found'
    ) {
      throw new Error(`Invalid username/email or password (${email}).`);
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Too many failed attempts. Please wait a minute and try again.');
    }
    throw new Error(err?.message || 'Authentication failed.');
  }

  const accSnap = await getDoc(doc(db, 'riderAccounts', cred.user.uid));
  if (!accSnap.exists()) {
    await signOut(auth);
    throw new Error('This account is not registered as a Gozi Rider.');
  }
  const account = accSnap.data() as RiderAccountMapping;
  if (!account.isActive) {
    await signOut(auth);
    throw new Error('Your rider account has been suspended. Contact Gozi Ops.');
  }

  const riderSnap = await getDoc(doc(db, 'riders', account.riderId));
  if (!riderSnap.exists()) {
    await signOut(auth);
    throw new Error('Rider profile not found.');
  }
  const rider = { id: riderSnap.id, ...(riderSnap.data() as Omit<Rider, 'id'>) };
  if (!rider.isActive) {
    await signOut(auth);
    throw new Error('Your rider profile is currently suspended.');
  }

  const nowIso = new Date().toISOString();
  await Promise.all([
    updateDoc(doc(db, 'riderAccounts', cred.user.uid), { lastLoginAt: nowIso, updatedAt: nowIso }),
    updateDoc(doc(db, 'riders', rider.id), { lastLoginAt: nowIso, updatedAt: nowIso }),
  ]).catch(() => {});

  return { rider, account };
}

export async function completeFirstLoginPasswordChange(params: {
  newPassword: string;
  riderId: string;
  uid: string;
}): Promise<void> {
  if (!auth.currentUser) throw new Error('Not signed in.');
  if (params.newPassword.length < 6) throw new Error('Password must be at least 6 characters.');

  await updatePassword(auth.currentUser, params.newPassword);
  const nowIso = new Date().toISOString();
  await Promise.all([
    updateDoc(doc(db, 'riderAccounts', params.uid), { mustChangePassword: false, updatedAt: nowIso }),
    updateDoc(doc(db, 'riders', params.riderId), { mustChangePassword: false, updatedAt: nowIso }),
  ]);
}

export function canRiderGoOnline(params: {
  rider: Rider;
  todayBookings: RiderSlotBooking[];
  todayOvertime: RiderOvertimeRequest[];
  config: RiderOpsConfig;
}): { allowed: boolean; reason?: string; isOvertime: boolean } {
  const { rider, config } = params;
  if (!rider.isActive) return { allowed: false, reason: 'Account suspended', isOvertime: false };

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const type = rider.riderType || 'PART_TIME';

  if (type === 'FULL_TIME') {
    const target = toSafeNumber((rider as any).dailyDeliveryTarget, 12);
    const hitTarget = toSafeNumber(rider.todayDeliveries, 0) >= target;
    const workingDays = rider.workingDays || config.defaultWorkingDays;
    const start = rider.shiftStartTime || config.defaultShiftStartTime;
    const end = rider.shiftEndTime || config.defaultShiftEndTime;

    if (workingDays.includes(now.getDay()) && isTimeWithinRange(nowMins, start, end)) {
      return { allowed: true, isOvertime: hitTarget };
    }

    if (hitTarget) {
      return { allowed: true, isOvertime: true };
    }

    return {
      allowed: false,
      reason: `Shift hours are ${start} - ${end}. Complete ${target} orders/day to unlock extra-order bonuses.`,
      isOvertime: false,
    };
  }

  const activeBooking = params.todayBookings.find(
    (b) => b.status === 'BOOKED' && isTimeWithinRange(nowMins, b.startTime, b.endTime)
  );
  if (activeBooking) return { allowed: true, isOvertime: false };

  return {
    allowed: false,
    reason: 'Reserve an active time slot in Account -> Slots before going online.',
    isOvertime: false,
  };
}

export async function toggleRiderOnlineStatus(params: {
  rider: Rider;
  targetStatus: RiderStatus;
  todayBookings: RiderSlotBooking[];
  todayOvertime: RiderOvertimeRequest[];
  config: RiderOpsConfig;
}): Promise<void> {
  if (params.targetStatus === 'offline' && params.rider.currentOrderId) {
    throw new Error('Finish or fail your active delivery before going offline.');
  }

  if (params.targetStatus === 'online') {
    const check = canRiderGoOnline(params);
    if (!check.allowed) {
      throw new Error(check.reason || 'You are not eligible to go online right now.');
    }
  }

  await updateDoc(doc(db, 'riders', params.rider.id), {
    status: params.targetStatus,
    updatedAt: new Date().toISOString(),
  });
}

export async function bookSlotTx(params: {
  slotId: string;
  riderId: string;
  riderName: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const today = todayDateString();
  const bookingId = `${params.slotId}_${params.riderId}`;

  // Phase 10: Prevent booking a second shift while an active shift is booked
  const activeSnap = await getDocs(
    query(
      collection(db, 'riderSlotBookings'),
      where('riderId', '==', params.riderId),
      where('status', '==', 'BOOKED')
    )
  );
  const hasIncomplete = activeSnap.docs.some((d) => {
    const b = d.data() as RiderSlotBooking;
    return b.slotId !== params.slotId && b.date >= today;
  });
  if (hasIncomplete) {
    throw new Error('Complete or cancel your current booked shift before booking another.');
  }

  await runTransaction(db, async (tx) => {
    const slotRef = doc(db, 'riderSlots', params.slotId);
    const bookingRef = doc(db, 'riderSlotBookings', bookingId);
    const [slotSnap, bookingSnap] = await Promise.all([tx.get(slotRef), tx.get(bookingRef)]);
    if (!slotSnap.exists()) throw new Error('Slot no longer exists.');
    const slot = slotSnap.data() as RiderSlot;

    if (slot.status === 'closed' || slot.status === 'cancelled') {
      throw new Error(`Slot is ${slot.status}.`);
    }
    if (new Date(slot.bookingDeadline).getTime() < Date.now()) {
      throw new Error('Booking deadline has passed.');
    }
    if (bookingSnap.exists() && (bookingSnap.data() as RiderSlotBooking).status === 'BOOKED') {
      throw new Error('You already reserved this slot.');
    }
    if (slot.bookedCount >= slot.maxRiders) {
      throw new Error('Slot capacity is full.');
    }

    const nextCount = (slot.bookedCount || 0) + 1;
    tx.update(slotRef, {
      bookedCount: nextCount,
      status: nextCount >= slot.maxRiders ? 'full' : 'open',
      updatedAt: nowIso,
    });
    tx.set(bookingRef, {
      id: bookingId,
      slotId: params.slotId,
      riderId: params.riderId,
      riderName: params.riderName,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      zone: slot.zone,
      status: 'BOOKED',
      bookedAt: nowIso,
      updatedAt: nowIso,
    });
  });
}

export async function cancelSlotBookingTx(params: {
  slotId: string;
  riderId: string;
}): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const bookingId = `${params.slotId}_${params.riderId}`;

  await runTransaction(db, async (tx) => {
    const slotRef = doc(db, 'riderSlots', params.slotId);
    const bookingRef = doc(db, 'riderSlotBookings', bookingId);
    const [slotSnap, bookingSnap] = await Promise.all([tx.get(slotRef), tx.get(bookingRef)]);
    if (!slotSnap.exists() || !bookingSnap.exists()) throw new Error('Booking not found.');

    const slot = slotSnap.data() as RiderSlot;
    const booking = bookingSnap.data() as RiderSlotBooking;
    if (booking.status !== 'BOOKED') throw new Error('Booking already cancelled.');

    const slotStart = new Date(`${slot.date}T${slot.startTime}:00`);
    const minsLeft = (slotStart.getTime() - now.getTime()) / 60000;
    const windowMins = slot.cancellationWindowMinutes ?? 60;
    if (minsLeft < windowMins) {
      throw new Error(`Cancellation closes ${windowMins} mins before slot start.`);
    }

    const nextCount = Math.max(0, (slot.bookedCount || 1) - 1);
    tx.update(slotRef, {
      bookedCount: nextCount,
      status: slot.status === 'full' ? 'open' : slot.status,
      updatedAt: nowIso,
    });
    tx.update(bookingRef, {
      status: 'CANCELLED',
      cancelledAt: nowIso,
      updatedAt: nowIso,
    });
  });
}

export async function submitOvertimeRequest(params: {
  riderId: string;
  riderName: string;
  date: string;
  requestedStartTime: string;
  requestedEndTime: string;
  reason?: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const ref = doc(collection(db, 'riderOvertimeRequests'));
  await setDoc(ref, {
    id: ref.id,
    riderId: params.riderId,
    riderName: params.riderName,
    date: params.date,
    requestedStartTime: params.requestedStartTime,
    requestedEndTime: params.requestedEndTime,
    reason: params.reason || '',
    status: 'pending',
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

function calculateDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export async function riderMarkBusyAndReassignTx(params: {
  rider: Rider;
  assignment: RiderAssignment | null;
  reason?: string;
}): Promise<{ reassigned: boolean; nextRiderName?: string }> {
  const nowIso = new Date().toISOString();
  const targetOrderId = params.assignment?.orderId || params.rider.currentOrderId || '';
  const targetAssignmentId = params.assignment?.id || params.rider.currentAssignmentId || '';

  const subsSnap = targetOrderId
    ? await getDocs(query(collection(db, 'subOrders'), where('parentOrderId', '==', targetOrderId)))
    : null;
  const subIds = subsSnap ? subsSnap.docs.map((d) => d.id) : [];

  await runTransaction(db, async (tx) => {
    const riderRef = doc(db, 'riders', params.rider.id);
    const riderSnap = await tx.get(riderRef);
    if (!riderSnap.exists()) throw new Error('Rider profile not found.');

    if (!targetOrderId && !targetAssignmentId) {
      tx.update(riderRef, { status: 'offline', updatedAt: nowIso });
      return;
    }

    const aRef = targetAssignmentId ? doc(db, 'riderAssignments', targetAssignmentId) : null;
    const orderRef = targetOrderId ? doc(db, 'orders', targetOrderId) : null;

    const [aSnap, orderSnap, ...subSnaps] = await Promise.all([
      aRef ? tx.get(aRef) : Promise.resolve(null),
      orderRef ? tx.get(orderRef) : Promise.resolve(null),
      ...subIds.map((sid) => tx.get(doc(db, 'subOrders', sid))),
    ]);

    const curAssign = aSnap && aSnap.exists() ? (aSnap.data() as RiderAssignment) : null;
    const order = orderSnap && orderSnap.exists() ? (orderSnap.data() as any) : null;
    const activeSubs = subSnaps
      .filter((s) => s.exists())
      .map((s) => ({ id: s.id, ...(s.data() as any) }))
      .filter((s) => !['REJECTED', 'CANCELLED', 'FAILED'].includes(s.status));

    const collectionStarted =
      curAssign?.status === 'PICKED_UP' ||
      order?.status === 'out_for_delivery' ||
      activeSubs.some((s) => Boolean(s.pickupOtpVerified) || s.status === 'PICKED_UP');

    if (collectionStarted) {
      if (aRef && aSnap?.exists()) {
        tx.update(aRef, {
          adminExceptionRequested: true,
          busyReason: params.reason || 'Rider marked BUSY after pickup started',
          updatedAt: nowIso,
        });
      }
      throw new Error(
        'You have already collected items for this order. Admin has been notified to handle handover safely.'
      );
    }

    if (aRef && aSnap?.exists() && curAssign && !['DELIVERED', 'CANCELLED'].includes(curAssign.status)) {
      tx.update(aRef, {
        status: 'REASSIGNED_BUSY',
        busyReason: params.reason || 'Rider marked I AM BUSY before pickup',
        reassignedAt: nowIso,
        updatedAt: nowIso,
      });
    }

    tx.update(riderRef, {
      status: 'offline',
      currentOrderId: null,
      currentAssignmentId: null,
      updatedAt: nowIso,
    });

    if (!orderRef || !order) return;

    const timeline = Array.isArray(order.timeline) ? [...order.timeline] : [];
    timeline.push({
      status: 'waiting_for_rider',
      stage: 'WAITING_FOR_RIDER',
      title: 'Rider Marked Busy — Reassigning',
      description: `${params.rider.name} marked BUSY before pickup; awaiting next eligible rider.`,
      actor: params.rider.name,
      at: nowIso,
    });

    // Only touch fields permitted by Firestore Security Rules for rider updates
    tx.update(orderRef, {
      status: 'waiting_for_rider',
      fulfillmentStage: 'WAITING_FOR_RIDER',
      riderId: null,
      riderName: null,
      riderPhone: null,
      failureReason: `Rider ${params.rider.name} marked busy before pickup`,
      timeline,
      updatedAt: nowIso,
    });

    for (const s of activeSubs) {
      if (s.riderId === params.rider.id && s.status === 'ASSIGNED_TO_RIDER') {
        tx.update(doc(db, 'subOrders', s.id), {
          status: 'PACKED',
          riderId: null,
          riderName: null,
          riderPhone: null,
          updatedAt: nowIso,
        });
      }
    }
  });

  return { reassigned: false };
}

export async function transitionAssignmentTx(params: {
  assignment: RiderAssignment;
  nextStatus: Extract<RiderAssignmentStatus, 'READY' | 'ARRIVED_AT_SHOP' | 'PICKED_UP' | 'DELIVERED' | 'FAILED'>;
  config: RiderOpsConfig;
  deliveryOtp?: string;
  deliveryNote?: string;
  failedReason?: string;
}): Promise<void> {
  const nowIso = new Date().toISOString();
  const today = todayDateString();

  const subsSnap = await getDocs(
    query(collection(db, 'subOrders'), where('parentOrderId', '==', params.assignment.orderId))
  );
  const subIds = subsSnap.docs.map((d) => d.id);

  await runTransaction(db, async (tx) => {
    const aRef = doc(db, 'riderAssignments', params.assignment.id);
    const riderRef = doc(db, 'riders', params.assignment.riderId);
    const orderRef = doc(db, 'orders', params.assignment.orderId);
    const otpRef = doc(db, 'orderOtps', params.assignment.orderId);
    const cashId = `COD_${params.assignment.orderId}`;
    const cashRef = doc(db, 'riderCashLedger', cashId);

    const isFt = (params.assignment.riderType || 'PART_TIME') === 'FULL_TIME';
    const ledgerId = isFt
      ? params.assignment.isOvertime
        ? `OT_${params.assignment.orderId}_${params.assignment.riderId}`
        : `FT_${params.assignment.orderId}_${params.assignment.riderId}`
      : `PT_${params.assignment.orderId}_${params.assignment.riderId}`;
    const ledgerRef = doc(db, 'riderFinancialLedger', ledgerId);

    // Execute ALL Firestore reads strictly BEFORE any writes!
    const [aSnap, riderSnap, orderSnap, otpSnap, existingLedger, existingCash, ...subSnaps] =
      await Promise.all([
        tx.get(aRef),
        tx.get(riderRef),
        tx.get(orderRef),
        tx.get(otpRef),
        tx.get(ledgerRef),
        tx.get(cashRef),
        ...subIds.map((sid) => tx.get(doc(db, 'subOrders', sid))),
      ]);

    if (!aSnap.exists() || !riderSnap.exists() || !orderSnap.exists()) {
      throw new Error('Assignment, rider, or order not found.');
    }

    const cur = aSnap.data() as RiderAssignment;
    const rider = riderSnap.data() as Rider;
    const order = orderSnap.data() as any;

    const activeSubs = subSnaps
      .filter((s) => s.exists())
      .map((s) => ({ id: s.id, data: s.data() as any }))
      .filter((s) => !['REJECTED', 'CANCELLED', 'FAILED'].includes(s.data.status));

    const shopLedgerSnaps =
      params.nextStatus === 'DELIVERED'
        ? await Promise.all(activeSubs.map((s) => tx.get(doc(db, 'shopLedger', `LED-${s.id}`))))
        : [];

    if (params.nextStatus === 'PICKED_UP') {
      const unverified = activeSubs.find((s) => !s.data.pickupOtpVerified);
      if (unverified) {
        throw new Error(
          `Wait for "${unverified.data.shopName}" to verify your 6-digit Pickup OTP first.`
        );
      }
    }

    if (params.nextStatus === 'DELIVERED') {
      const otpDoc = otpSnap.exists() ? (otpSnap.data() as any) : null;
      const expectedOtp = String(otpDoc?.otp || order.customerDeliveryOtp || '').trim();
      if (expectedOtp && !otpDoc?.verified) {
        const entered = String(params.deliveryOtp || '').trim();
        if (!entered) {
          throw new Error('Ask the customer for their 4-digit Delivery OTP before marking delivered.');
        }
        if (expectedOtp !== entered) {
          throw new Error('Incorrect Customer Delivery OTP. Please check with the customer.');
        }
        if (otpSnap.exists()) {
          tx.update(otpRef, { verified: true, verifiedAt: nowIso, updatedAt: nowIso });
        }
      }
    }

    const patch: Record<string, unknown> = {
      status: params.nextStatus,
      updatedAt: nowIso,
    };
    if (params.deliveryOtp) patch.deliveryOtp = params.deliveryOtp;
    if (params.deliveryNote) patch.deliveryNote = params.deliveryNote;
    if (params.nextStatus === 'READY') patch.acknowledgedAt = nowIso;
    if (params.nextStatus === 'ARRIVED_AT_SHOP') patch.arrivedAtShopAt = nowIso;
    if (params.nextStatus === 'PICKED_UP') patch.pickedUpAt = nowIso;
    if (params.nextStatus === 'DELIVERED') patch.deliveredAt = nowIso;
    if (params.nextStatus === 'FAILED') {
      patch.failedAt = nowIso;
      patch.failedReason = params.failedReason || 'Customer unreachable';
    }
    tx.update(aRef, patch);

    if (params.nextStatus === 'PICKED_UP') {
      tx.update(orderRef, { status: 'out_for_delivery', fulfillmentStage: 'ON_THE_WAY', updatedAt: nowIso });
      for (const s of activeSubs) {
        tx.update(doc(db, 'subOrders', s.id), { status: 'PICKED_UP', pickedUpAt: nowIso, updatedAt: nowIso });
      }
    }

    if (params.nextStatus === 'FAILED') {
      tx.update(orderRef, {
        status: 'failed',
        failureReason: params.failedReason || 'Delivery failed',
        updatedAt: nowIso,
      });
      tx.update(riderRef, {
        status: 'online',
        currentOrderId: null,
        currentAssignmentId: null,
        updatedAt: nowIso,
      });
    }

    if (params.nextStatus === 'DELIVERED') {
      const isFtRider = (rider.riderType || 'PART_TIME') === 'FULL_TIME';
      const ftTarget = toSafeNumber((rider as any).dailyDeliveryTarget, 12);
      const completedBefore = toSafeNumber(rider.todayDeliveries, 0);
      const earnsDynamicIncentive = !isFtRider || cur.isOvertime || completedBefore >= ftTarget;

      const hourNow = new Date().getHours();
      const isNight = Boolean(cur.isNightShift) || hourNow >= 21;
      const minFloor = isNight ? toSafeNumber(params.config.payoutNightMinRs, 30) : 20;
      const maxCap = isNight
        ? toSafeNumber(params.config.payoutNightMaxRs, 60)
        : isFtRider
          ? toSafeNumber(params.config.payoutOvertimeMaxRs, 50)
          : toSafeNumber(params.config.payoutPartTimeMaxRs, 50);
      const fallbackAmt = Math.max(minFloor, Math.min(maxCap, 25));
      const riderAmount = earnsDynamicIncentive
        ? toSafeNumber(cur.riderEstimatedEarning, 0) > 0
          ? toSafeNumber(cur.riderEstimatedEarning, 0)
          : fallbackAmt
        : 0;

      if (riderAmount > 0 && !existingLedger.exists()) {
        const entry: RiderFinancialLedgerEntry = {
          id: ledgerId,
          riderId: rider.id,
          orderNumber: cur.orderNumber,
          entryType: isFtRider ? 'FULL_TIME_OVERTIME_SHARE' : 'PART_TIME_DELIVERY_SHARE',
          grossDeliveryCharge: 0,
          riderSharePct: 0,
          goziSharePct: 0,
          riderAmount,
          goziAmount: 0,
          note: `${isNight ? 'Night Shift ' : ''}${cur.distanceKm ?? 1.5} km order payout`,
          date: today,
          createdAt: nowIso,
        };
        tx.set(ledgerRef, entry);
      }

      let codIncrement = 0;
      if (String(order.paymentMethod || '').toLowerCase() === 'cod' && cur.codAmountToCollect > 0) {
        if (!existingCash.exists()) {
          codIncrement = cur.codAmountToCollect;
          const cashEntry: RiderCashLedgerEntry = {
            id: cashId,
            riderId: rider.id,
            orderNumber: cur.orderNumber,
            type: 'COD_COLLECTED',
            amount: codIncrement,
            status: 'CONFIRMED',
            date: today,
            createdAt: nowIso,
          };
          tx.set(cashRef, cashEntry);
        }
      }

      tx.update(orderRef, {
        status: 'delivered',
        fulfillmentStage: 'DELIVERED',
        paymentStatus: 'paid',
        deliveryOtpVerified: true,
        deliveryOtpVerifiedAt: nowIso,
        deliveredAt: nowIso,
        deliveredDate: today,
        updatedAt: nowIso,
      });

      activeSubs.forEach((s, idx) => {
        tx.update(doc(db, 'subOrders', s.id), {
          status: 'DELIVERED',
          deliveredAt: nowIso,
          updatedAt: nowIso,
        });
        const ledSnap = shopLedgerSnaps[idx];
        if (ledSnap && !ledSnap.exists()) {
          const grossSales = toSafeNumber(s.data.subtotal, 0);
          const commission = toSafeNumber(s.data.platformFee, 0);
          const netEarnings = toSafeNumber(s.data.shopEarnings, Math.max(0, grossSales - commission));
          tx.set(doc(db, 'shopLedger', `LED-${s.id}`), {
            id: `LED-${s.id}`,
            shopId: s.data.shopId,
            subOrderId: s.id,
            subOrderNumber: String(s.data.subOrderNumber || s.id).slice(0, 64),
            parentOrderId: cur.orderId,
            parentOrderNumber: String(cur.orderNumber || cur.orderId).slice(0, 64),
            type: 'ORDER_DELIVERED',
            grossSales,
            commissionDeducted: commission,
            refundAdjustment: 0,
            netEarnings,
            itemsSummary: (s.data.items || []).map((i: any) => ({
              productId: i.productId,
              name: i.name,
              qty: i.qty,
              revenue: toSafeNumber(i.subtotal, toSafeNumber(i.unitPrice, 0) * toSafeNumber(i.qty, 1)),
            })),
            deliveredDate: today,
            createdAt: nowIso,
          });
        }
      });

      tx.update(riderRef, {
        status: 'online',
        currentOrderId: null,
        currentAssignmentId: null,
        lastDeliveryCompletedAt: nowIso,
        todayDeliveries: completedBefore + 1,
        totalDeliveries: toSafeNumber(rider.totalDeliveries, 0) + 1,
        todayEarnings: toSafeNumber(rider.todayEarnings, 0) + riderAmount,
        totalEarnings: toSafeNumber(rider.totalEarnings, 0) + riderAmount,
        unpaidBalance: toSafeNumber(rider.unpaidBalance, 0) + riderAmount,
        cashToDeposit: toSafeNumber(rider.cashToDeposit, 0) + codIncrement,
        updatedAt: nowIso,
      });
    }
  });
}

export async function declareCashDeposit(params: {
  riderId: string;
  riderName: string;
  amount: number;
  method: 'CASH_HUB' | 'ESEWA' | 'KHALTI' | 'BANK';
  reference?: string;
  note?: string;
}): Promise<void> {
  if (params.amount <= 0) throw new Error('Enter a valid amount greater than Rs. 0');
  const nowIso = new Date().toISOString();
  const id = `DEP_${Date.now()}_${params.riderId}`;
  await setDoc(doc(db, 'riderCashLedger', id), {
    id,
    riderId: params.riderId,
    riderName: params.riderName,
    type: 'DEPOSIT_DECLARED',
    amount: Math.round(params.amount),
    method: params.method,
    reference: params.reference || '',
    note: params.note || '',
    status: 'PENDING_VERIFICATION',
    date: todayDateString(),
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export async function disputePenalty(penaltyId: string, disputeReason: string): Promise<void> {
  if (!disputeReason.trim()) throw new Error('Please enter a short reason for your dispute.');
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'riderPenalties', penaltyId), {
    status: 'DISPUTED',
    disputeReason: disputeReason.trim(),
    disputedAt: nowIso,
    updatedAt: nowIso,
  });
}
