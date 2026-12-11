import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Banknote, CheckCircle2 } from 'lucide-react-native';
import { declareCashDeposit, formatRs } from '../services/riderService';
import { Rider, RiderCashLedgerEntry } from '../types/rider';

interface EarningsScreenProps {
  rider: Rider;
  cashLedger: RiderCashLedgerEntry[];
}

export const EarningsScreen: React.FC<EarningsScreenProps> = ({
  rider,
  cashLedger,
}) => {
  const [depositModal, setDepositModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState(String(rider.cashToDeposit || ''));
  const [depositMethod, setDepositMethod] = useState<'CASH_HUB' | 'ESEWA' | 'KHALTI' | 'BANK'>('CASH_HUB');
  const [depositRef, setDepositRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const totals = useMemo(() => {
    const collected = cashLedger
      .filter((c) => c.type === 'COD_COLLECTED')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);
    const remitted = cashLedger
      .filter((c) => c.type === 'DEPOSIT_DECLARED' && c.status === 'CONFIRMED')
      .reduce((sum, c) => sum + Number(c.amount || 0), 0);
    return {
      collected,
      remitted,
      outstanding: Math.max(0, Number(rider.cashToDeposit || 0)),
    };
  }, [cashLedger, rider.cashToDeposit]);

  const handleSubmitRemittance = async () => {
    const amt = Number(depositAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid amount handed over in Rs.');
      return;
    }
    if (totals.outstanding > 0 && amt > totals.outstanding) {
      Alert.alert('Exceeds Outstanding', `Your outstanding remittance is ${formatRs(totals.outstanding)}.`);
      return;
    }
    setSubmitting(true);
    try {
      await declareCashDeposit({
        riderId: rider.id,
        riderName: rider.name,
        amount: amt,
        method: depositMethod,
        reference: depositRef.trim(),
      });
      setDepositModal(false);
      setDepositRef('');
      Alert.alert(
        'Remittance Request Sent',
        'Gozi Admin will physically verify the cash and confirm received.'
      );
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to submit remittance request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Outstanding Remittance Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <Banknote size={22} color="#B45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTag}>CUSTOMER MONEY TO REMIT TO GOZI</Text>
            <Text style={styles.heroSub}>
              Cash collected from COD orders only (does not include online payments).
            </Text>
          </View>
        </View>

        <Text style={styles.bigVal}>{formatRs(totals.outstanding)}</Text>
        <Text style={styles.bigSub}>Outstanding Remittance Balance</Text>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Collected Cash</Text>
            <Text style={styles.statNum}>{formatRs(totals.collected)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Remitted</Text>
            <Text style={[styles.statNum, { color: '#059669' }]}>{formatRs(totals.remitted)}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.remitBtn}
          onPress={() => {
            setDepositAmount(String(totals.outstanding || ''));
            setDepositModal(true);
          }}
        >
          <CheckCircle2 size={18} color="#FFFFFF" />
          <Text style={styles.remitBtnText}>REQUEST REMITTANCE CONFIRMATION</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.secTitle}>Remittance & COD Ledger</Text>
      {cashLedger.length === 0 ? (
        <Text style={styles.emptyText}>No customer COD collections or remittances yet.</Text>
      ) : (
        cashLedger.map((c) => (
          <View key={c.id} style={styles.ledgerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.ledgerTitle}>
                {c.type === 'COD_COLLECTED'
                  ? `COD Collected (#${c.orderNumber || 'Order'})`
                  : `Remittance (${c.method || 'CASH_HUB'})`}
              </Text>
              <Text style={styles.ledgerMeta}>
                {c.date} • {c.status.replace(/_/g, ' ')}
                {c.rejectionReason ? ` • ${c.rejectionReason}` : ''}
              </Text>
            </View>
            <Text
              style={[
                styles.ledgerAmt,
                { color: c.type === 'COD_COLLECTED' ? '#B45309' : '#059669' },
              ]}
            >
              {c.type === 'COD_COLLECTED' ? '+' : '-'}
              {formatRs(c.amount)}
            </Text>
          </View>
        ))
      )}

      {/* Remittance Request Modal */}
      <Modal visible={depositModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Submit Cash at Gozi Office</Text>
            <Text style={styles.modalSub}>
              Enter the exact amount you are handing over now. Partial remittance is supported; Admin must click Confirm Received to clear your balance.
            </Text>

            <TextInput
              style={styles.modalInput}
              keyboardType="number-pad"
              placeholder="Amount in Rs."
              value={depositAmount}
              onChangeText={setDepositAmount}
            />

            <View style={styles.methodRow}>
              {(['CASH_HUB', 'ESEWA', 'KHALTI', 'BANK'] as const).map((m) => (
                <TouchableOpacity
                  key={m}
                  style={[styles.methodChip, depositMethod === m && styles.methodChipActive]}
                  onPress={() => setDepositMethod(m)}
                >
                  <Text
                    style={[styles.methodText, depositMethod === m && { color: '#FFFFFF' }]}
                  >
                    {m.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={styles.modalInput}
              placeholder="Office Receipt / Reference (Optional)"
              value={depositRef}
              onChangeText={setDepositRef}
            />

            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setDepositModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirm}
                onPress={handleSubmitRemittance}
                disabled={submitting}
              >
                <Text style={styles.modalConfirmText}>
                  {submitting ? 'Sending...' : 'Send Request'}
                </Text>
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
  heroCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#FDE68A',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  heroTag: { fontSize: 11, fontWeight: '900', color: '#92400E', letterSpacing: 0.6 },
  heroSub: { fontSize: 12, color: '#78350F', marginTop: 2 },
  bigVal: { fontSize: 32, fontWeight: '900', color: '#B45309', marginTop: 14 },
  bigSub: { fontSize: 12, fontWeight: '700', color: '#92400E', marginBottom: 14 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  statBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  statLabel: { fontSize: 11, fontWeight: '700', color: '#64748B' },
  statNum: { fontSize: 16, fontWeight: '900', color: '#0F172A', marginTop: 3 },
  remitBtn: {
    backgroundColor: '#B45309',
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  remitBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  secTitle: { fontSize: 14, fontWeight: '900', color: '#0F172A', marginTop: 6 },
  emptyText: { fontSize: 13, color: '#64748B' },
  ledgerRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ledgerTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  ledgerMeta: { fontSize: 11, color: '#64748B', marginTop: 2 },
  ledgerAmt: { fontSize: 15, fontWeight: '900' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
  modalSub: { fontSize: 13, color: '#475569', lineHeight: 19 },
  modalInput: {
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 48,
    fontSize: 15,
    fontWeight: '700',
  },
  methodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  methodChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  methodChipActive: { backgroundColor: '#0F766E' },
  methodText: { fontSize: 11, fontWeight: '800', color: '#334155' },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  modalCancel: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCancelText: { fontWeight: '800', color: '#475569' },
  modalConfirm: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#B45309',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalConfirmText: { fontWeight: '800', color: '#FFFFFF' },
});
