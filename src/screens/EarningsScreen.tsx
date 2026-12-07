import React, { useState } from 'react';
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
import {
  AlertCircle,
  Banknote,
  ShieldAlert,
  Wallet,
} from 'lucide-react-native';
import {
  declareCashDeposit,
  disputePenalty,
  formatRs,
} from '../services/riderService';
import {
  Rider,
  RiderCashLedgerEntry,
  RiderFinancialLedgerEntry,
  RiderOpsConfig,
  RiderPenalty,
} from '../types/rider';

interface EarningsScreenProps {
  rider: Rider;
  config: RiderOpsConfig;
  financialLedger: RiderFinancialLedgerEntry[];
  cashLedger: RiderCashLedgerEntry[];
  penalties: RiderPenalty[];
}

export const EarningsScreen: React.FC<EarningsScreenProps> = ({
  rider,
  config,
  financialLedger,
  cashLedger,
  penalties,
}) => {
  const isFullTime = (rider.riderType || 'PART_TIME') === 'FULL_TIME';

  // Deposit modal
  const [depositModal, setDepositModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState(String(rider.cashToDeposit || ''));
  const [depositMethod, setDepositMethod] = useState<'CASH_HUB' | 'ESEWA' | 'KHALTI' | 'BANK'>('CASH_HUB');
  const [depositRef, setDepositRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Dispute modal
  const [disputeTarget, setDisputeTarget] = useState<RiderPenalty | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  const handleSubmitDeposit = async () => {
    const amt = Number(depositAmount);
    if (!amt || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid deposit amount in Rs.');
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
      Alert.alert('Deposit Submitted', 'Gozi Admin will verify and clear your cash balance shortly.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to submit deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDispute = async () => {
    if (!disputeTarget) return;
    setSubmitting(true);
    try {
      await disputePenalty(disputeTarget.id, disputeReason);
      setDisputeTarget(null);
      setDisputeReason('');
      Alert.alert('Dispute Sent', 'Admin will review your dispute.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not submit dispute.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Earnings Summary */}
      <View style={styles.summaryCard}>
        <View style={styles.rowHeader}>
          <Wallet size={20} color="#FFFFFF" />
          <Text style={styles.summaryTag}>
            {isFullTime ? 'FULL-TIME SALARY & OVERTIME' : 'PART-TIME DELIVERY EARNINGS'}
          </Text>
        </View>
        {isFullTime ? (
          <>
            <Text style={styles.bigVal}>
              {formatRs(rider.monthlySalary ?? config.defaultFullTimeSalary)}
              <Text style={styles.perMonth}> / month</Text>
            </Text>
            <View style={styles.splitRow}>
              <Text style={styles.splitText}>
                Normal: Rs. {config.payoutFullTimeMinRs ?? 20}–{config.payoutFullTimeMaxRs ?? 35}/order
              </Text>
              <Text style={styles.splitText}>
                Pending Pay: {formatRs(rider.unpaidBalance || 0)}
              </Text>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.bigVal}>{formatRs(rider.unpaidBalance || 0)}</Text>
            <Text style={styles.subCaption}>Pending Payout Balance</Text>
            <View style={styles.splitRow}>
              <Text style={styles.splitText}>
                Per Order: Rs. {config.payoutPartTimeMinRs ?? 20}–{config.payoutPartTimeMaxRs ?? 50}
              </Text>
              <Text style={styles.splitText}>
                Lifetime Earned: {formatRs(rider.totalEarnings || 0)}
              </Text>
            </View>
          </>
        )}
      </View>

      {/* Separate CASH TO DEPOSIT TO GOZI */}
      <View style={styles.cashBox}>
        <View style={styles.cashHeader}>
          <Banknote size={22} color="#B45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.cashLabel}>CASH TO DEPOSIT TO GOZI</Text>
            <Text style={styles.cashSub}>Separate from your earnings • COD collected</Text>
          </View>
          <Text style={styles.cashAmount}>{formatRs(rider.cashToDeposit || 0)}</Text>
        </View>

        <TouchableOpacity
          style={styles.depositBtn}
          onPress={() => {
            setDepositAmount(String(rider.cashToDeposit || ''));
            setDepositModal(true);
          }}
        >
          <Text style={styles.depositBtnText}>Declare Cash Deposit</Text>
        </TouchableOpacity>
      </View>

      {/* Cash Deposit & COD History */}
      <Text style={styles.secTitle}>Cash Reconciliation Ledger</Text>
      {cashLedger.length === 0 ? (
        <Text style={styles.emptyText}>No COD collections or deposits yet.</Text>
      ) : (
        cashLedger.slice(0, 8).map((c) => (
          <View key={c.id} style={styles.ledgerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.ledgerTitle}>
                {c.type === 'COD_COLLECTED'
                  ? `COD Collected (${c.orderNumber || 'Order'})`
                  : `Deposit (${c.method || 'CASH_HUB'})`}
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

      {/* Earnings Financial Ledger */}
      <Text style={styles.secTitle}>Delivery Earnings Ledger</Text>
      {financialLedger.length === 0 ? (
        <Text style={styles.emptyText}>
          {isFullTime
            ? 'Normal shift deliveries are covered by your monthly salary. Approved overtime deliveries appear here.'
            : 'Completed delivery shares will appear here.'}
        </Text>
      ) : (
        financialLedger.slice(0, 10).map((f) => (
          <View key={f.id} style={styles.ledgerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.ledgerTitle}>
                {f.orderNumber || f.entryType.replace(/_/g, ' ')}
              </Text>
              <Text style={styles.ledgerMeta}>
                {f.date} • {f.note || 'Completed Order Payout'}
              </Text>
            </View>
            <Text style={[styles.ledgerAmt, { color: '#0F766E' }]}>
              +{formatRs(f.riderAmount)}
            </Text>
          </View>
        ))
      )}

      {/* Penalties & Disputes */}
      <View style={styles.penHeader}>
        <ShieldAlert size={18} color="#DC2626" />
        <Text style={[styles.secTitle, { marginTop: 0 }]}>Missed Assignments & Penalties</Text>
      </View>
      {penalties.length === 0 ? (
        <Text style={styles.emptyText}>Zero penalties. Great work!</Text>
      ) : (
        penalties.map((p) => (
          <View key={p.id} style={styles.penaltyRow}>
            <AlertCircle size={18} color="#DC2626" />
            <View style={{ flex: 1 }}>
              <Text style={styles.ledgerTitle}>
                {p.orderNumber ? `Order ${p.orderNumber}` : p.reason} • {formatRs(p.amount)}
              </Text>
              <Text style={styles.ledgerMeta}>{p.description}</Text>
              <Text style={styles.penStatus}>Status: {p.status}</Text>
            </View>
            {p.status === 'ACTIVE' ? (
              <TouchableOpacity
                style={styles.disputeBtn}
                onPress={() => setDisputeTarget(p)}
              >
                <Text style={styles.disputeBtnText}>Dispute</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ))
      )}

      {/* Deposit Modal */}
      <Modal visible={depositModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Declare Cash Deposit</Text>
            <TextInput
              style={styles.input}
              placeholder="Amount in Rs."
              keyboardType="numeric"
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
                    style={[
                      styles.methodText,
                      depositMethod === m && styles.methodTextActive,
                    ]}
                  >
                    {m.replace('_', ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Transaction / Receipt Reference (optional)"
              value={depositRef}
              onChangeText={setDisputeRefSafe(setDepositRef)}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setDepositModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmBtn}
                onPress={handleSubmitDeposit}
                disabled={submitting}
              >
                <Text style={styles.confirmBtnText}>Submit</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Dispute Modal */}
      <Modal visible={Boolean(disputeTarget)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Dispute Penalty</Text>
            <TextInput
              style={[styles.input, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
              placeholder="Explain why you missed or shouldn't be penalized..."
              multiline
              value={disputeReason}
              onChangeText={setDisputeReason}
            />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setDisputeTarget(null)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmBtn}
                onPress={handleSubmitDispute}
                disabled={submitting}
              >
                <Text style={styles.confirmBtnText}>Send Dispute</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

function setDisputeRefSafe(setter: (v: string) => void) {
  return (text: string) => setter(text);
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  summaryCard: { backgroundColor: '#0F766E', borderRadius: 20, padding: 18 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryTag: { color: '#CCFBF1', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  bigVal: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', marginTop: 10 },
  perMonth: { fontSize: 14, fontWeight: '600', color: '#CCFBF1' },
  subCaption: { color: '#CCFBF1', fontSize: 12, fontWeight: '600' },
  splitRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  splitText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  cashBox: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  cashHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cashLabel: { fontSize: 12, fontWeight: '900', color: '#92400E' },
  cashSub: { fontSize: 11, color: '#B45309' },
  cashAmount: { fontSize: 20, fontWeight: '900', color: '#B45309' },
  depositBtn: {
    backgroundColor: '#D97706',
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  depositBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  secTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 6 },
  emptyText: { fontSize: 13, color: '#64748B' },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ledgerTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A' },
  ledgerMeta: { fontSize: 11, color: '#64748B', marginTop: 2 },
  ledgerAmt: { fontSize: 14, fontWeight: '900' },
  penHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  penaltyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  penStatus: { fontSize: 11, fontWeight: '800', color: '#B91C1C', marginTop: 2 },
  disputeBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  disputeBtnText: { fontSize: 12, fontWeight: '800', color: '#B91C1C' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    fontSize: 14,
  },
  methodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  methodChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  methodChipActive: { backgroundColor: '#0F766E' },
  methodText: { fontSize: 11, fontWeight: '800', color: '#475569' },
  methodTextActive: { color: '#FFFFFF' },
  modalBtns: { flexDirection: 'row', gap: 10 },
  cancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: { fontWeight: '800', color: '#475569' },
  confirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnText: { fontWeight: '800', color: '#FFFFFF' },
});
