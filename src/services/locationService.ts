import * as Location from 'expo-location';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { Rider } from '../types/rider';

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

let subscription: Location.LocationSubscription | null = null;
let lastSentLat = 0;
let lastSentLng = 0;
let lastSentAt = 0;

export async function startAdaptiveRiderLocationTracking(rider: Rider): Promise<void> {
  stopAdaptiveRiderLocationTracking();

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return;

  subscription = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.Balanced,
      timeInterval: 10000,
      distanceInterval: 15,
    },
    async (loc) => {
      const { latitude, longitude, heading, speed, accuracy } = loc.coords;
      const now = Date.now();
      const movedM = lastSentAt === 0 ? 999 : distanceMeters(lastSentLat, lastSentLng, latitude, longitude);
      const isMoving = (speed ?? 0) > 1.2 || movedM >= 20;
      const minIntervalMs = isMoving ? 15000 : 45000;

      if (now - lastSentAt < minIntervalMs && movedM < 25) {
        return;
      }

      lastSentLat = latitude;
      lastSentLng = longitude;
      lastSentAt = now;
      const nowIso = new Date(now).toISOString();

      try {
        await Promise.all([
          setDoc(
            doc(db, 'riderLocation', rider.id),
            {
              riderId: rider.id,
              riderName: rider.name,
              riderType: rider.riderType || 'PART_TIME',
              zone: rider.zone || 'Hetauda Central',
              status: rider.status,
              lat: latitude,
              lng: longitude,
              heading: heading ?? 0,
              speed: speed ?? 0,
              accuracy: accuracy ?? 0,
              isMoving,
              currentOrderId: rider.currentOrderId || null,
              updatedAt: nowIso,
            },
            { merge: true }
          ),
          updateDoc(doc(db, 'riders', rider.id), {
            lat: latitude,
            lng: longitude,
            lastLocationAt: nowIso,
            updatedAt: nowIso,
          }),
        ]);
      } catch {
        // Silent retry on next interval
      }
    }
  );
}

export function stopAdaptiveRiderLocationTracking(): void {
  if (subscription) {
    subscription.remove();
    subscription = null;
  }
}
