import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { signOut } from 'firebase/auth';
import { Calendar, Clock, LogOut, UserCheck } from 'lucide-react-native';
import { auth } from '../config/firebase';
import {
  bookSlotTx,
  cancelSlotBookingTx,
  formatRs,
  submitOvertimeRequest,
  todayDateString,
} from '../services/riderService';
import {
  Rider,
  RiderOpsConfig,
  RiderOvertimeRequest,
  RiderSlot,
  RiderSlotBooking,
} from '../types/rider';

interface AccountScreenProps {
  rider: Rider;
  config: RiderOpsConfig;
  slots: RiderSlot[];
  bookings: RiderSlotBooking[];
  overtimeRequests: RiderOvertimeRequest[];
}

export const AccountScreen: React.FC<AccountScreenProps> = ({
  rider,
  config,
  slots,
  bookings,
  overtimeRequests,
}) => {
  const isFullTime = (rider.riderType || 'PART_TIME') === 'FULL_TIME';
  const [otStart, setOtStart] = useState('18:00');
  const [otEnd, setOtEnd] = useState('21:00');
  const [otReason, setOtReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const bookedSlotIds = new Set(
    bookings.filter((b) => b.status === 'BOOKED').map((b) => b.slotId)
  );

  const handleBookSlot = async (slot: RiderSlot) => {
    setBusyId(slot.id);
    try {
      await bookSlotTx({ slotId: slot.id, riderId: rider.id, riderName: rider.name });
      Alert.alert('Slot Reserved', `${slot.startTime} - ${slot.endTime} (${slot.zone}) booked!`);
    } catch (err: any) {
      Alert.alert('Booking Failed', err?.message || 'Could not reserve slot.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelSlot = async (slotId: string) => {
    setBusyId(slotId);
    try {
      await cancelSlotBookingTx({ slotId, riderId: rider.id });
      Alert.alert('Booking Cancelled', 'Your slot reservation has been cancelled.');
    } catch (err: any) {
      Alert.alert('Cannot Cancel', err?.message || 'Cancellation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitOvertime = async () => {
    setBusyId('ot');
    try {
      await submitOvertimeRequest({
        riderId: rider.id,
        riderName: rider.name,
        date: todayDateString(),
        requestedStartTime: otStart.trim(),
        requestedEndTime: otEnd.trim(),
        reason: otReason.trim(),
      });
      setOtReason('');
      Alert.alert('Request Sent', 'Your extra hours request has been sent to Admin for approval.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to submit overtime request.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Profile Card */}
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <UserCheck size={28} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{rider.name}</Text>
          <Text style={styles.sub}>
            @{rider.username || rider.riderNumber} • {rider.phone}
          </Text>
          <Text style={styles.sub}>
            Zone: {rider.zone || 'Hetauda Central'} • Vehicle: {rider.vehicleNumber || 'N/A'}
          </Text>
        </View>
      </View>

      {isFullTime ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Clock size={18} color="#0F766E" />
            <Text style={styles.cardTitle}>Request Extra Working Hours</Text>
          </View>
          <Text style={styles.helperText}>
            Normal shift: {rider.shiftStartTime || config.defaultShiftStartTime} –{' '}
            {rider.shiftEndTime || config.defaultShiftEndTime} (Rs. {config.payoutFullTimeMinRs ?? 20}–{config.payoutFullTimeMaxRs ?? 35}/order). Approved overtime pays Rs. 20–{config.payoutOvertimeMaxRs ?? 50}/order (Night 9–12: Rs. {config.payoutNightMinRs ?? 30}–{config.payoutNightMaxRs ?? 60}).
          </Text>

          <View style={styles.rowInputs}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Start (HH:MM)"
              value={otStart}
              onChangeText={setOtStart}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="End (HH:MM)"
              value={otEnd}
              onChangeText={setOtEnd}
            />
          </View>
          <TextInput
            style={styles.input}
            placeholder="Reason (optional)"
            value={otReason}
            onChangeText={setOtReason}
          />
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleSubmitOvertime}
            disabled={busyId === 'ot'}
          >
            <Text style={styles.primaryBtnText}>Submit Overtime Request</Text>
          </TouchableOpacity>

          {overtimeRequests.map((ot) => (
            <View key={ot.id} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle}>
                  {ot.date} • {ot.approvedStartTime || ot.requestedStartTime} –{' '}
                  {ot.approvedEndTime || ot.requestedEndTime}
                </Text>
                {ot.reviewNote ? <Text style={styles.itemSub}>{ot.reviewNote}</Text> : null}
              </View>
              <Text style={styles.statusPill}>{ot.status.toUpperCase()}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Calendar size={18} color="#0F766E" />
            <Text style={styles.cardTitle}>Available Working Slots</Text>
          </View>
          <Text style={styles.helperText}>
            Reserve a slot to go online and earn Rs. {config.payoutPartTimeMinRs ?? 20}–{config.payoutPartTimeMaxRs ?? 50}/order (Night 9–12: Rs. {config.payoutNightMinRs ?? 30}–{config.payoutNightMaxRs ?? 60}).
          </Text>

          {slots.length === 0 ? (
            <Text style={styles.emptyText}>No open slots published by Admin yet.</Text>
          ) : (
            slots.map((slot) => {
              const isBooked = bookedSlotIds.has(slot.id);
              const spotsLeft = Math.max(0, slot.maxRiders - (slot.bookedCount || 0));
              return (
                <View key={slot.id} style={styles.slotRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>
                      {slot.date} • {slot.startTime} – {slot.endTime}
                    </Text>
                    <Text style={styles.itemSub}>
                      {slot.zone} • {spotsLeft} spots left
                      {slot.incentiveAmount ? ` • +${formatRs(slot.incentiveAmount)} Bonus` : ''}
                    </Text>
                  </View>
                  {isBooked ? (
                    <TouchableOpacity
                      style={styles.cancelSlotBtn}
                      onPress={() => handleCancelSlot(slot.id)}
                      disabled={busyId === slot.id}
                    >
                      <Text style={styles.cancelSlotText}>Cancel</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={[styles.bookBtn, spotsLeft === 0 && { backgroundColor: '#CBD5E1' }]}
                      disabled={spotsLeft === 0 || busyId === slot.id}
                      onPress={() => handleBookSlot(slot)}
                    >
                      <Text style={styles.bookBtnText}>
                        {spotsLeft === 0 ? 'Full' : 'Reserve'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })
          )}
        </View>
      )}

      <TouchableOpacity style={styles.logoutBtn} onPress={() => signOut(auth)}>
        <LogOut size={18} color="#DC2626" />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  name: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  sub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  helperText: { fontSize: 12, color: '#64748B', lineHeight: 18 },
  rowInputs: { flexDirection: 'row', gap: 10 },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: '#0F766E',
    height: 46,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  emptyText: { fontSize: 13, color: '#64748B' },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 12,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  itemTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  itemSub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  statusPill: { fontSize: 11, fontWeight: '900', color: '#0F766E' },
  bookBtn: {
    backgroundColor: '#0F766E',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  bookBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  cancelSlotBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  cancelSlotText: { color: '#B91C1C', fontSize: 12, fontWeight: '800' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    height: 50,
    borderRadius: 16,
  },
  logoutText: { color: '#DC2626', fontSize: 15, fontWeight: '800' },
});
