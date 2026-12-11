import React, { useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { signOut } from 'firebase/auth';
import { Bell, Bike, Calendar, Clock, LogOut, UserCheck } from 'lucide-react-native';
import { auth } from '../config/firebase';
import { bookSlotTx, cancelSlotBookingTx } from '../services/riderService';
import { setupRiderNotifications } from '../services/notificationService';
import { Rider, RiderOpsConfig, RiderSlot, RiderSlotBooking } from '../types/rider';

interface AccountScreenProps {
  rider: Rider;
  config: RiderOpsConfig;
  slots: RiderSlot[];
  bookings: RiderSlotBooking[];
}

export const AccountScreen: React.FC<AccountScreenProps> = ({
  rider,
  config,
  slots,
  bookings,
}) => {
  const isFullTime = (rider.riderType || 'PART_TIME') === 'FULL_TIME';
  const [busyId, setBusyId] = useState<string | null>(null);

  const bookedSlotIds = new Set(
    bookings.filter((b) => b.status === 'BOOKED').map((b) => b.slotId)
  );

  const handleBookSlot = async (slot: RiderSlot) => {
    setBusyId(slot.id);
    try {
      await bookSlotTx({ slotId: slot.id, riderId: rider.id, riderName: rider.name });
      Alert.alert('Shift Reserved', `${slot.startTime} - ${slot.endTime} (${slot.zone}) booked!`);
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
      Alert.alert('Shift Cancelled', 'Your shift reservation has been cancelled.');
    } catch (err: any) {
      Alert.alert('Cannot Cancel', err?.message || 'Cancellation failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRefreshAlerts = async () => {
    const token = await setupRiderNotifications();
    Alert.alert(
      'Alert Permissions',
      token
        ? 'Push notifications & loud assignment sound alerts are enabled.'
        : 'Please allow notifications & sound for Gozi Rider in Android Settings so you never miss an assignment.'
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Personal & Vehicle Information */}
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
            Zone: {rider.zone || 'Hetauda Central'} • {rider.riderType}
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Bike size={18} color="#0F766E" />
          <Text style={styles.cardTitle}>Vehicle & Assignment Rules</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Vehicle Type</Text>
          <Text style={styles.infoVal}>
            {rider.vehicleType || 'BIKE'}
            {(rider.vehicleType || 'BIKE') === 'CYCLE' ? ' (Up to 2 km)' : ''}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Plate / ID</Text>
          <Text style={styles.infoVal}>{rider.vehicleNumber || rider.riderNumber}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Account Status</Text>
          <Text style={styles.infoVal}>{rider.isActive ? 'Active' : 'Suspended'}</Text>
        </View>
      </View>

      {/* Shift Information */}
      {isFullTime ? (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Clock size={18} color="#0F766E" />
            <Text style={styles.cardTitle}>Working Shift & Objective</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Daily Shift Hours</Text>
            <Text style={styles.infoVal}>
              {rider.shiftStartTime || config.defaultShiftStartTime || '10:00'} –{' '}
              {rider.shiftEndTime || config.defaultShiftEndTime || '21:00'}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Daily Delivery Objective</Text>
            <Text style={styles.infoVal}>
              {rider.todayDeliveries || 0} / {(rider as any).dailyDeliveryTarget ?? 12} orders
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Calendar size={18} color="#0F766E" />
            <Text style={styles.cardTitle}>Available Part-Time Shifts</Text>
          </View>
          <Text style={styles.helperText}>
            Reserve one active shift at a time to receive deliveries.
          </Text>

          {slots.length === 0 ? (
            <Text style={styles.emptyText}>No open shifts scheduled by Admin yet.</Text>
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
                        {spotsLeft === 0 ? 'Full' : 'Book'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })
          )}
        </View>
      )}

      <TouchableOpacity style={styles.alertBtn} onPress={handleRefreshAlerts}>
        <Bell size={18} color="#0F766E" />
        <Text style={styles.alertBtnText}>Check Notification & Sound Permission</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.logoutBtn} onPress={() => signOut(auth)}>
        <LogOut size={18} color="#DC2626" />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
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
  name: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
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
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  infoLabel: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  infoVal: { fontSize: 13, color: '#0F172A', fontWeight: '800' },
  helperText: { fontSize: 12, color: '#64748B', lineHeight: 18 },
  emptyText: { fontSize: 13, color: '#64748B' },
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
  alertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    height: 48,
    borderRadius: 14,
  },
  alertBtnText: { color: '#0F766E', fontSize: 14, fontWeight: '800' },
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
