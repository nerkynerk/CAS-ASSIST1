import { StyleSheet, Text } from 'react-native';

import { ActionButton, StatusBadge, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';

import { AuthFrame } from './auth-frame';

export default function VerificationPendingScreen() {
  const { profile, refreshProfile, signOut } = useAuth();
  const colors = useTheme();
  const rejected = profile?.verification_status === 'rejected';
  const pending = profile?.verification_status === 'pending';
  // Decline reasons are written for the applicant; reasons for revoking access are internal.
  const declineReason = rejected && profile?.state === 'active' ? profile.rejection_reason?.trim() : null;
  const title = pending ? 'CAS verification pending' : rejected ? 'CAS verification needs review' : 'CAS access requires verification';
  const message = profile?.accessError ?? (pending
    ? 'Your institutional account is signed in and awaiting CAS verification. Protected services will be available after an authorized CAS administrator verifies your account and affiliation.'
    : rejected
      ? `Your registration was not approved for CAS access${declineReason ? `: ${declineReason.replace(/\.?$/, '.')}` : '.'} Contact the CAS office if you believe this is a mistake.`
      : 'Your account does not currently have verified active CAS access. Please contact the CAS office to confirm your account and affiliation.');

  return (
    <AuthFrame step="verification" maxWidth={500}>
      <SurfaceCard style={styles.card}>
        <StatusBadge label={pending ? 'Pending verification' : rejected ? 'Review required' : 'Access restricted'} tone="warning" />
        <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>{title}</Text>
        <Text style={[styles.message, { color: colors.textSecondary }]}>{message}</Text>
        <Text selectable style={[styles.email, { color: colors.text }]}>Signed in as {profile?.email}</Text>
        <ActionButton label="Refresh verification status" onPress={() => void refreshProfile()} />
        <ActionButton label="Sign out" variant="secondary" onPress={() => void signOut()} />
      </SurfaceCard>
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.four, gap: Spacing.three },
  title: { fontFamily: Fonts.display, fontSize: TypeScale.title, lineHeight: 32, fontWeight: '600', letterSpacing: -0.6 },
  message: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23 },
  email: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
});
