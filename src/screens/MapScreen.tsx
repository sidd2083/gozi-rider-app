import React from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { Flame, Navigation } from 'lucide-react-native';
import { Rider, RiderAssignment, RiderHotspot } from '../types/rider';

interface MapScreenProps {
  rider: Rider;
  activeAssignment: RiderAssignment | null;
  hotspots: RiderHotspot[];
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
  const riderLat = rider.lat ?? 27.4287;
  const riderLng = rider.lng ?? 85.0331;
  const firstPickup = activeAssignment?.pickupStops?.[0];

  const openMaps = (lat: number, lng: number) => {
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`).catch(
      () => {}
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.mapWrapper}>
        <MapView
          style={styles.map}
          provider={PROVIDER_GOOGLE}
          initialRegion={{
            latitude: riderLat,
            longitude: riderLng,
            latitudeDelta: 0.045,
            longitudeDelta: 0.045,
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

          {/* Active Assignment Pickup & Dropoff */}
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

          {activeAssignment && firstPickup ? (
            <Polyline
              coordinates={[
                { latitude: riderLat, longitude: riderLng },
                { latitude: firstPickup.lat, longitude: firstPickup.lng },
                {
                  latitude: activeAssignment.dropoffLat,
                  longitude: activeAssignment.dropoffLng,
                },
              ]}
              strokeColor="#0F766E"
              strokeWidth={3}
            />
          ) : null}
        </MapView>
      </View>

      <ScrollView style={styles.hotspotList} contentContainerStyle={{ padding: 14, gap: 10 }}>
        <View style={styles.hotspotHeader}>
          <Flame size={18} color="#EA580C" />
          <Text style={styles.hotspotTitle}>Hetauda Demand Hotspots</Text>
        </View>
        {hotspots.length === 0 ? (
          <Text style={styles.emptyText}>No hotspot data synced yet. Check back shortly.</Text>
        ) : (
          hotspots.map((h) => {
            const c = hotspotColor(h.demandLevel);
            return (
              <View key={h.id} style={styles.hotspotRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.hsZone}>{h.zone}</Text>
                  <Text style={styles.hsLabel}>
                    {h.label} • {h.orderCount} recent orders
                  </Text>
                </View>
                <View style={[styles.hsBadge, { backgroundColor: c.badge }]}>
                  <Text style={[styles.hsBadgeText, { color: c.text }]}>{h.demandLevel}</Text>
                </View>
                <TouchableOpacity style={styles.hsNav} onPress={() => openMaps(h.lat, h.lng)}>
                  <Navigation size={15} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  mapWrapper: { height: '56%', width: '100%' },
  map: { flex: 1 },
  hotspotList: { flex: 1, backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  hotspotHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  hotspotTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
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
  hsLabel: { fontSize: 12, color: '#64748B', marginTop: 1 },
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
