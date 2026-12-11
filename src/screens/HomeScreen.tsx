import React, { useState } from 'react';
import {
  ActivityIndicator,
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
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  PauseCircle,
  Power,
  Target,
} from 'lucide-react-native';
import {
  canRiderGoOnline,
  formatRs,
  isTimeWithinRange,
  riderMarkBusyAndReassignTx,
  toggleRiderOnlineStatus,
  transitionAssignmentTx,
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
  onOpenMap: () => void;
  onOpenRemittance: () => void;
  onOpenAccount: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  rider,
  config,
  activeAssignment,
  todayBookings,
  todayOvertime,
  onOpenOrders,
  onOpenMap,
  onOpenRemittance,
  onOpenAccount,
}) => {
  const [busy, setBusy] = useState(false);
  const isFullTime = (rider.riderType || 'PART_TIME') === 'FULL_TIME';
  const isOnline = rider.status === 'online' || rider.status === 'busy';

  const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
  const activeSlot = todayBookings.find(
    (b) => b.status === 'BOOKED' && isTimeWithinRange(nowMins, b.startTime, b.endTime)
  );
  const nextSlot = todayBookings.find((b) => b.status === 'BOOKED');

  const shiftStart = rider.shiftStartTime || config.defaultShiftStartTime || '10:00';
  const shiftEnd = rider.shiftEndTime || config.defaultShiftEndTime || '21:00';

  const dailyTarget = Number((rider as any).dailyDeliveryTarget ?? 12) || 12;
  const completedToday = Number(rider.todayDeliveries || 0);
  const remainingObjective = Math.max(0, dailyTarget - completedToday);
  const progressPct = Math.min(100, Math.round((completedToday / dailyTarget) * 100));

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

  const handleReadyPress = async () => {
    if (!activeAssignment) return;
    if (activeAssignment.status === 'ASSIGNED' || activeAssignment.status === 'PENDING_ACK') {
      setBusy(true);
      try {
        await transitionAssignmentTx({
          assignment: activeAssignment,
          nextStatus: 'READY',
          config,
        });
        onOpenMap();
      } catch (err: any) {
        Alert.alert('Status Error', err?.message || 'Could not start navigation.');
      } finally {
        setBusy(false);
      }
      return;
    }
    onOpenMap();
  };

  const handleIAmBusy = () => {
    Alert.alert(
      'Mark Yourself Busy?',
      activeAssignment
        ? 'Your current uncollected order will be safely reassigned to another rider without cancelling the customer order.'
        : 'You will be set to Busy/Offline and will not receive new orders.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, I Am Busy',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await riderMarkBusyAndReassignTx({
                rider,
                assignment: activeAssignment,
                reason: 'Rider pressed I AM BUSY from Home',
              });
              Alert.alert(
                'Status Updated',
                activeAssignment
                  ? 'You are now Busy. Your order has been released for immediate reassignment.'
                  : 'You are now Busy and offline.'
              );
            } catch (err: any) {
              Alert.alert('Handover Required', err?.message || 'Could not release assignment.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Availability & Shift Header */}
      <View style={styles.topCard}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <View style={styles.statusRow}>
              <View style={[styles.dot, { backgroundColor: isOnline ? '#10B981' : '#94A3B8' }]} />
              <Text style={styles.dutyText}>
                {rider.status === 'busy'
                  ? 'ON DELIVERY'
                  : isOnline
                    ? 'ONLINE & AVAILABLE'
                    : 'OFFLINE / BUSY'}
              </Text>
            </View>
            <Text style={styles.greeting}>{rider.name}</Text>
            <Text style={styles.shiftLine}>
              {isFullTime
                ? `Shift: ${shiftStart} – ${shiftEnd}`
                : activeSlot
                  ? `Booked Shift: ${activeSlot.startTime} – ${activeSlot.endTime}`
                  : nextSlot
                    ? `Next Shift: ${nextSlot.startTime} – ${nextSlot.endTime}`
                    : 'No Part-Time Shift Booked'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.toggleBtn, isOnline ? styles.toggleBtnOn : styles.toggleBtnOff]}
            onPress={handleToggleOnline}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator size="small" color={isOnline ? '#0F766E' : '#FFFFFF'} />
            ) : (
              <>
                <Power size={18} color={isOnline ? '#0F766E' : '#FFFFFF'} />
                <Text style={[styles.toggleText, { color: isOnline ? '#0F766E' : '#FFFFFF' }]}>
                  {isOnline ? 'ON DUTY' : 'GO ONLINE'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {!isOnline && !eligibility.allowed ? (
          <TouchableOpacity style={styles.warnBox} onPress={onOpenAccount}>
            <Clock size={14} color="#B45309" />
            <Text style={styles.warnText}>{eligibility.reason}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Active Delivery Card */}
      {activeAssignment ? (
        <View style={styles.deliveryCard}>
          <View style={styles.deliveryBadge}>
            <Text style={styles.deliveryBadgeText}>
              {activeAssignment.status === 'ASSIGNED' || activeAssignment.status === 'PENDING_ACK'
                ? 'NEW ASSIGNED DELIVERY'
                : activeAssignment.status.replace(/_/g, ' ')}
            </Text>
            <Text style={styles.deliveryNum}>#{activeAssignment.orderNumber}</Text>
          </View>

          <View style={styles.stopSummary}>
            <MapPin size={16} color="#0F766E" />
            <Text style={styles.stopSummaryText} numberOfLines={2}>
              {activeAssignment.shopNames.join(' → ')} → {activeAssignment.customerAddress}
            </Text>
          </View>

          <View style={styles.deliveryActionRow}>
            <TouchableOpacity style={styles.readyBtn} onPress={handleReadyPress} disabled={busy}>
              <Navigation size={18} color="#FFFFFF" />
              <Text style={styles.readyBtnText}>
                {activeAssignment.status === 'ASSIGNED' || activeAssignment.status === 'PENDING_ACK'
                  ? 'READY — START ROUTE'
                  : 'OPEN NAVIGATION'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.detailsBtn} onPress={onOpenOrders}>
              <Text style={styles.detailsBtnText}>Details</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.idleBox}>
          <CheckCircle2 size={22} color="#0F766E" />
          <View style={{ flex: 1 }}>
            <Text style={styles.idleTitle}>
              {isOnline ? 'Ready for Assignments' : 'Currently Offline'}
            </Text>
            <Text style={styles.idleSub}>
              {isOnline
                ? 'Orders will be assigned automatically with a sound alert.'
                : 'Switch Online when your shift is active to receive deliveries.'}
            </Text>
          </View>
        </View>
      )}

      {/* Daily Objective */}
      <View style={styles.objectiveCard}>
        <View style={styles.objHeader}>
          <Target size={18} color="#0F766E" />
          <Text style={styles.objTitle}>
            {isFullTime ? "Today's Delivery Objective" : "Today's Completed Deliveries"}
          </Text>
          <Text style={styles.objCounter}>
            {isFullTime ? `${completedToday} / ${dailyTarget}` : `${completedToday}`}
          </Text>
        </View>

        {isFullTime ? (
          <>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
            </View>
            <Text style={styles.objSub}>
              {remainingObjective > 0
                ? `${remainingObjective} more delivery order${remainingObjective > 1 ? 's' : ''} remaining to finish today's objective.`
                : 'Daily objective completed! Any extra deliveries today count automatically.'}
            </Text>
          </>
        ) : (
          <Text style={styles.objSub}>
            Each completed parent customer order counts as 1 delivery job.
          </Text>
        )}
      </View>

      {/* Cash Remittance Summary (Strictly separate from earnings) */}
      <TouchableOpacity style={styles.remitBar} onPress={onOpenRemittance}>
        <Banknote size={20} color="#B45309" />
        <View style={{ flex: 1 }}>
          <Text style={styles.remitLabel}>CASH TO REMIT TO GOZI</Text>
          <Text style={styles.remitVal}>{formatRs(rider.cashToDeposit || 0)}</Text>
        </View>
        <ArrowRight size={18} color="#B45309" />
      </TouchableOpacity>

      {/* I AM BUSY Action */}
      <TouchableOpacity style={styles.busyBtn} onPress={handleIAmBusy} disabled={busy}>
        <PauseCircle size={18} color="#B91C1C" />
        <Text style={styles.busyBtnText}>I AM BUSY</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  topCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dutyText: { fontSize: 11, fontWeight: '900', color: '#475569', letterSpacing: 0.6 },
  greeting: { fontSize: 22, fontWeight: '900', color: '#0F172A' },
  shiftLine: { fontSize: 13, fontWeight: '600', color: '#64748B', marginTop: 2 },
  toggleBtn: {
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toggleBtnOn: { backgroundColor: '#ECFDF5', borderWidth: 1.5, borderColor: '#0F766E' },
  toggleBtnOff: { backgroundColor: '#0F766E' },
  toggleText: { fontSize: 12, fontWeight: '900' },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warnText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#92400E' },
  deliveryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 2,
    borderColor: '#0F766E',
    gap: 14,
  },
  deliveryBadge: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  deliveryBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0F766E',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  deliveryNum: { fontSize: 15, fontWeight: '900', color: '#0F172A' },
  stopSummary: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stopSummaryText: { flex: 1, fontSize: 14, fontWeight: '700', color: '#1E293B', lineHeight: 20 },
  deliveryActionRow: { flexDirection: 'row', gap: 10 },
  readyBtn: {
    flex: 1,
    height: 50,
    backgroundColor: '#0F766E',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  readyBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  detailsBtn: {
    paddingHorizontal: 16,
    height: 50,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  detailsBtnText: { color: '#0F172A', fontSize: 13, fontWeight: '800' },
  idleBox: {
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
  objectiveCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  objHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  objTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: '#0F172A' },
  objCounter: { fontSize: 18, fontWeight: '900', color: '#0F766E' },
  progressTrack: {
    height: 10,
    backgroundColor: '#E2E8F0',
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: '#0F766E', borderRadius: 99 },
  objSub: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  remitBar: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  remitLabel: { fontSize: 11, fontWeight: '900', color: '#92400E', letterSpacing: 0.4 },
  remitVal: { fontSize: 18, fontWeight: '900', color: '#B45309', marginTop: 2 },
  busyBtn: {
    height: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  busyBtnText: { fontSize: 14, fontWeight: '900', color: '#B91C1C' },
});
