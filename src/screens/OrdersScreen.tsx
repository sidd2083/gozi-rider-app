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
  Lock,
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
  onOpenMap: () => void;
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
  onOpenMap,
}) => {
  const [updating, setUpdating] = useState(false);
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

  const handleTransition = async (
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
      if (nextStatus === 'READY') {
        onOpenMap();
      }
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
      Alert.alert('Error', err?.message || 'Could not report issue.');
    } finally {
      setUpdating(false);
    }
  };

  const renderPrimaryAction = () => {
    if (!activeAssignment) return null;
    if (activeAssignment.status === 'ASSIGNED' || activeAssignment.status === 'PENDING_ACK') {
      return (
        <View style={{ gap: 10 }}>
          <TouchableOpacity
            style={styles.readyBigBtn}
            disabled={updating}
            onPress={() => handleTransition('READY')}
          >
            <Navigation size={20} color="#FFFFFF" />
            <Text style={styles.readyBigBtnText}>
              {updating ? 'Starting Route...' : 'READY — OPEN NAVIGATION'}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (activeAssignment.status === 'READY' || activeAssignment.status === 'ARRIVED_AT_SHOP') {
      return (
        <View style={{ gap: 10 }}>
          {activeAssignment.status === 'READY' ? (
            <SlideToConfirm
              label="Slide: Arrived at Pickup Shop"
              color="#0284C7"
              loading={updating}
              onConfirm={() => handleTransition('ARRIVED_AT_SHOP')}
            />
          ) : null}

          <SlideToConfirm
            label={
              allShopsOtpVerified
                ? 'ALL ITEMS PICKED UP → OUT FOR DELIVERY'
                : 'Locked Until Every Shop Verifies Pickup OTP'
            }
            color="#7C3AED"
            loading={updating}
            disabled={!allShopsOtpVerified}
            onConfirm={() => handleTransition('PICKED_UP')}
          />

          {allShopsOtpVerified ? (
            <TouchableOpacity
              style={styles.accessibleFallbackBtn}
              disabled={updating}
              onPress={() => handleTransition('PICKED_UP')}
            >
              <Text style={styles.accessibleFallbackText}>
                Confirm All Items Picked Up → Out For Delivery
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.lockHint}>
              <Lock size={14} color="#64748B" />
              <Text style={styles.lockHintText}>
                Every pickup stop must enter your 6-digit Pickup OTP independently to unlock.
              </Text>
            </View>
          )}
        </View>
      );
    }

    if (activeAssignment.status === 'PICKED_UP') {
      return (
        <View style={{ gap: 10 }}>
          <SlideToConfirm
            label="Slide: Verify OTP & Mark Delivered"
            color="#059669"
            loading={updating}
            onConfirm={() => handleTransition('DELIVERED')}
          />
          <TouchableOpacity
            style={[styles.accessibleFallbackBtn, { backgroundColor: '#059669' }]}
            disabled={updating}
            onPress={() => handleTransition('DELIVERED')}
          >
            <Text style={styles.accessibleFallbackText}>Confirm Delivered</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return null;
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {activeAssignment ? (
        <View style={styles.activeCard}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.orderTag}>ORDER #{activeAssignment.orderNumber}</Text>
              <Text style={styles.statusText}>
                {activeAssignment.status === 'ASSIGNED' || activeAssignment.status === 'PENDING_ACK'
                  ? 'ASSIGNED TO YOU'
                  : activeAssignment.status.replace(/_/g, ' ')}
              </Text>
            </View>

            <TouchableOpacity style={styles.mapQuickBtn} onPress={onOpenMap}>
              <Navigation size={15} color="#FFFFFF" />
              <Text style={styles.mapQuickText}>Live Map</Text>
            </TouchableOpacity>
          </View>

          {/* Payment Banner */}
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
                ? `COLLECT CASH FROM CUSTOMER: ${formatRs(activeAssignment.codAmountToCollect)}`
                : 'PREPAID ONLINE — DO NOT COLLECT CASH'}
            </Text>
          </View>

          {/* Single 6-Digit Parent Order Pickup OTP */}
          {parentPickupOtp &&
          ['ASSIGNED', 'PENDING_ACK', 'READY', 'ARRIVED_AT_SHOP'].includes(activeAssignment.status) ? (
            <View style={styles.otpBanner}>
              <View style={{ flex: 1 }}>
                <Text style={styles.otpBannerTitle}>PARENT ORDER PICKUP OTP</Text>
                <Text style={styles.otpBannerSub}>
                  Show this 6-digit code at each shop stop below
                </Text>
              </View>
              <Text style={styles.otpCodeText}>{parentPickupOtp}</Text>
            </View>
          ) : null}

          {/* Dynamic Backend-Sequenced Pickup Stops */}
          <Text style={styles.blockTitle}>
            Pickup Sequence ({liveSubOrders.length || activeAssignment.pickupStops?.length || 1} Stop
            {(liveSubOrders.length || activeAssignment.pickupStops?.length || 1) > 1 ? 's' : ''})
          </Text>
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
            const verified = Boolean(
              matchedSub?.pickupOtpVerified ?? activeAssignment.pickupOtps?.[stop.shopId]?.verified
            );
            return (
              <View key={stop.subOrderId || idx} style={styles.stopBox}>
                <View style={[styles.stopIcon, verified && { backgroundColor: '#DCFCE7' }]}>
                  <Store size={18} color={verified ? '#15803D' : '#0F766E'} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stopName}>
                    Stop {idx + 1}: {stop.shopName}
                  </Text>
                  <Text style={styles.stopAddr}>{stop.shopAddress || 'Hetauda'}</Text>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: verified ? '#15803D' : '#D97706',
                      marginTop: 2,
                    }}
                  >
                    {verified ? 'OTP Verified ✓' : 'Waiting for Shop Verification'}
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
                  <Navigation size={14} color="#FFFFFF" />
                  <Text style={styles.navBtnText}>Maps</Text>
                </TouchableOpacity>
              </View>
            );
          })}

          {/* Customer Destination */}
          <Text style={styles.blockTitle}>Final Destination: Customer</Text>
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
              <Navigation size={14} color="#FFFFFF" />
              <Text style={styles.navBtnText}>Go</Text>
            </TouchableOpacity>
          </View>

          {/* Customer Delivery OTP Input */}
          {activeAssignment.status === 'PICKED_UP' ? (
            <View style={styles.proofBox}>
              <Text style={styles.otpPromptLabel}>Customer Delivery Verification</Text>
              <TextInput
                style={styles.smallInput}
                placeholder="Enter Customer 4-Digit Delivery OTP *"
                value={deliveryOtp}
                onChangeText={setDeliveryOtp}
                keyboardType="number-pad"
                maxLength={6}
              />
              <TextInput
                style={styles.smallInput}
                placeholder="Optional Delivery Note"
                value={deliveryNote}
                onChangeText={setDeliveryNote}
              />
            </View>
          ) : null}

          <View style={{ marginTop: 14 }}>{renderPrimaryAction()}</View>

          {['READY', 'ARRIVED_AT_SHOP', 'PICKED_UP'].includes(activeAssignment.status) ? (
            <TouchableOpacity style={styles.failLink} onPress={() => setFailModalOpen(true)}>
              <AlertTriangle size={14} color="#DC2626" />
              <Text style={styles.failLinkText}>Report Customer Unreachable / Failed Delivery</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <PackageCheck size={36} color="#0F766E" />
          <Text style={styles.emptyTitle}>No Active Delivery</Text>
          <Text style={styles.emptySub}>
            Stay Online on Home. Your next assigned delivery will appear automatically.
          </Text>
        </View>
      )}

      {/* Completed History (counts only — zero payout math) */}
      <Text style={styles.historyTitle}>Recent Completed Deliveries</Text>
      {recentAssignments.length === 0 ? (
        <Text style={styles.historyEmpty}>No completed deliveries recorded yet.</Text>
      ) : (
        recentAssignments.slice(0, 15).map((a) => (
          <View key={a.id} style={styles.historyRow}>
            <CheckCircle2
              size={18}
              color={a.status === 'DELIVERED' ? '#059669' : '#64748B'}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.historyOrder}>
                #{a.orderNumber} • {a.shopNames.join(', ')}
              </Text>
              <Text style={styles.historySub} numberOfLines={1}>
                {a.customerAddress}
              </Text>
            </View>
            <Text style={styles.historyStatus}>{a.status}</Text>
          </View>
        ))
      )}

      <Modal visible={failModalOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report Delivery Issue</Text>
            <Text style={styles.modalSub}>Describe why the customer could not receive this order:</Text>
            <TextInput
              style={styles.modalInput}
              value={failReason}
              onChangeText={setFailReason}
              placeholder="Reason..."
              multiline
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setFailModalOpen(false)}>
                <Text style={styles.modalCancelText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirm}
                onPress={handleConfirmFail}
                disabled={updating}
              >
                <Text style={styles.modalConfirmText}>Submit</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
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
  statusText: { fontSize: 17, fontWeight: '900', color: '#0F172A', marginTop: 2 },
  mapQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0F766E',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  mapQuickText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  paymentBanner: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  codBanner: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  onlineBanner: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  paymentBannerText: { fontSize: 12, fontWeight: '900', textAlign: 'center' },
  otpBanner: {
    marginTop: 12,
    backgroundColor: '#F0FDFA',
    borderColor: '#5EEAD4',
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  otpBannerTitle: { fontSize: 11, fontWeight: '900', color: '#0F766E' },
  otpBannerSub: { fontSize: 11, color: '#115E59', marginTop: 2 },
  otpCodeText: { fontSize: 22, fontWeight: '900', color: '#0F766E', letterSpacing: 3 },
  blockTitle: { fontSize: 12, fontWeight: '800', color: '#64748B', marginTop: 14, marginBottom: 6 },
  stopBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  stopIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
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
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0F766E',
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
  },
  navBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  proofBox: { marginTop: 12, gap: 8 },
  otpPromptLabel: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  smallInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  readyBigBtn: {
    height: 54,
    borderRadius: 14,
    backgroundColor: '#0F766E',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  readyBigBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  accessibleFallbackBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: '#7C3AED',
    justifyContent: 'center',
    alignItems: 'center',
  },
  accessibleFallbackText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  lockHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    padding: 10,
    borderRadius: 10,
  },
  lockHintText: { flex: 1, fontSize: 11, color: '#64748B', fontWeight: '600' },
  failLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 14,
    paddingVertical: 6,
  },
  failLinkText: { color: '#DC2626', fontSize: 12, fontWeight: '800' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  emptySub: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 4 },
  historyTitle: { fontSize: 14, fontWeight: '900', color: '#334155', marginTop: 6 },
  historyEmpty: { fontSize: 13, color: '#64748B' },
  historyRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  historyOrder: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  historySub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  historyStatus: { fontSize: 10, fontWeight: '900', color: '#475569' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: '900', color: '#0F172A' },
  modalSub: { fontSize: 13, color: '#475569' },
  modalInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
    minHeight: 72,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  modalCancel: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCancelText: { fontWeight: '800', color: '#475569' },
  modalConfirm: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalConfirmText: { fontWeight: '800', color: '#FFFFFF' },
});
