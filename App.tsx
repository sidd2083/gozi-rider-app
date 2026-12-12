import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import * as Notifications from 'expo-notifications';
import { Home, Map, Package, User, Wallet } from 'lucide-react-native';
import { auth, db } from './src/config/firebase';
import { AccountScreen } from './src/screens/AccountScreen';
import { EarningsScreen } from './src/screens/EarningsScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MapScreen } from './src/screens/MapScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import {
  startAdaptiveRiderLocationTracking,
  stopAdaptiveRiderLocationTracking,
} from './src/services/locationService';
import {
  setupRiderNotifications,
  triggerLoudAssignmentAlert,
} from './src/services/notificationService';
import { DEFAULT_CONFIG, todayDateString } from './src/services/riderService';
import {
  Rider,
  RiderAccountMapping,
  RiderAssignment,
  RiderCashLedgerEntry,
  RiderFinancialLedgerEntry,
  RiderHotspot,
  RiderOpsConfig,
  RiderOvertimeRequest,
  RiderPenalty,
  RiderSlot,
  RiderSlotBooking,
} from './src/types/rider';

type TabKey = 'home' | 'orders' | 'map' | 'earnings' | 'account';

class RiderErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected app error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#FFFFFF' }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: '#0F172A', marginBottom: 8 }}>
            Gozi Rider Error
          </Text>
          <Text style={{ fontSize: 13, color: '#475569', textAlign: 'center', marginBottom: 16 }}>
            {this.state.message}
          </Text>
          <TouchableOpacity
            onPress={() => this.setState({ hasError: false, message: '' })}
            style={{ backgroundColor: '#0F766E', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Reload App</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

function RiderMainApp() {
  const [booting, setBooting] = useState(true);
  const [account, setAccount] = useState<RiderAccountMapping | null>(null);
  const [rider, setRider] = useState<Rider | null>(null);
  const [config, setConfig] = useState<RiderOpsConfig>(DEFAULT_CONFIG);
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [tabHistory, setTabHistory] = useState<TabKey[]>([]);

  const navigateTab = (next: TabKey) => {
    setActiveTab((cur) => {
      if (cur !== next) {
        setTabHistory((h) => [...h, cur]);
      }
      return next;
    });
  };

  const handleBackRef = useRef<() => boolean>(() => false);
  handleBackRef.current = () => {
    if (!account || !rider) return false;
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((h) => h.slice(0, -1));
      setActiveTab(prev);
      return true;
    }
    if (activeTab !== 'home') {
      setActiveTab('home');
      return true;
    }
    Alert.alert(
      'Exit Gozi Rider',
      'Are you sure you want to close Gozi Rider?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Exit', style: 'destructive', onPress: () => BackHandler.exitApp() },
      ],
      { cancelable: true }
    );
    return true;
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () =>
      handleBackRef.current()
    );
    return () => sub.remove();
  }, []);

  const [assignments, setAssignments] = useState<RiderAssignment[]>([]);
  const [slots, setSlots] = useState<RiderSlot[]>([]);
  const [bookings, setBookings] = useState<RiderSlotBooking[]>([]);
  const [overtimeRequests, setOvertimeRequests] = useState<RiderOvertimeRequest[]>([]);
  const [financialLedger, setFinancialLedger] = useState<RiderFinancialLedgerEntry[]>([]);
  const [cashLedger, setCashLedger] = useState<RiderCashLedgerEntry[]>([]);
  const [penalties, setPenalties] = useState<RiderPenalty[]>([]);
  const [hotspots, setHotspots] = useState<RiderHotspot[]>([]);
  const [liveParentOrderStatus, setLiveParentOrderStatus] = useState<string | null>(null);

  const alertedAssignmentIdRef = useRef<string | null>(null);

  useEffect(() => {
    let unsubAcc: (() => void) | undefined;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setAccount(null);
        setRider(null);
        setBooting(false);
        stopAdaptiveRiderLocationTracking();
        return;
      }
      unsubAcc = onSnapshot(doc(db, 'riderAccounts', user.uid), (snap) => {
        if (!snap.exists()) {
          setAccount(null);
          setRider(null);
          setBooting(false);
          return;
        }
        const acc = snap.data() as RiderAccountMapping;
        if (!acc.isActive || acc.mustChangePassword) {
          setAccount(null);
          setBooting(false);
          return;
        }
        setAccount(acc);
        setBooting(false);
      });
    });

    return () => {
      unsubAuth();
      unsubAcc?.();
    };
  }, []);

  // Subscribe to rider profile, config, assignments, slots, ledgers, hotspots
  useEffect(() => {
    if (!account?.riderId) return;
    const riderId = account.riderId;
    const today = todayDateString();

    setupRiderNotifications()
      .then((token) => {
        if (token) {
          updateDoc(doc(db, 'riders', riderId), { fcmToken: token, expoPushToken: token }).catch(() => {});
        }
      })
      .catch(() => {});

    const notifRecvSub = Notifications.addNotificationReceivedListener(() => {
      navigateTab('home');
    });
    const notifTapSub = Notifications.addNotificationResponseReceivedListener(() => {
      navigateTab('home');
    });

    const unsubs = [
      onSnapshot(doc(db, 'riders', riderId), (snap) => {
        if (snap.exists()) {
          const r = { id: snap.id, ...(snap.data() as Omit<Rider, 'id'>) };
          setRider(r);
          if (r.status === 'online' || r.status === 'busy') {
            startAdaptiveRiderLocationTracking(r);
          } else {
            stopAdaptiveRiderLocationTracking();
          }
        }
      }),
      onSnapshot(doc(db, 'settings', 'riderConfig'), (snap) => {
        if (snap.exists()) {
          setConfig({ ...DEFAULT_CONFIG, ...(snap.data() as Partial<RiderOpsConfig>) });
        }
      }),
      onSnapshot(
        query(collection(db, 'riderAssignments'), where('riderId', '==', riderId)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderAssignment, 'id'>) }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            .slice(0, 25);
          setAssignments(list);

          const incoming = list.find((a) => a.status === 'ASSIGNED' || a.status === 'PENDING_ACK');
          if (incoming && alertedAssignmentIdRef.current !== incoming.id) {
            alertedAssignmentIdRef.current = incoming.id;
            triggerLoudAssignmentAlert(incoming.orderNumber, incoming.shopNames[0] || 'Gozi Shop');
            navigateTab('home');
          }
        },
        (err) => console.warn('riderAssignments listener error:', err)
      ),
      onSnapshot(
        query(collection(db, 'riderSlots'), where('date', '>=', today)),
        (snap) =>
          setSlots(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderSlot, 'id'>) }))
              .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
              .slice(0, 25)
          ),
        (err) => console.warn('riderSlots listener error:', err)
      ),
      onSnapshot(
        query(collection(db, 'riderSlotBookings'), where('riderId', '==', riderId)),
        (snap) =>
          setBookings(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderSlotBooking, 'id'>) }))
              .filter((b) => (b.date || '') >= today)
          ),
        (err) => console.warn('riderSlotBookings listener error:', err)
      ),
      onSnapshot(
        query(collection(db, 'riderOvertimeRequests'), where('riderId', '==', riderId)),
        (snap) =>
          setOvertimeRequests(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderOvertimeRequest, 'id'>) }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
              .slice(0, 10)
          ),
        (err) => console.warn('riderOvertimeRequests listener error:', err)
      ),
      onSnapshot(
        query(collection(db, 'riderFinancialLedger'), where('riderId', '==', riderId)),
        (snap) =>
          setFinancialLedger(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderFinancialLedgerEntry, 'id'>) }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
              .slice(0, 20)
          ),
        (err) => console.warn('riderFinancialLedger listener error:', err)
      ),
      onSnapshot(
        query(collection(db, 'riderCashLedger'), where('riderId', '==', riderId)),
        (snap) =>
          setCashLedger(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderCashLedgerEntry, 'id'>) }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
              .slice(0, 20)
          ),
        (err) => console.warn('riderCashLedger listener error:', err)
      ),
      onSnapshot(
        query(collection(db, 'riderPenalties'), where('riderId', '==', riderId)),
        (snap) =>
          setPenalties(
            snap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<RiderPenalty, 'id'>) }))
              .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
              .slice(0, 15)
          ),
        (err) => console.warn('riderPenalties listener error:', err)
      ),
      onSnapshot(collection(db, 'riderHotspots'), (snap) => {
        setHotspots(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RiderHotspot, 'id'>) })));
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
      notifRecvSub.remove();
      notifTapSub.remove();
      stopAdaptiveRiderLocationTracking();
    };
  }, [account?.riderId]);

  if (booting) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator size="large" color="#0F766E" />
      </View>
    );
  }

  if (!account || !rider) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <LoginScreen
          onAuthenticated={(r, acc) => {
            setRider(r);
            setAccount(acc);
          }}
        />
      </SafeAreaProvider>
    );
  }

  const candidateActive =
    assignments.find((a) =>
      ['ASSIGNED', 'PENDING_ACK', 'READY', 'ARRIVED_AT_SHOP', 'PICKED_UP'].includes(a.status)
    ) || null;

  // Authoritative Parent Order status sync: if Admin marks parent delivered/cancelled/failed,
  // clear active task immediately even if an assignment doc was slightly behind.
  useEffect(() => {
    if (!candidateActive?.orderId) {
      setLiveParentOrderStatus(null);
      return;
    }
    return onSnapshot(
      doc(db, 'orders', candidateActive.orderId),
      (snap) => {
        if (snap.exists()) {
          setLiveParentOrderStatus(String((snap.data() as any).status || '').toLowerCase());
        } else {
          setLiveParentOrderStatus(null);
        }
      },
      () => {}
    );
  }, [candidateActive?.orderId]);

  const isParentTerminal =
    liveParentOrderStatus !== null &&
    ['delivered', 'cancelled', 'failed', 'rejected'].includes(liveParentOrderStatus);
  const activeAssignment = isParentTerminal ? null : candidateActive;
  const recentAssignments = assignments.filter((a) => a.id !== activeAssignment?.id);
  const today = todayDateString();
  const todayBookings = bookings.filter((b) => b.date === today);
  const todayOvertime = overtimeRequests.filter((o) => o.date === today);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="dark" />

        {/* Screen Content */}
        <View style={{ flex: 1 }}>
          {activeTab === 'home' && (
            <HomeScreen
              rider={rider}
              config={config}
              activeAssignment={activeAssignment}
              todayBookings={todayBookings}
              todayOvertime={todayOvertime}
              onOpenOrders={() => navigateTab('orders')}
              onOpenMap={() => navigateTab('map')}
              onOpenRemittance={() => navigateTab('earnings')}
              onOpenAccount={() => navigateTab('account')}
            />
          )}
          {activeTab === 'orders' && (
            <OrdersScreen
              activeAssignment={activeAssignment}
              recentAssignments={recentAssignments}
              config={config}
              onOpenMap={() => navigateTab('map')}
            />
          )}
          {activeTab === 'map' && (
            <MapScreen
              rider={rider}
              activeAssignment={activeAssignment}
              config={config}
              hotspots={hotspots}
              onOpenOrders={() => navigateTab('orders')}
            />
          )}
          {activeTab === 'earnings' && (
            <EarningsScreen rider={rider} cashLedger={cashLedger} />
          )}
          {activeTab === 'account' && (
            <AccountScreen
              rider={rider}
              config={config}
              slots={slots}
              bookings={bookings}
            />
          )}
        </View>

        {/* Bottom 5-Tab Bar */}
        <View style={styles.tabBar}>
          {(
            [
              { key: 'home', label: 'Home', Icon: Home },
              { key: 'orders', label: 'Delivery', Icon: Package, badge: activeAssignment ? 1 : 0 },
              { key: 'map', label: 'Map', Icon: Map },
              { key: 'earnings', label: 'Remit', Icon: Wallet },
              { key: 'account', label: 'Profile', Icon: User },
            ] as const
          ).map(({ key, label, Icon, ...rest }) => {
            const active = activeTab === key;
            const badge = 'badge' in rest ? rest.badge : 0;
            return (
              <TouchableOpacity
                key={key}
                style={styles.tabBtn}
                onPress={() => navigateTab(key)}
              >
                <View style={{ position: 'relative' }}>
                  <Icon size={22} color={active ? '#0F766E' : '#64748B'} strokeWidth={active ? 2.4 : 2} />
                  {badge ? <View style={styles.tabDot} /> : null}
                </View>
                <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default function App() {
  return (
    <RiderErrorBoundary>
      <RiderMainApp />
    </RiderErrorBoundary>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFC' },
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingVertical: 8,
  },
  tabBtn: { flex: 1, alignItems: 'center', gap: 3 },
  tabLabel: { fontSize: 11, fontWeight: '700', color: '#64748B' },
  tabLabelActive: { color: '#0F766E', fontWeight: '900' },
  tabDot: {
    position: 'absolute',
    top: -2,
    right: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EA580C',
  },
});
