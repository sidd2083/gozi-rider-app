import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ArrowRight,
  Banknote,
  Bike,
  CalendarClock,
  CheckCircle2,
  Clock,
  Coffee,
  Package,
  Power,
  Wallet,
} from 'lucide-react-native';
import {
  canRiderGoOnline,
  formatRs,
  isTimeWithinRange,
  toggleRiderOnlineStatus,
} from '../services/riderService';
import {
  Rider,
  RiderAssignment,
  RiderOpsConfig,
  RiderOvertimeRequest,
  RiderSlotBooking,
} from '../types/rider';

interface HomeScreenProps {
  rider: Rider;
  config: RiderOpsConfig;
  activeAssignment: RiderAssignment | null;
  todayBookings: RiderSlotBooking[];
  todayOvertime: RiderOvertimeRequest[];
  onOpenOrders: () => void;
  onOpenEarnings: () => void;
  onOpenAccount: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  rider,
  config,
  activeAssignment,
  todayBookings,
  todayOvertime,
  onOpenOrders,
  onOpenEarnings,
  onOpenAccount,
}) => {
  const [busy, setBusy] = useState(false);
  const isFullTime = (rider.riderType || 'PART_TIME') === 'FULL_TIME';
  const isOnline = rider.status === 'online' || rider.status === 'busy';

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const activeSlot = todayBookings.find(
    (b) => b.status === 'BOOKED' && isTimeWithinRange(nowMins, b.startTime, b.endTime)
  );
  const nextSlot = todayBookings.find((b) => b.status === 'BOOKED');
  const approvedOtToday = todayOvertime.filter(
    (o) => o.status === 'approved' || o.status === 'modified'
  );

  const shiftStart = rider.shiftStartTime || config.defaultShiftStartTime;
  const shiftEnd = rider.shiftEndTime || config.defaultShiftEndTime;

  const eligibility = canRiderGoOnline({
    rider,
    todayBookings,
    todayOvertime,
    config,
  });

  const handleToggleOnline = async () => {
    setBusy(true);
    try {
      await toggleRiderOnlineStatus({
        rider,
        targetStatus: isOnline ? 'offline' : 'online',
        todayBookings,
        todayOvertime,
        config,
      });
    } catch (err: any) {
      Alert.alert('Cannot Change Status', err?.message || 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBreak = async () => {
    if (rider.currentOrderId) {
      Alert.alert('Active Delivery', 'Complete your current delivery before taking a break.');
      return;
    }
    setBusy(true);
    try {
      await toggleRiderOnlineStatus({
        rider,
        targetStatus: rider.status === 'on_break' ? 'online' : 'on_break',
        todayBookings,
        todayOvertime,
        config,
      });
    } catch (err: any) {
      Alert.alert('Break Update Failed', err?.message || 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Top Hero Card */}
      <View style={[styles.heroCard, isOnline ? styles.heroOnline : styles.heroOffline]}>
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <View style={styles.badgeRow}>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {isFullTime ? 'FULL-TIME' : 'PART-TIME'}
                </Text>
              </View>
              <Text style={styles.zoneText}>{rider.zone || 'Hetauda Central'}</Text>
            </View>
            <Text style={styles.riderName}>{rider.name}</Text>
            <Text style={styles.riderSub}>
              {rider.riderNumber} • {rider.vehicleNumber || 'Delivery Fleet'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.powerBtn, isOnline ? styles.powerBtnOn : styles.powerBtnOff]}
            onPress={handleToggleOnline}
            disabled={busy}
          >
            <Power size={22} color={isOnline ? '#0F766E' : '#FFFFFF'} />
            <Text style={[styles.powerText, { color: isOnline ? '#0F766E' : '#FFFFFF' }]}>
              {rider.status === 'busy' ? 'BUSY' : isOnline ? 'ONLINE' : 'OFFLINE'}
            </Text>
          </TouchableOpacity>
        </View>

        {!isOnline && !eligibility.allowed ? (
          <View style={styles.eligibilityNotice}>
            <Text style={styles.eligibilityNoticeText}>{eligibility.reason}</Text>
          </View>
        ) : null}
      </View>

      {/* Active Delivery Banner */}
      {activeAssignment ? (
        <TouchableOpacity style={styles.activeDeliveryCard} onPress={onOpenOrders}>
          <View style={styles.activeDeliveryHeader}>
            <View style={styles.pulseDot} />
            <Text style={styles.activeDeliveryTag}>
              {activeAssignment.status === 'PENDING_ACK'
                ? 'NEW ORDER — TAP TO ACCEPT!'
                : `ACTIVE DELIVERY • ${activeAssignment.status.replace(/_/g, ' ')}`}
            </Text>
            <ArrowRight size={18} color="#FFFFFF" />
          </View>
          <Text style={styles.activeOrderNum}>
            Order {activeAssignment.orderNumber} • {activeAssignment.shopNames[0] || 'Gozi Shop'}
          </Text>
          <Text style={styles.activeAddress} numberOfLines={1}>
            Dropoff: {activeAssignment.customerAddress}
          </Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.idleCard}>
          <Bike size={22} color="#0F766E" />
          <View style={{ flex: 1 }}>
            <Text style={styles.idleTitle}>
              {isOnline ? 'Waiting for Next Assignment' : 'You are currently Offline'}
            </Text>
            <Text style={styles.idleSub}>
              {isOnline
                ? 'Stay near high-demand zones on the Map tab for faster pickups.'
                : 'Go Online when your shift or booked slot is active.'}
            </Text>
          </View>
        </View>
      )}

      {/* Key Today Metrics */}
      <View style={styles.gridRow}>
        <View style={styles.metricCard}>
          <Package size={20} color="#0F766E" />
          <Text style={styles.metricVal}>{rider.todayDeliveries || 0}</Text>
          <Text style={styles.metricLabel}>Today Deliveries</Text>
        </View>

        <TouchableOpacity style={styles.metricCard} onPress={onOpenEarnings}>
          <Wallet size={20} color="#0F766E" />
          <Text style={styles.metricVal}>{formatRs(rider.todayEarnings || 0)}</Text>
          <Text style={styles.metricLabel}>
            {isFullTime ? 'Today Overtime' : 'Today Earnings'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Separate Cash To Deposit Card */}
      <TouchableOpacity style={styles.cashCard} onPress={onOpenEarnings}>
        <View style={styles.cashIconBox}>
          <Banknote size={22} color="#B45309" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cashTitle}>CASH TO DEPOSIT TO GOZI</Text>
          <Text style={styles.cashValue}>{formatRs(rider.cashToDeposit || 0)}</Text>
          <Text style={styles.cashHint}>COD collected from customers • Tap to deposit</Text>
        </View>
        <ArrowRight size={18} color="#B45309" />
      </TouchableOpacity>

      {/* Full-Time vs Part-Time Dedicated Card */}
      {isFullTime ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Clock size={18} color="#0F766E" />
            <Text style={styles.sectionTitle}>Today&apos;s Full-Time Shift</Text>
            {rider.breakEnabled !== false ? (
              <TouchableOpacity style={styles.breakBtn} onPress={handleToggleBreak} disabled={busy}>
                <Coffee size={14} color="#0F766E" />
                <Text style={styles.breakBtnText}>
                  {rider.status === 'on_break' ? 'End Break' : 'Take Break'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Scheduled Shift</Text>
            <Text style={styles.infoVal}>
              {shiftStart} – {shiftEnd}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Monthly Base Salary</Text>
            <Text style={styles.infoVal}>
              {formatRs(rider.monthlySalary ?? config.defaultFullTimeSalary)}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Per-Order Pay</Text>
            <Text style={styles.infoVal}>
              Rs. {config.payoutFullTimeMinRs ?? 20}–{config.payoutFullTimeMaxRs ?? 35} (OT: Rs. 20–{config.payoutOvertimeMaxRs ?? 50})
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Approved Overtime Today</Text>
            <Text style={styles.infoVal}>
              {approvedOtToday.length > 0
                ? approvedOtToday
                    .map(
                      (o) =>
                        `${o.approvedStartTime || o.requestedStartTime}-${o.approvedEndTime || o.requestedEndTime}`
                    )
                    .join(', ')
                : 'None'}
            </Text>
          </View>

          <TouchableOpacity style={styles.linkBtn} onPress={onOpenAccount}>
            <Text style={styles.linkBtnText}>Request Extra Working Hours</Text>
            <ArrowRight size={15} color="#0F766E" />
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <CalendarClock size={18} color="#0F766E" />
            <Text style={styles.sectionTitle}>Part-Time Slot & Share</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Current / Next Slot</Text>
            <Text style={styles.infoVal}>
              {activeSlot
                ? `${activeSlot.startTime} – ${activeSlot.endTime} (Active)`
                : nextSlot
                  ? `${nextSlot.startTime} – ${nextSlot.endTime}`
                  : 'No slot booked today'}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Order Payout Range</Text>
            <Text style={styles.infoVal}>
              Rs. {config.payoutPartTimeMinRs ?? 20}–{config.payoutPartTimeMaxRs ?? 50} (Night 9-12: Rs. {config.payoutNightMinRs ?? 30}–{config.payoutNightMaxRs ?? 60})
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Lifetime Deliveries</Text>
            <Text style={styles.infoVal}>{rider.totalDeliveries || 0}</Text>
          </View>

          <TouchableOpacity style={styles.linkBtn} onPress={onOpenAccount}>
            <CheckCircle2 size={15} color="#0F766E" />
            <Text style={styles.linkBtnText}>Browse & Reserve Slots</Text>
            <ArrowRight size={15} color="#0F766E" />
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  heroCard: {
    borderRadius: 22,
    padding: 18,
  },
  heroOnline: { backgroundColor: '#0F766E' },
  heroOffline: { backgroundColor: '#1E293B' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  typePill: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
  },
  typePillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  zoneText: { color: '#CBD5E1', fontSize: 12, fontWeight: '700' },
  riderName: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  riderSub: { color: '#E2E8F0', fontSize: 12, fontWeight: '600', marginTop: 2 },
  powerBtn: {
    width: 82,
    height: 74,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  powerBtnOn: { backgroundColor: '#FFFFFF' },
  powerBtnOff: { backgroundColor: '#334155', borderWidth: 1, borderColor: '#475569' },
  powerText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  eligibilityNotice: {
    marginTop: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    padding: 10,
  },
  eligibilityNoticeText: { color: '#FDE68A', fontSize: 12, fontWeight: '600' },
  activeDeliveryCard: {
    backgroundColor: '#EA580C',
    borderRadius: 18,
    padding: 16,
  },
  activeDeliveryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pulseDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FEF08A' },
  activeDeliveryTag: { flex: 1, color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  activeOrderNum: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 8 },
  activeAddress: { color: '#FFEDD5', fontSize: 13, fontWeight: '600', marginTop: 2 },
  idleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  idleTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  idleSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  gridRow: { flexDirection: 'row', gap: 12 },
  metricCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metricVal: { fontSize: 22, fontWeight: '900', color: '#0F172A', marginTop: 8 },
  metricLabel: { fontSize: 12, fontWeight: '700', color: '#64748B', marginTop: 2 },
  cashCard: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1.5,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cashIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cashTitle: { fontSize: 11, fontWeight: '900', color: '#92400E', letterSpacing: 0.5 },
  cashValue: { fontSize: 20, fontWeight: '900', color: '#B45309', marginTop: 2 },
  cashHint: { fontSize: 11, color: '#92400E', marginTop: 2 },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  sectionTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: '#0F172A' },
  breakBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 99,
  },
  breakBtnText: { fontSize: 11, fontWeight: '800', color: '#0F766E' },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  infoLabel: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  infoVal: { fontSize: 13, color: '#0F172A', fontWeight: '800' },
  linkBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0FDFA',
    paddingVertical: 11,
    borderRadius: 12,
  },
  linkBtnText: { fontSize: 13, fontWeight: '800', color: '#0F766E' },
});
