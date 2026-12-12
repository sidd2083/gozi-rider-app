import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Crosshair, ExternalLink, Flame, Lock, MapPin, Navigation, Phone, Store } from 'lucide-react-native';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db, firebaseConfig } from '../config/firebase';
import { SlideToConfirm } from '../components/SlideToConfirm';
import { transitionAssignmentTx } from '../services/riderService';
import { Rider, RiderAssignment, RiderHotspot, RiderOpsConfig } from '../types/rider';

interface MapScreenProps {
  rider: Rider;
  activeAssignment: RiderAssignment | null;
  config: RiderOpsConfig;
  hotspots: RiderHotspot[];
  onOpenOrders?: () => void;
}

interface RouteState {
  coords: Array<{ latitude: number; longitude: number }>;
  distanceText: string;
  durationText: string;
  nextInstruction: string;
  targetLabel: string;
  targetAddress: string;
}

const LIGHT_GOOGLE_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f8fafc' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#334155' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#f1f5f9' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#fde68a' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#bae6fd' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#dcfce7' }] },
];

function decodePolyline(encoded: string): Array<{ latitude: number; longitude: number }> {
  const poly: Array<{ latitude: number; longitude: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let b = 0;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += (result & 1) !== 0 ? ~(result >> 1) : result >> 1;

    poly.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return poly;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function approxRoadKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.max(0.2, R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25);
}

function hotspotColor(level: RiderHotspot['demandLevel']) {
  switch (level) {
    case 'SURGE':
      return { fill: 'rgba(220, 38, 38, 0.16)', stroke: '#DC2626', badge: '#FEE2E2', text: '#B91C1C' };
    case 'HIGH':
      return { fill: 'rgba(234, 88, 12, 0.14)', stroke: '#EA580C', badge: '#FFEDD5', text: '#C2410C' };
    case 'MEDIUM':
      return { fill: 'rgba(217, 119, 6, 0.12)', stroke: '#D97706', badge: '#FEF3C7', text: '#B45309' };
    default:
      return { fill: 'rgba(15, 118, 110, 0.10)', stroke: '#0F766E', badge: '#CCFBF1', text: '#0F766E' };
  }
}

export const MapScreen: React.FC<MapScreenProps> = ({
  rider,
  activeAssignment,
  config,
  hotspots,
  onOpenOrders,
}) => {
  const mapRef = useRef<MapView | null>(null);
  const riderLat = rider.lat ?? 27.4287;
  const riderLng = rider.lng ?? 85.0331;

  const [liveSubOrders, setLiveSubOrders] = useState<any[]>([]);
  const [updating, setUpdating] = useState(false);
  const [deliveryOtp, setDeliveryOtp] = useState('');
  const [navTarget, setNavTarget] = useState<{
    lat: number;
    lng: number;
    label: string;
    address: string;
    mode: 'pickup' | 'dropoff' | 'hotspot';
    stopIdx?: number;
  } | null>(null);
  const [route, setRoute] = useState<RouteState | null>(null);

  useEffect(() => {
    if (!activeAssignment?.orderId) {
      setLiveSubOrders([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'subOrders'), where('parentOrderId', '==', activeAssignment.orderId)),
      (snap) => {
        setLiveSubOrders(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }))
            .filter((s) => !['REJECTED', 'CANCELLED', 'FAILED'].includes(s.status))
        );
      }
    );
  }, [activeAssignment?.orderId]);

  const stops = activeAssignment?.pickupStops || [];
  const nextUnverifiedIdx = stops.findIndex((st) => {
    const sub = liveSubOrders.find((s) => s.shopId === st.shopId);
    return !(sub?.pickupOtpVerified ?? activeAssignment?.pickupOtps?.[st.shopId]?.verified);
  });
  const activePickupStop = nextUnverifiedIdx >= 0 ? stops[nextUnverifiedIdx] : stops[0];

  // Auto-select destination: next unverified pickup stop -> then customer dropoff on PICKED_UP
  useEffect(() => {
    if (!activeAssignment) {
      if (navTarget?.mode !== 'hotspot') setNavTarget(null);
      return;
    }
    if (activeAssignment.status === 'PICKED_UP' || (stops.length > 0 && nextUnverifiedIdx === -1)) {
      setNavTarget({
        lat: activeAssignment.dropoffLat,
        lng: activeAssignment.dropoffLng,
        label: `Deliver to ${activeAssignment.customerName}`,
        address: activeAssignment.customerAddress,
        mode: 'dropoff',
      });
    } else if (activePickupStop) {
      setNavTarget({
        lat: activePickupStop.lat,
        lng: activePickupStop.lng,
        label: `Pickup ${nextUnverifiedIdx + 1}/${stops.length}: ${activePickupStop.shopName}`,
        address: activePickupStop.shopAddress || 'Hetauda',
        mode: 'pickup',
        stopIdx: nextUnverifiedIdx + 1,
      });
    }
  }, [activeAssignment?.id, activeAssignment?.status, nextUnverifiedIdx]);

  useEffect(() => {
    if (!navTarget) {
      setRoute(null);
      return;
    }

    let cancelled = false;
    const fetchDirections = async () => {
      try {
        const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${riderLat},${riderLng}&destination=${navTarget.lat},${navTarget.lng}&mode=driving&key=${firebaseConfig.apiKey}`;
        const res = await fetch(url);
        const json = await res.json();
        if (cancelled) return;
        const leg = json?.routes?.[0]?.legs?.[0];
        const poly = json?.routes?.[0]?.overview_polyline?.points;
        if (leg && poly) {
          setRoute({
            coords: decodePolyline(poly),
            distanceText: leg.distance?.text || '',
            durationText: leg.duration?.text || '',
            nextInstruction: stripHtml(leg.steps?.[0]?.html_instructions || 'Follow highlighted road route'),
            targetLabel: navTarget.label,
            targetAddress: navTarget.address,
          });
          return;
        }
      } catch {
        // Fallback estimate when Directions API is offline or key restricted
      }

      if (!cancelled) {
        const km = approxRoadKm(riderLat, riderLng, navTarget.lat, navTarget.lng);
        const mins = Math.max(2, Math.round(km * 3.2));
        setRoute({
          coords: [
            { latitude: riderLat, longitude: riderLng },
            { latitude: navTarget.lat, longitude: navTarget.lng },
          ],
          distanceText: `${km.toFixed(1)} km`,
          durationText: `${mins} min`,
          nextInstruction: `Head toward ${navTarget.address}`,
          targetLabel: navTarget.label,
          targetAddress: navTarget.address,
        });
      }
    };

    fetchDirections();
    return () => {
      cancelled = true;
    };
  }, [navTarget?.lat, navTarget?.lng, Math.round(riderLat * 1000), Math.round(riderLng * 1000)]);

  const recenterOnRider = () => {
    mapRef.current?.animateToRegion(
      {
        latitude: riderLat,
        longitude: riderLng,
        latitudeDelta: 0.016,
        longitudeDelta: 0.016,
      },
      400
    );
  };

  const launchExternalGoogleMaps = () => {
    if (!navTarget) return;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${navTarget.lat},${navTarget.lng}&travelmode=driving`;
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={styles.container}>
      {/* Light Google Maps Top Canvas */}
      <View style={styles.mapWrapper}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_GOOGLE}
          userInterfaceStyle="light"
          customMapStyle={LIGHT_GOOGLE_MAP_STYLE}
          showsUserLocation
          showsMyLocationButton={false}
          showsCompass
          initialRegion={{
            latitude: riderLat,
            longitude: riderLng,
            latitudeDelta: 0.025,
            longitudeDelta: 0.025,
          }}
        >
          <Marker
            coordinate={{ latitude: riderLat, longitude: riderLng }}
            title={rider.name}
            description="Your GPS Position"
            pinColor="#0F766E"
          />

          {!activeAssignment &&
            hotspots.map((h) => {
              const c = hotspotColor(h.demandLevel);
              return (
                <React.Fragment key={h.id}>
                  <Circle
                    center={{ latitude: h.lat, longitude: h.lng }}
                    radius={h.radiusMeters || 650}
                    fillColor={c.fill}
                    strokeColor={c.stroke}
                    strokeWidth={2}
                  />
                  <Marker
                    coordinate={{ latitude: h.lat, longitude: h.lng }}
                    title={`${h.zone} (${h.demandLevel})`}
                    description={`${h.orderCount} recent orders`}
                    pinColor={c.stroke}
                  />
                </React.Fragment>
              );
            })}

          {stops.map((st, idx) => (
            <Marker
              key={st.subOrderId || idx}
              coordinate={{ latitude: st.lat, longitude: st.lng }}
              title={`Pickup ${idx + 1}: ${st.shopName}`}
              pinColor="#7C3AED"
            />
          ))}

          {activeAssignment ? (
            <Marker
              coordinate={{
                latitude: activeAssignment.dropoffLat,
                longitude: activeAssignment.dropoffLng,
              }}
              title={`Customer: ${activeAssignment.customerName}`}
              pinColor="#EA580C"
            />
          ) : null}

          {route && route.coords.length >= 2 ? (
            <Polyline coordinates={route.coords} strokeColor="#1A73E8" strokeWidth={5} />
          ) : null}
        </MapView>

        {/* Light Google Maps Top Instruction Card */}
        {route ? (
          <View style={styles.lightTopCard}>
            <View style={styles.topIconBox}>
              <Navigation size={18} color="#1A73E8" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.topTargetTitle} numberOfLines={1}>
                {route.targetLabel}
              </Text>
              <Text style={styles.topDirectionText} numberOfLines={2}>
                {route.nextInstruction}
              </Text>
            </View>
            <View style={styles.etaPill}>
              <Text style={styles.etaTime}>{route.durationText}</Text>
              <Text style={styles.etaDist}>{route.distanceText}</Text>
            </View>
          </View>
        ) : null}

        <TouchableOpacity style={styles.recenterBtn} onPress={recenterOnRider}>
          <Crosshair size={20} color="#0F172A" />
        </TouchableOpacity>
      </View>

      {/* Bottom Clean Light Progressive Action Panel */}
      {activeAssignment ? (
        <View style={styles.deliverySheet}>
          <View style={styles.sheetHeader}>
            {navTarget?.mode === 'dropoff' ? (
              <MapPin size={20} color="#EA580C" />
            ) : (
              <Store size={20} color="#0F766E" />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>{navTarget?.label || `Order #${activeAssignment.orderNumber}`}</Text>
              <Text style={styles.sheetAddr} numberOfLines={1}>
                {navTarget?.address || activeAssignment.customerAddress}
              </Text>
            </View>
            {activeAssignment.parentPickupOtp && navTarget?.mode === 'pickup' ? (
              <View style={styles.miniOtp}>
                <Text style={styles.miniOtpLabel}>OTP</Text>
                <Text style={styles.miniOtpVal}>{activeAssignment.parentPickupOtp}</Text>
              </View>
            ) : null}
            <TouchableOpacity
              style={styles.callMiniBtn}
              onPress={() => {
                const ph = navTarget?.mode === 'dropoff' ? activeAssignment.customerPhone : activePickupStop?.shopPhone;
                if (ph) Linking.openURL(`tel:${ph}`).catch(() => {});
              }}
            >
              <Phone size={15} color="#0F766E" />
            </TouchableOpacity>
          </View>

          {/* Compact Multi-Shop Progress Pills */}
          {activeAssignment.status !== 'PICKED_UP' && stops.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {stops.map((st, idx) => {
                const sub = liveSubOrders.find((s) => s.shopId === st.shopId);
                const done = Boolean(sub?.pickupOtpVerified ?? activeAssignment.pickupOtps?.[st.shopId]?.verified);
                return (
                  <View
                    key={st.subOrderId || idx}
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 99,
                      backgroundColor: done ? '#DCFCE7' : '#FEF3C7',
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: done ? '#166534' : '#92400E' }}>
                      {st.shopName}: {done ? 'Picked up ✓' : 'Waiting'}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          {/* Progressive Next Action */}
          {(activeAssignment.status === 'ASSIGNED' || activeAssignment.status === 'PENDING_ACK') && (
            <TouchableOpacity
              style={styles.orderStepBtn}
              disabled={updating}
              onPress={async () => {
                setUpdating(true);
                try {
                  await transitionAssignmentTx({ assignment: activeAssignment, nextStatus: 'READY', config });
                } catch (e: any) {
                  Alert.alert('Error', e?.message || 'Could not update status.');
                } finally {
                  setUpdating(false);
                }
              }}
            >
              <Text style={styles.orderStepBtnText}>{updating ? 'Starting...' : 'READY — START ROUTE'}</Text>
            </TouchableOpacity>
          )}

          {(activeAssignment.status === 'READY' || activeAssignment.status === 'ARRIVED_AT_SHOP') && (() => {
            const allVerified = stops.length > 0 && nextUnverifiedIdx === -1;
            return allVerified ? (
              <SlideToConfirm
                label="ALL ITEMS PICKED UP → OUT FOR DELIVERY"
                color="#7C3AED"
                loading={updating}
                onConfirm={async () => {
                  setUpdating(true);
                  try {
                    await transitionAssignmentTx({ assignment: activeAssignment, nextStatus: 'PICKED_UP', config });
                  } catch (e: any) {
                    Alert.alert('Error', e?.message || 'Could not start delivery.');
                  } finally {
                    setUpdating(false);
                  }
                }}
              />
            ) : (
              <View style={styles.lockedRow}>
                <Lock size={14} color="#64748B" />
                <Text style={styles.lockedRowText}>
                  Show OTP {activeAssignment.parentPickupOtp || ''} at each shop to unlock delivery
                </Text>
              </View>
            );
          })()}

          {activeAssignment.status === 'PICKED_UP' && (
            <View style={{ gap: 8 }}>
              <TextInput
                style={styles.otpInput}
                placeholder="Customer 4-Digit Delivery OTP *"
                keyboardType="number-pad"
                maxLength={6}
                value={deliveryOtp}
                onChangeText={setDeliveryOtp}
              />
              <SlideToConfirm
                label="SLIDE TO MARK DELIVERED"
                color="#059669"
                loading={updating}
                onConfirm={async () => {
                  setUpdating(true);
                  try {
                    await transitionAssignmentTx({
                      assignment: activeAssignment,
                      nextStatus: 'DELIVERED',
                      config,
                      deliveryOtp: deliveryOtp.trim() || undefined,
                    });
                    setDeliveryOtp('');
                  } catch (e: any) {
                    Alert.alert('OTP / Delivery Error', e?.message || 'Could not mark delivered.');
                  } finally {
                    setUpdating(false);
                  }
                }}
              />
            </View>
          )}

          <View style={styles.sheetBtns}>
            <TouchableOpacity style={styles.gmapsBtn} onPress={launchExternalGoogleMaps}>
              <ExternalLink size={15} color="#FFFFFF" />
              <Text style={styles.gmapsBtnText}>External Maps</Text>
            </TouchableOpacity>
            {onOpenOrders ? (
              <TouchableOpacity style={styles.secondaryBtn} onPress={onOpenOrders}>
                <Text style={styles.secondaryBtnText}>Order Details</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : (
        <ScrollView style={styles.hotspotList} contentContainerStyle={{ padding: 14, gap: 10 }}>
          <View style={styles.hotspotHeader}>
            <Flame size={18} color="#EA580C" />
            <Text style={styles.hotspotTitle}>Live High-Demand Hotspots</Text>
          </View>
          {hotspots.length === 0 ? (
            <Text style={styles.emptyText}>No hotspots available right now.</Text>
          ) : (
            hotspots.map((h) => {
              const c = hotspotColor(h.demandLevel);
              return (
                <TouchableOpacity
                  key={h.id}
                  style={styles.hotspotRow}
                  onPress={() => {
                    setNavTarget({
                      lat: h.lat,
                      lng: h.lng,
                      label: `Hotspot: ${h.zone}`,
                      address: `${h.orderCount} recent orders`,
                      mode: 'hotspot',
                    });
                    mapRef.current?.animateToRegion(
                      {
                        latitude: h.lat,
                        longitude: h.lng,
                        latitudeDelta: 0.02,
                        longitudeDelta: 0.02,
                      },
                      400
                    );
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.hsZone}>{h.zone}</Text>
                    <Text style={styles.hsLabel}>
                      {h.orderCount} recent orders • Tap for route
                    </Text>
                  </View>
                  <View style={[styles.hsBadge, { backgroundColor: c.badge }]}>
                    <Text style={[styles.hsBadgeText, { color: c.text }]}>{h.demandLevel}</Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  mapWrapper: { flex: 1, width: '100%', position: 'relative' },
  map: { flex: 1 },
  lightTopCard: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  topIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  topTargetTitle: { fontSize: 13, fontWeight: '900', color: '#0F172A' },
  topDirectionText: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 1 },
  etaPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
  },
  etaTime: { fontSize: 12, fontWeight: '900', color: '#1A73E8' },
  etaDist: { fontSize: 10, fontWeight: '700', color: '#475569' },
  recenterBtn: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  deliverySheet: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 12,
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetTitle: { fontSize: 15, fontWeight: '900', color: '#0F172A' },
  sheetAddr: { fontSize: 12, color: '#64748B', marginTop: 2 },
  miniOtp: {
    backgroundColor: '#F0FDFA',
    borderColor: '#5EEAD4',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'center',
  },
  miniOtpLabel: { fontSize: 9, fontWeight: '900', color: '#0F766E' },
  miniOtpVal: { fontSize: 15, fontWeight: '900', color: '#0F766E', letterSpacing: 1.5 },
  sheetBtns: { flexDirection: 'row', gap: 10 },
  gmapsBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#1A73E8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  gmapsBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  orderStepBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  orderStepBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  callMiniBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#CCFBF1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lockedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    padding: 10,
    borderRadius: 10,
  },
  lockedRowText: { flex: 1, fontSize: 11, fontWeight: '700', color: '#475569' },
  otpInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#0F172A', fontSize: 13, fontWeight: '800' },
  hotspotList: {
    maxHeight: '36%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  hotspotHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  hotspotTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  emptyText: { fontSize: 13, color: '#64748B' },
  hotspotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  hsZone: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  hsLabel: { fontSize: 11, color: '#64748B', marginTop: 2 },
  hsBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99 },
  hsBadgeText: { fontSize: 10, fontWeight: '900' },
});
