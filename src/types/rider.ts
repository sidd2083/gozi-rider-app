export type RiderStatus = 'online' | 'busy' | 'offline' | 'on_break';
export type RiderType = 'FULL_TIME' | 'PART_TIME';

export interface Rider {
  id: string;
  riderNumber: string;
  authUid?: string;
  username?: string;
  name: string;
  phone: string;
  photoUrl?: string;
  address: string;
  zone?: string;
  vehicleNumber: string;
  vehicleType?: 'BIKE' | 'CYCLE';
  maxDeliveryDistanceKm?: number;
  dailyDeliveryTarget?: number;
  riderType?: RiderType;
  mustChangePassword?: boolean;
  monthlySalary?: number;
  shiftStartTime?: string;
  shiftEndTime?: string;
  breakMinutes?: number;
  breakEnabled?: boolean;
  workingDays?: number[];
  overtimeRiderPct?: number;
  partTimeRiderPct?: number;
  status: RiderStatus;
  isActive: boolean;
  currentOrderId: string | null;
  currentAssignmentId?: string | null;
  lat?: number;
  lng?: number;
  lastLocationAt?: string;
  fcmToken?: string;
  todayDeliveries: number;
  todayEarnings: number;
  totalDeliveries: number;
  unpaidBalance: number;
  totalEarnings: number;
  cashToDeposit?: number;
  missedAssignmentsCount?: number;
  penaltiesTotal?: number;
  createdAt: string;
  updatedAt: string;
}

export interface RiderAccountMapping {
  uid: string;
  riderId: string;
  username: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
}

export interface RiderOpsConfig {
  defaultFullTimeSalary: number;
  defaultShiftStartTime: string;
  defaultShiftEndTime: string;
  defaultBreakMinutes: number;
  defaultWorkingDays: number[];
  overtimeRiderPct: number;
  partTimeRiderPct: number;
  payoutBaseRs: number;
  payoutPerKmAfter1KmRs: number;
  payoutMaxDistanceBonusRs: number;
  payoutFullTimeMinRs: number;
  payoutFullTimeMaxRs: number;
  payoutOvertimeMaxRs: number;
  payoutPartTimeMinRs: number;
  payoutPartTimeMaxRs: number;
  nightShiftStartTime: string;
  nightShiftEndTime: string;
  payoutNightMinRs: number;
  payoutNightMaxRs: number;
  assignmentAckTimeoutSeconds: number;
  missedAssignmentPenaltyRs: number;
  slotCancellationWindowMinutes: number;
  zones: string[];
}

export interface PickupStop {
  shopId: string;
  shopName: string;
  shopPhone?: string;
  shopAddress?: string;
  lat: number;
  lng: number;
  subOrderId: string;
  subOrderNumber: string;
  status: string;
}

export type RiderAssignmentStatus =
  | 'ASSIGNED'
  | 'PENDING_ACK' // Legacy alias
  | 'READY'
  | 'ARRIVED_AT_SHOP'
  | 'PICKED_UP'
  | 'DELIVERED'
  | 'FAILED'
  | 'MISSED'
  | 'REASSIGNED'
  | 'REASSIGNED_BUSY'
  | 'CANCELLED';

export interface RiderAssignment {
  id: string;
  orderId: string;
  orderNumber: string;
  riderId: string;
  riderName: string;
  riderPhone: string;
  riderType: RiderType;
  vehicleType?: 'BIKE' | 'CYCLE';
  zone: string;
  shopNames: string[];
  pickupStops: PickupStop[];
  parentPickupOtp?: string;
  pickupOtps?: Record<string, { otp: string; verified: boolean; verifiedAt?: string }>;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm?: number;
  riderEstimatedEarning: number;
  paymentMethod: 'cod' | 'online';
  codAmountToCollect: number;
  status: RiderAssignmentStatus;
  attemptNumber: number;
  assignedAt: string;
  acknowledgementDeadlineAt: string;
  acknowledgedAt?: string;
  arrivedAtShopAt?: string;
  pickedUpAt?: string;
  deliveredAt?: string;
  failedAt?: string;
  failedReason?: string;
  deliveryNote?: string;
  deliveryOtp?: string;
  isOvertime?: boolean;
  isNightShift?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RiderSlot {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  zone: string;
  eligibleCategories: string[];
  maxRiders: number;
  bookedCount: number;
  status: 'open' | 'full' | 'closed' | 'cancelled';
  bookingDeadline: string;
  cancellationWindowMinutes: number;
  incentiveAmount?: number;
  expectedDemand?: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface RiderSlotBooking {
  id: string;
  slotId: string;
  riderId: string;
  riderName: string;
  date: string;
  startTime: string;
  endTime: string;
  zone: string;
  status: 'BOOKED' | 'CANCELLED' | 'COMPLETED';
  bookedAt: string;
}

export interface RiderOvertimeRequest {
  id: string;
  riderId: string;
  riderName: string;
  date: string;
  requestedStartTime: string;
  requestedEndTime: string;
  approvedStartTime?: string;
  approvedEndTime?: string;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected' | 'modified';
  reviewNote?: string;
  createdAt: string;
}

export interface RiderFinancialLedgerEntry {
  id: string;
  riderId: string;
  orderNumber?: string;
  entryType: string;
  grossDeliveryCharge: number;
  riderSharePct: number;
  goziSharePct: number;
  riderAmount: number;
  goziAmount: number;
  note?: string;
  date: string;
  createdAt: string;
}

export interface RiderCashLedgerEntry {
  id: string;
  riderId: string;
  orderNumber?: string;
  type: 'COD_COLLECTED' | 'DEPOSIT_DECLARED';
  amount: number;
  method?: 'CASH_HUB' | 'ESEWA' | 'KHALTI' | 'BANK';
  reference?: string;
  note?: string;
  status: 'CONFIRMED' | 'PENDING_VERIFICATION' | 'VERIFIED' | 'REJECTED';
  rejectionReason?: string;
  date: string;
  createdAt: string;
}

export interface RiderPenalty {
  id: string;
  riderId: string;
  orderNumber?: string;
  reason: string;
  description: string;
  amount: number;
  status: 'ACTIVE' | 'DISPUTED' | 'WAIVED' | 'UPHELD';
  disputeReason?: string;
  reviewNote?: string;
  createdAt: string;
}

export interface RiderHotspot {
  id: string;
  zone: string;
  label: string;
  lat: number;
  lng: number;
  orderCount: number;
  demandLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'SURGE';
  radiusMeters: number;
  isCustom?: boolean;
  nearestRiderId?: string;
  nearestRiderName?: string;
  nearestRiderDistanceKm?: number;
  updatedAt: string;
}
