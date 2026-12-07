import React, { useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Crosshair, Flame, Navigation } from 'lucide-react-native';
import { firebaseConfig } from '../config/firebase';
import { Rider, RiderAssignment, RiderHotspot } from '../types/rider';

interface MapScreenProps {
  rider: Rider;
  activeAssignment: RiderAssignment | null;
  hotspots: RiderHotspot[];
}

interface RouteState {
  coords: Array<{ latitude: number; longitude: number }>;
  distanceText: string;
  durationText: string;
  nextInstruction: string;
  targetLabel: string;
}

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
    const dlat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    poly.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return poly;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function hotspotColor(level: RiderHotspot['demandLevel']) {
  switch (level) {
    case 'SURGE':
      return { fill: 'rgba(220, 38, 38, 0.25)', stroke: '#DC2626', badge: '#FEE2E2', text: '#B91C1C' };
    case 'HIGH':
      return { fill: 'rgba(234, 88, 12, 0.22)', stroke: '#EA580C', badge: '#FFEDD5', text: '#C2410C' };
    case 'MEDIUM':
      return { fill: 'rgba(217, 119, 6, 0.18)', stroke: '#D97706', badge: '#FEF3C7', text: '#B45309' };
    default:
      return { fill: 'rgba(15, 118, 110, 0.14)', stroke: '#0F766E', badge: '#CCFBF1', text: '#0F766E' };
  }
}

