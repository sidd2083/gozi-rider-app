import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Store,
} from 'lucide-react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { formatRs, transitionAssignmentTx } from '../services/riderService';
import { RiderAssignment, RiderOpsConfig } from '../types/rider';

interface OrdersScreenProps {
  activeAssignment: RiderAssignment | null;
  recentAssignments: RiderAssignment[];
  config: RiderOpsConfig;
}

function openGoogleMaps(lat: number, lng: number, label: string) {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  Linking.openURL(url).catch(() => Alert.alert('Maps Error', `Could not open navigation to ${label}`));
}

function callPhone(phone?: string) {
  if (!phone) return;
  Linking.openURL(`tel:${phone}`).catch(() => {});
}

export const OrdersScreen: React.FC<OrdersScreenProps> = ({
  activeAssignment,
  recentAssignments,
  config,
}) => {
  const [updating, setUpdating] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [deliveryOtp, setDeliveryOtp] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [failModalOpen, setFailModalOpen] = useState(false);
  const [failReason, setFailReason] = useState('Customer unreachable by phone');
  const [liveSubOrders, setLiveSubOrders] = useState<any[]>([]);

  useEffect(() => {
    if (!activeAssignment?.orderId) {
      setLiveSubOrders([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'subOrders'), where('parentOrderId', '==', activeAssignment.orderId)),
      (snap) => {
        const subs = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .filter((s) => !['REJECTED', 'CANCELLED', 'FAILED'].includes(s.status))
          .sort((a, b) => (a.stopOrder || 0) - (b.stopOrder || 0));
        setLiveSubOrders(subs);
      }
    );
    return () => unsub();
  }, [activeAssignment?.orderId]);

  const allShopsOtpVerified =
    liveSubOrders.length > 0 ? liveSubOrders.every((s) => Boolean(s.pickupOtpVerified)) : false;
  const parentPickupOtp =
    activeAssignment?.parentPickupOtp ||
    liveSubOrders[0]?.pickupOtp ||
    (activeAssignment?.pickupOtps ? Object.values(activeAssignment.pickupOtps)[0]?.otp : '') ||
    '';

  useEffect(() => {
    if (!activeAssignment || activeAssignment.status !== 'PENDING_ACK') {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(activeAssignment.acknowledgementDeadlineAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeAssignment]);

  const handleSlideNext = async (
    nextStatus: 'READY' | 'ARRIVED_AT_SHOP' | 'PICKED_UP' | 'DELIVERED'
  ) => {
    if (!activeAssignment) return;
    setUpdating(true);
    try {
      await transitionAssignmentTx({
        assignment: activeAssignment,
        nextStatus,
        config,
        deliveryOtp: deliveryOtp.trim() || undefined,
        deliveryNote: deliveryNote.trim() || undefined,
      });
      if (nextStatus === 'DELIVERED') {
        setDeliveryOtp('');
        setDeliveryNote('');
      }
    } catch (err: any) {
      Alert.alert('Update Failed', err?.message || 'Could not update delivery status.');
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmFail = async () => {
    if (!activeAssignment) return;
    setUpdating(true);
    try {
      await transitionAssignmentTx({
        assignment: activeAssignment,
        nextStatus: 'FAILED',
        config,
        failedReason: failReason.trim() || 'Delivery failed',
      });
      setFailModalOpen(false);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not mark failed.');
    } finally {
      setUpdating(false);
    }
  };

  const renderSlideAction = () => {
    if (!activeAssignment) return null;
    switch (activeAssignment.status) {
      case 'PENDING_ACK':
        return (
          <SlideToConfirm
            label="Slide to Accept Order (READY)"
            color="#EA580C"
            loading={updating}
            onConfirm={() => handleSlideNext('READY')}
          />
        );
      case 'READY':
        return (
          <SlideToConfirm
            label="Slide: Arrived at Shop"
            color="#0284C7"
            loading={updating}
            onConfirm={() => handleSlideNext('ARRIVED_AT_SHOP')}
          />
        );
      case 'ARRIVED_AT_SHOP':
        return (
          <SlideToConfirm
            label={
              allShopsOtpVerified
                ? 'ALL ITEMS PICKED UP → OUT FOR DELIVERY'
                : 'Locked: Waiting for All Shops OTP Verification'
            }
            color="#7C3AED"
            loading={updating}
            disabled={!allShopsOtpVerified}
            onConfirm={() => handleSlideNext('PICKED_UP')}
          />
        );
      case 'PICKED_UP':
        return (
          <SlideToConfirm
            label="Slide: Mark Delivered"
            color="#059669"
            loading={updating}
            onConfirm={() => handleSlideNext('DELIVERED')}
          />
        );
      default:
        return null;
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {activeAssignment ? (
        <View style={styles.activeCard}>
          {/* Header & Timer */}
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.orderTag}>ORDER {activeAssignment.orderNumber}</Text>
              <Text style={styles.statusText}>{activeAssignment.status.replace(/_/g, ' ')}</Text>
            </View>
            {activeAssignment.status === 'PENDING_ACK' ? (
              <View style={styles.timerBadge}>
                <Clock size={14} color="#B91C1C" />
                <Text style={styles.timerText}>
                  {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </Text>
              </View>
            ) : (
              <View style={styles.earnBadge}>
                <Text style={styles.earnBadgeText}>
                  {activeAssignment.isNightShift ? 'Night ' : ''}
                  Payout {formatRs(activeAssignment.riderEstimatedEarning)}
                </Text>
              </View>
            )}
          </View>

          {/* Payment Collection Alert */}
          <View
            style={[
              styles.paymentBanner,
              activeAssignment.paymentMethod === 'cod' ? styles.codBanner : styles.onlineBanner,
            ]}
          >
            <Text
              style={[
                styles.paymentBannerText,
                { color: activeAssignment.paymentMethod === 'cod' ? '#92400E' : '#065F46' },
              ]}
            >
              {activeAssignment.paymentMethod === 'cod'
                ? `COLLECT CASH ON DELIVERY: ${formatRs(activeAssignment.codAmountToCollect)}`
                : 'PAID ONLINE — DO NOT COLLECT CASH'}
            </Text>
          </View>

          {/* Pickup Stops */}
          {parentPickupOtp && ['READY', 'ARRIVED_AT_SHOP'].includes(activeAssignment.status) ? (
            <View style={{
              marginTop: 12,
              backgroundColor: '#F0FDFA',
              borderColor: '#5EEAD4',
              borderWidth: 1.5,
              borderRadius: 14,
              padding: 12,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, fontWeight: '900', color: '#0F766E' }}>PARENT PICKUP OTP</Text>
                <Text style={{ fontSize: 11, color: '#115E59' }}>
                  Show this 6-digit code to each shop at pickup
                </Text>
              </View>
              <Text style={{ fontSize: 22, fontWeight: '900', color: '#0F766E', letterSpacing: 3 }}>
                {parentPickupOtp}
              </Text>
            </View>
          ) : null}

          <Text style={styles.blockTitle}>Pickup Stop(s) ({liveSubOrders.length || activeAssignment.pickupStops?.length || 1})</Text>
          {(activeAssignment.pickupStops?.length
            ? activeAssignment.pickupStops
            : [
                {
                  shopId: 'shop',
                  shopName: activeAssignment.shopNames[0] || 'Gozi Partner Shop',
                  shopAddress: 'Hetauda',
                  lat: 27.4287,
                  lng: 85.0331,
                  subOrderId: '1',
                  subOrderNumber: activeAssignment.orderNumber,
                  status: 'PACKED',
                },
              ]
          ).map((stop, idx) => {
            const matchedSub = liveSubOrders.find((s) => s.shopId === stop.shopId);
            const verified = Boolean(matchedSub?.pickupOtpVerified ?? activeAssignment.pickupOtps?.[stop.shopId]?.verified);
            return (
            <View key={stop.subOrderId || idx} style={styles.stopBox}>
              <View style={styles.stopIcon}>
                <Store size={18} color="#0F766E" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.stopName}>{idx + 1}. {stop.shopName}</Text>
                <Text style={styles.stopAddr}>{stop.shopAddress || 'Hetauda'}</Text>
                <Text style={{ fontSize: 11, fontWeight: '900', color: verified ? '#059669' : '#D97706', marginTop: 2 }}>
                  {verified ? 'OTP Verified ✓' : 'Waiting for Shop OTP Verification'}
                </Text>
              </View>
              {stop.shopPhone ? (
                <TouchableOpacity style={styles.iconBtn} onPress={() => callPhone(stop.shopPhone)}>
                  <Phone size={16} color="#0F766E" />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={styles.navBtn}
                onPress={() => openGoogleMaps(stop.lat, stop.lng, stop.shopName)}
              >
                <Navigation size={15} color="#FFFFFF" />
                <Text style={styles.navBtnText}>Map</Text>
              </TouchableOpacity>
            </View>
            );
          })}

          {/* Customer Dropoff */}
          <Text style={styles.blockTitle}>Customer Dropoff</Text>
          <View style={styles.stopBox}>
            <View style={[styles.stopIcon, { backgroundColor: '#FEF3C7' }]}>
              <MapPin size={18} color="#B45309" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stopName}>{activeAssignment.customerName}</Text>
              <Text style={styles.stopAddr}>{activeAssignment.customerAddress}</Text>
            </View>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => callPhone(activeAssignment.customerPhone)}
            >
              <Phone size={16} color="#0F766E" />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.navBtn, { backgroundColor: '#B45309' }]}
              onPress={() =>
                openGoogleMaps(
                  activeAssignment.dropoffLat,
                  activeAssignment.dropoffLng,
                  activeAssignment.customerName
                )
              }
            >
              <Navigation size={15} color="#FFFFFF" />
              <Text style={styles.navBtnText}>Go</Text>
            </TouchableOpacity>
          </View>

          {/* Optional Proof / Note on Picked Up */}
          {activeAssignment.status === 'PICKED_UP' ? (
            <View style={styles.proofBox}>
              <TextInput
                style={styles.smallInput}
                placeholder="Optional OTP / Handover Code"
                value={deliveryOtp}
                onChangeText={setDeliveryOtp}
                keyboardType="number-pad"
              />
              <TextInput
                style={styles.smallInput}
                placeholder="Optional Delivery Note (e.g. Left at gate)"
                value={deliveryNote}
                onChangeText={setDeliveryNote}
              />
            </View>
          ) : null}

          {/* Slide To Confirm */}
          <View style={{ marginTop: 14 }}>{renderSlideAction()}</View>

          {activeAssignment.status !== 'PENDING_ACK' ? (
            <TouchableOpacity style={styles.failLink} onPress={() => setFailModalOpen(true)}>
              <AlertTriangle size={14} color="#DC2626" />
              <Text style={styles.failLinkText}>Report Delivery Issue / Failed</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <PackageCheck size={36} color="#0F766E" />
          <Text style={styles.emptyTitle}>No Active Order Right Now</Text>
          <Text style={styles.emptySub}>
            New assignments will pop up here with a loud alert. Keep your status Online on the Home tab.
          </Text>
        </View>
      )}

      {/* Recent Deliveries */}
      <Text style={styles.historyTitle}>Recent Assignments</Text>
      {recentAssignments.length === 0 ? (
        <Text style={styles.historyEmpty}>No completed deliveries recorded yet.</Text>
      ) : (
        recentAssignments.map((a) => (
          <View key={a.id} style={styles.historyRow}>
            <CheckCircle2
              size={18}
              color={a.status === 'DELIVERED' ? '#059669' : '#DC2626'}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.historyOrder}>
                {a.orderNumber} • {a.shopNames[0] || 'Gozi'}
              </Text>
              <Text style={styles.historySub} numberOfLines={1}>
                {a.customerAddress}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.historyStatus}>{a.status}</Text>
              {a.riderEstimatedEarning > 0 ? (
                <Text style={styles.historyAmt}>{formatRs(a.riderEstimatedEarning)}</Text>
              ) : null}
            </View>
          </View>
        ))
      )}

      {/* Failed Reason Modal */}
      <Modal visible={failModalOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Mark Delivery Failed</Text>
            <Text style={styles.modalSub}>Enter the reason why this delivery could not be completed:</Text>
            <TextInput
              style={styles.modalInput}
              value={failReason}
              onChangeText={setFailReason}
              placeholder="Reason..."
              multiline
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setFailModalOpen(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirm}
                onPress={handleConfirmFail}
                disabled={updating}
              >
                <Text style={styles.modalConfirmText}>Confirm Failed</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  activeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderTag: { fontSize: 12, fontWeight: '900', color: '#0F766E' },
  statusText: { fontSize: 18, fontWeight: '900', color: '#0F172A', marginTop: 2 },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
  },
  timerText: { color: '#B91C1C', fontSize: 15, fontWeight: '900' },
  earnBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
  },
  earnBadgeText: { color: '#047857', fontSize: 12, fontWeight: '800' },
  paymentBanner: {
    marginTop: 12,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
  },
  codBanner: { backgroundColor: '#FEF3C7' },
  onlineBanner: { backgroundColor: '#D1FAE5' },
  paymentBannerText: { fontSize: 13, fontWeight: '900' },
  blockTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    marginTop: 14,
    marginBottom: 6,
  },
  stopBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 6,
  },
  stopIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#CCFBF1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopName: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  stopAddr: { fontSize: 12, color: '#64748B', marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F766E',
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
  },
  navBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  proofBox: { gap: 8, marginTop: 10 },
  smallInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 13,
    fontWeight: '600',
  },
  failLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingVertical: 8,
  },
  failLinkText: { color: '#DC2626', fontSize: 13, fontWeight: '700' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  emptySub: { fontSize: 13, color: '#64748B', textAlign: 'center', lineHeight: 19 },
  historyTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 8 },
  historyEmpty: { fontSize: 13, color: '#64748B' },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  historyOrder: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  historySub: { fontSize: 12, color: '#64748B' },
  historyStatus: { fontSize: 11, fontWeight: '800', color: '#0F766E' },
  historyAmt: { fontSize: 13, fontWeight: '900', color: '#059669' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  modalSub: { fontSize: 13, color: '#64748B' },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
    minHeight: 72,
    fontSize: 14,
  },
  modalBtns: { flexDirection: 'row', gap: 10 },
  modalCancel: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCancelText: { fontWeight: '800', color: '#475569' },
  modalConfirm: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalConfirmText: { fontWeight: '800', color: '#FFFFFF' },
});
