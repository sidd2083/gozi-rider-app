import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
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

  // First-login password change state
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
        <View style={styles.card}>
          <View style={styles.logoBadge}>
            <ShieldCheck size={30} color="#FFFFFF" />
          </View>
          <Text style={styles.title}>Set Your New Password</Text>
          <Text style={styles.subtitle}>
            Welcome, {pendingAuth.rider.name}. For your security, please replace your temporary password before starting deliveries.
          </Text>

          {error ? <Text style={styles.errorBox}>{error}</Text> : null}

          <View style={styles.inputRow}>
            <Lock size={18} color="#64748B" />
            <TextInput
              style={styles.input}
              placeholder="New password (min 6 chars)"
              secureTextEntry={!showPass}
              value={newPassword}
              onChangeText={setNewPassword}
            />
          </View>

          <View style={styles.inputRow}>
            <Lock size={18} color="#64748B" />
            <TextInput
              style={styles.input}
              placeholder="Confirm new password"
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
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <View style={styles.card}>
        <View style={styles.logoBadge}>
          <Bike size={32} color="#FFFFFF" />
        </View>
        <Text style={styles.brand}>GOZI RIDER</Text>
        <Text style={styles.title}>Partner Sign In</Text>
        <Text style={styles.subtitle}>
          Hetauda Hyperlocal Delivery Fleet. Sign in with the username & password given by Gozi Admin.
        </Text>

        {error ? <Text style={styles.errorBox}>{error}</Text> : null}

        <View style={styles.inputRow}>
          <User size={18} color="#64748B" />
          <TextInput
            style={styles.input}
            placeholder="Username or Email (e.g. ramesh_01)"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            value={username}
            onChangeText={setUsername}
          />
        </View>

        <View style={styles.inputRow}>
          <Lock size={18} color="#64748B" />
          <TextInput
            style={styles.input}
            placeholder="Password"
            secureTextEntry={!showPass}
            value={password}
            onChangeText={setPassword}
          />
          <TouchableOpacity onPress={() => setShowPass(!showPass)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            {showPass ? <EyeOff size={18} color="#64748B" /> : <Eye size={18} color="#64748B" />}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryBtnText}>Sign In to Gozi Rider</Text>
          )}
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          Forgot password? Ask Gozi Operations Admin to reset your rider account.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 6,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: '#0F766E',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  brand: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0F766E',
    letterSpacing: 1.5,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
  },
  subtitle: {
    fontSize: 13,
    color: '#475569',
    marginTop: 6,
    marginBottom: 18,
    lineHeight: 19,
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
    marginBottom: 14,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 52,
    marginBottom: 12,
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
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  footerNote: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 16,
  },
});