export const MapScreen: React.FC<MapScreenProps> = ({
  rider,
  activeAssignment,
  hotspots,
}) => {
  const mapRef = useRef<MapView | null>(null);
  const riderLat = rider.lat ?? 27.4287;
  const riderLng = rider.lng ?? 85.0331;
  const firstPickup = activeAssignment?.pickupStops?.[0];

  const [navTarget, setNavTarget] = useState<{
    lat: number;
    lng: number;
    label: string;
    mode: 'pickup' | 'dropoff' | 'hotspot';
  } | null>(null);
  const [route, setRoute] = useState<RouteState | null>(null);

  // Auto-select active delivery target (pickup before PICKED_UP, dropoff after PICKED_UP)
  useEffect(() => {
    if (!activeAssignment) {
      if (navTarget?.mode !== 'hotspot') setNavTarget(null);
      return;
    }
    if (activeAssignment.status === 'PICKED_UP') {
      setNavTarget({
        lat: activeAssignment.dropoffLat,
        lng: activeAssignment.dropoffLng,
        label: `Dropoff: ${activeAssignment.customerName}`,
        mode: 'dropoff',
      });
    } else if (firstPickup) {
      setNavTarget({
        lat: firstPickup.lat,
        lng: firstPickup.lng,
        label: `Pickup: ${firstPickup.shopName}`,
        mode: 'pickup',
      });
    }
  }, [activeAssignment?.id, activeAssignment?.status]);

  // Fetch live in-app driving directions whenever rider moves or target changes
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
            nextInstruction: stripHtml(leg.steps?.[0]?.html_instructions || 'Follow route on map'),
            targetLabel: navTarget.label,
          });
          return;
        }
      } catch {
        // Fallback straight line if Directions API is restricted
      }

      if (!cancelled) {
        setRoute({
          coords: [
            { latitude: riderLat, longitude: riderLng },
            { latitude: navTarget.lat, longitude: navTarget.lng },
          ],
          distanceText: 'Direct Route',
          durationText: 'Live',
          nextInstruction: `Head toward ${navTarget.label}`,
          targetLabel: navTarget.label,
        });
      }
    };

    fetchDirections();
    return () => {
      cancelled = true;
    };
  }, [navTarget?.lat, navTarget?.lng, Math.round(riderLat * 2000), Math.round(riderLng * 2000)]);

  const recenterOnRider = () => {
    mapRef.current?.animateToRegion(
      {
        latitude: riderLat,
        longitude: riderLng,
        latitudeDelta: 0.018,
        longitudeDelta: 0.018,
      },
      450
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.mapWrapper}>
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_GOOGLE}
          showsUserLocation
          showsCompass
          initialRegion={{
            latitude: riderLat,
            longitude: riderLng,
            latitudeDelta: 0.032,
            longitudeDelta: 0.032,
          }}
        >
          {/* Rider Marker */}
          <Marker
            coordinate={{ latitude: riderLat, longitude: riderLng }}
            title={rider.name}
            description="Your Live Position"
            pinColor="#0F766E"
          />

          {/* Hotspot Circles */}
          {hotspots.map((h) => {
            const c = hotspotColor(h.demandLevel);
            return (
              <React.Fragment key={h.id}>
                <Circle
                  center={{ latitude: h.lat, longitude: h.lng }}
                  radius={h.radiusMeters || 700}
                  fillColor={c.fill}
                  strokeColor={c.stroke}
                  strokeWidth={2}
                />
                <Marker
                  coordinate={{ latitude: h.lat, longitude: h.lng }}
                  title={`${h.zone} (${h.demandLevel})`}
                  description={`${h.orderCount} orders`}
                  pinColor={c.stroke}
                />
              </React.Fragment>
            );
          })}

          {/* Active Assignment Markers */}
          {firstPickup ? (
            <Marker
              coordinate={{ latitude: firstPickup.lat, longitude: firstPickup.lng }}
              title={`Pickup: ${firstPickup.shopName}`}
              pinColor="#7C3AED"
            />
          ) : null}

          {activeAssignment ? (
            <Marker
              coordinate={{
                latitude: activeAssignment.dropoffLat,
                longitude: activeAssignment.dropoffLng,
              }}
              title={`Dropoff: ${activeAssignment.customerName}`}
              pinColor="#EA580C"
            />
          ) : null}

          {/* In-App Live Driving Route Polyline */}
          {route && route.coords.length >= 2 ? (
            <Polyline coordinates={route.coords} strokeColor="#0284C7" strokeWidth={5} />
          ) : null}
        </MapView>

        {/* Floating In-App Navigation Banner */}
        {route ? (
          <View style={styles.navBanner}>
            <View style={styles.navTop}>
              <Navigation size={16} color="#FFFFFF" />
              <Text style={styles.navTarget} numberOfLines={1}>
                {route.targetLabel}
              </Text>
              <Text style={styles.navMeta}>
                {route.distanceText} • {route.durationText}
              </Text>
            </View>
            <Text style={styles.navStep} numberOfLines={2}>
              {route.nextInstruction}
            </Text>
            {activeAssignment && firstPickup ? (
              <View style={styles.switchRow}>
                <TouchableOpacity
                  style={[styles.switchBtn, navTarget?.mode === 'pickup' && styles.switchBtnActive]}
                  onPress={() =>
                    setNavTarget({
                      lat: firstPickup.lat,
                      lng: firstPickup.lng,
                      label: `Pickup: ${firstPickup.shopName}`,
                      mode: 'pickup',
                    })
                  }
                >
                  <Text style={styles.switchText}>Route to Shop</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.switchBtn, navTarget?.mode === 'dropoff' && styles.switchBtnActive]}
                  onPress={() =>
                    setNavTarget({
                      lat: activeAssignment.dropoffLat,
                      lng: activeAssignment.dropoffLng,
                      label: `Dropoff: ${activeAssignment.customerName}`,
                      mode: 'dropoff',
                    })
                  }
                >
                  <Text style={styles.switchText}>Route to Customer</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Recenter GPS Button */}
        <TouchableOpacity style={styles.recenterBtn} onPress={recenterOnRider}>
          <Crosshair size={20} color="#0F766E" />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.hotspotList} contentContainerStyle={{ padding: 14, gap: 10 }}>
        <View style={styles.hotspotHeader}>
          <Flame size={18} color="#EA580C" />
          <Text style={styles.hotspotTitle}>Live Demand Hotspots (Tap to Route In-App)</Text>
        </View>
        {hotspots.length === 0 ? (
          <Text style={styles.emptyText}>No live hotspots published yet.</Text>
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
                    mode: 'hotspot',
                  });
                  mapRef.current?.animateToRegion(
                    {
                      latitude: h.lat,
                      longitude: h.lng,
                      latitudeDelta: 0.025,
                      longitudeDelta: 0.025,
                    },
                    400
                  );
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.hsZone}>{h.zone}</Text>
                  <Text style={styles.hsLabel}>
                    {h.orderCount} orders • {h.nearestRiderName ? `Nearest: ${h.nearestRiderName} (${h.nearestRiderDistanceKm} km)` : h.label}
                  </Text>
                </View>
                <View style={[styles.hsBadge, { backgroundColor: c.badge }]}>
                  <Text style={[styles.hsBadgeText, { color: c.text }]}>{h.demandLevel}</Text>
                </View>
                <View style={styles.hsNav}>
                  <Navigation size={15} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  mapWrapper: { height: '58%', width: '100%', position: 'relative' },
  map: { flex: 1 },
  navBanner: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderRadius: 16,
    padding: 12,
    gap: 5,
  },
  navTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navTarget: { flex: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  navMeta: { color: '#5EEAD4', fontSize: 12, fontWeight: '800' },
  navStep: { color: '#E2E8F0', fontSize: 12, fontWeight: '600' },
  switchRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  switchBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
  },
  switchBtnActive: { backgroundColor: '#0F766E' },
  switchText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  recenterBtn: {
    position: 'absolute',
    bottom: 14,
    right: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  hotspotList: { flex: 1, backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22 },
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
  hsNav: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
