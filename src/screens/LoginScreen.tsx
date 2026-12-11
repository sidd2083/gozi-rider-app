import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Bike, Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react-native';
import { completeFirstLoginPasswordChange, signInRiderWithUsername } from '../services/riderService';
import { Rider, RiderAccountMapping } from '../types/rider';

interface LoginScreenProps {
  onAuthenticated: (rider: Rider, account: RiderAccountMapping) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [pendingAuth, setPendingAuth] = useState<{ rider: Rider; account: RiderAccountMapping } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const handleLogin = async () => {
    if (!username.trim() || !password) {
      setError('Enter your rider username and password.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await signInRiderWithUsername(username.trim(), password);
      if (res.account.mustChangePassword || res.rider.mustChangePassword) {
        setPendingAuth(res);
      } else {
        onAuthenticated(res.rider, res.account);
      }
    } catch (err: any) {
      const msg = err?.message || 'Login failed. Check your username and password.';
      setError(msg.replace('Firebase: ', ''));
    } finally {
      setLoading(false);
    }
  };

  const handleChangeFirstPassword = async () => {
    if (!pendingAuth) return;
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await completeFirstLoginPasswordChange({
        newPassword,
        riderId: pendingAuth.rider.id,
        uid: pendingAuth.account.uid,
      });
      onAuthenticated(
        { ...pendingAuth.rider, mustChangePassword: false },
        { ...pendingAuth.account, mustChangePassword: false }
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  };

  if (pendingAuth) {
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView contentContainerStyle={styles.scrollCenter} keyboardShouldPersistTaps="handled">
          <View style={styles.headerBlock}>
            <View style={styles.logoMark}>
              <ShieldCheck size={28} color="#FFFFFF" />
            </View>
            <Text style={styles.title}>Update Password</Text>
            <Text style={styles.subtitle}>
              Hi {pendingAuth.rider.name}, set a personal password before starting deliveries.
            </Text>
          </View>

          <View style={styles.formBlock}>
            {error ? <Text style={styles.errorBox}>{error}</Text> : null}

            <Text style={styles.fieldLabel}>New Password</Text>
            <View style={styles.inputRow}>
              <Lock size={18} color="#64748B" />
              <TextInput
                style={styles.input}
                placeholder="Minimum 6 characters"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPass}
                value={newPassword}
                onChangeText={setNewPassword}
              />
            </View>

            <Text style={styles.fieldLabel}>Confirm Password</Text>
            <View style={styles.inputRow}>
              <Lock size={18} color="#64748B" />
              <TextInput
                style={styles.input}
                placeholder="Re-enter new password"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPass}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
              />
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleChangeFirstPassword} disabled={loading}>
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Save Password & Continue</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scrollCenter} keyboardShouldPersistTaps="handled">
        <View style={styles.headerBlock}>
          <View style={styles.logoMark}>
            <Bike size={28} color="#FFFFFF" />
          </View>
          <Text style={styles.brandTag}>GOZI HETAUDA</Text>
          <Text style={styles.title}>Rider Sign In</Text>
          <Text style={styles.subtitle}>
            Enter your Gozi Rider username and password to start your shift.
          </Text>
        </View>

        <View style={styles.formBlock}>
          {error ? <Text style={styles.errorBox}>{error}</Text> : null}

          <Text style={styles.fieldLabel}>Username</Text>
          <View style={styles.inputRow}>
            <User size={18} color="#64748B" />
            <TextInput
              style={styles.input}
              placeholder="e.g. ramesh_01"
              placeholderTextColor="#94A3B8"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              value={username}
              onChangeText={setUsername}
            />
          </View>

          <Text style={styles.fieldLabel}>Password</Text>
          <View style={styles.inputRow}>
            <Lock size={18} color="#64748B" />
            <TextInput
              style={styles.input}
              placeholder="Enter password"
              placeholderTextColor="#94A3B8"
              secureTextEntry={!showPass}
              value={password}
              onChangeText={setPassword}
            />
            <TouchableOpacity
              onPress={() => setShowPass(!showPass)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              {showPass ? <EyeOff size={18} color="#64748B" /> : <Eye size={18} color="#64748B" />}
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Sign In</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.footerNote}>
          Need help signing in? Contact Gozi Dispatch Support.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  headerBlock: {
    marginBottom: 28,
  },
  logoMark: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  brandTag: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F766E',
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 15,
    color: '#64748B',
    marginTop: 6,
    lineHeight: 22,
  },
  formBlock: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginTop: 8,
    marginBottom: 4,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    color: '#B91C1C',
    padding: 12,
    borderRadius: 12,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 54,
    gap: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '600',
  },
  primaryBtn: {
    backgroundColor: '#0F766E',
    height: 54,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  footerNote: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 28,
  },
});
