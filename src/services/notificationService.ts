import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';

export const RIDER_ORDER_CHANNEL_ID = 'gozi_rider_orders_loud';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function setupRiderNotifications(): Promise<string | null> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(RIDER_ORDER_CHANNEL_ID, {
      name: 'New Delivery Assignments',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 500, 250, 500, 250, 500],
      lightColor: '#0F766E',
      sound: 'default',
      bypassDnd: true,
      enableVibrate: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return null;

  try {
    const expoRes = await Notifications.getExpoPushTokenAsync();
    if (expoRes?.data) return expoRes.data;
  } catch {
    // Fallback to device token
  }
  try {
    const tokenRes = await Notifications.getDevicePushTokenAsync();
    return typeof tokenRes.data === 'string' ? tokenRes.data : null;
  } catch {
    return null;
  }
}

export async function triggerLoudAssignmentAlert(orderNumber: string, shopName: string): Promise<void> {
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  } catch {
    // Ignore on unsupported devices
  }

  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `New Delivery: ${orderNumber}`,
        body: `Pickup from ${shopName}. Tap to acknowledge within 2 minutes!`,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.MAX,
        vibrate: [0, 400, 200, 400, 200, 400],
      },
      trigger: null,
    });
  } catch {
    // Ignore in web preview
  }
}
