import { DarkTheme, DefaultTheme, ThemeProvider, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Fonts, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import ActivationScreen from '@/components/auth/activation-screen';
import { AuthFrame } from '@/components/auth/auth-frame';
import AuthenticatedErrorBoundary from '@/components/authenticated-error-boundary';
import AuthLandingScreen from '@/components/auth/auth-landing-screen';
import LoginScreen from '@/components/auth/login-screen';
import ResetPasswordScreen from '@/components/auth/reset-password-screen';
import VerificationPendingScreen from '@/components/auth/verification-pending-screen';
import { ActionButton, SealMark, heading } from '@/components/ui/academic-ui';
import { KeyboardRoot } from '@/components/ui/keyboard';
import { ToastRoot } from '@/components/ui/toaster';
import { AuthProvider, useAuth, type LoginCategory } from '@/context/auth';
import { NotificationsProvider } from '@/context/notifications';
import { AppThemeProvider, useAppTheme } from '@/context/theme';
import { CampusBackdrop } from '@/components/campus-backdrop';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { takeActivationLink } from '@/lib/activation';
import { publicConfigError } from '@/lib/config';

type AuthView = 'landing' | 'login';

/** Width of the page beside the brand panel for each signed-out step. */
const AUTH_WIDTH: Record<AuthView, number> = { landing: 760, login: 460 };

const styles = StyleSheet.create({
  // Must be above AnimatedSplashOverlay (zIndex 1000) on native,
  // and above everything on web.
  loading: {
    ...StyleSheet.absoluteFill,
    zIndex: 1001,
    elevation: 1001,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.four,
    padding: Spacing.four,
  },
  configTitle: { fontFamily: Fonts.display, fontSize: TypeScale.title, lineHeight: 32, fontWeight: '600', textAlign: 'center' },
  configMessage: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 24, textAlign: 'center', maxWidth: ReadableWidth },
});

// Mount operational routes only after profile and CAS access checks.

function PushSetup() {
  const { profile } = useAuth();
  usePushNotifications(profile?.hasActiveCasAccess ? profile.id : undefined);
  return null;
}

function AuthenticatedWorkspace({
  userId,
  onSignOut,
  resetRouteOnAuth,
}: {
  userId: string;
  onSignOut: () => Promise<void>;
  resetRouteOnAuth: boolean;
}) {
  const router = useRouter();
  const resetUserRef = useRef<string | null>(null);

  useEffect(() => {
    // Reset only after a subsequent sign-in. On the initial session restore,
    // preserve a valid browser deep link such as /ticket/:id.
    if (!resetRouteOnAuth || resetUserRef.current === userId) return;
    resetUserRef.current = userId;
    router.replace('/');
  }, [resetRouteOnAuth, router, userId]);

  return (
    <AuthenticatedErrorBoundary onSignOut={onSignOut}>
      <NotificationsProvider key={userId}>
        <AppTabs />
      </NotificationsProvider>
      <PushSetup />
    </AuthenticatedErrorBoundary>
  );
}

function AppGate() {
  const { session, profile, isLoading, isProfileLoading, passwordRecovery, signOut } = useAuth();
  const { colors } = useAppTheme();
  const [authView, setAuthView] = useState<AuthView>('landing');
  const [loginCategory, setLoginCategory] = useState<LoginCategory>('student');
  const hadSessionRef = useRef(false);
  const hasAuthenticatedSessionRef = useRef(false);
  const previousSessionUserIdRef = useRef<string | null>(null);
  const [resetRouteOnAuth, setResetRouteOnAuth] = useState(false);
  // An invitation link opens activation whether or not someone is signed in on this browser.
  const [activation, setActivation] = useState(takeActivationLink);

  useEffect(() => {
    if (!session && hadSessionRef.current) {
      setAuthView('landing');
      setLoginCategory('student');
    }
    const nextUserId = session?.user.id ?? null;
    if (nextUserId !== previousSessionUserIdRef.current) {
      if (nextUserId) {
        setResetRouteOnAuth(hasAuthenticatedSessionRef.current);
        hasAuthenticatedSessionRef.current = true;
      } else {
        setResetRouteOnAuth(false);
      }
      previousSessionUserIdRef.current = nextUserId;
    }
    hadSessionRef.current = Boolean(session);
  }, [session]);

  if (publicConfigError) {
    return (
      <View role="main" style={[styles.loading, { backgroundColor: colors.page }]}>
        <Text {...heading(1)} style={[styles.configTitle, { color: colors.navy }]}>CAS Assist needs configuration</Text>
        <Text style={[styles.configMessage, { color: colors.textSecondary }]}>{publicConfigError}</Text>
        {Platform.OS === 'web' ? <ActionButton label="Retry" onPress={() => window.location.reload()} /> : null}
      </View>
    );
  }

  // While restoring the session from storage, show nothing —
  // the AnimatedSplashOverlay above handles the loading moment.
  if (isLoading || isProfileLoading) {
    return (
      <View role="status" aria-label="Opening CAS Assist" style={[styles.loading, { backgroundColor: colors.page }]}>
        <SealMark size={84} decorative />
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (activation) {
    return (
      <ActivationScreen
        token={activation.kind === 'token' ? activation.token : null}
        onFinished={() => {
          window.history.replaceState(null, '', '/');
          setActivation(null);
          // A different person may be signed in on this browser; the new account signs in next.
          if (session) void signOut();
          else setAuthView('login');
        }}
      />
    );
  }

  if (session && passwordRecovery) return <ResetPasswordScreen />;

  if (session && profile) {
    const hasKnownRole = ['student', 'faculty', 'staff', 'super_admin'].includes(profile.role);
    const canReadHistory = profile.state === 'archived_read_only'
      && profile.verification_status === 'verified'
      && /^[^@\s]+@neu\.edu\.ph$/i.test(profile.email);
    if (!hasKnownRole || (!profile.hasActiveCasAccess && !canReadHistory)) return <VerificationPendingScreen />;
    return <AuthenticatedWorkspace userId={session.user.id} onSignOut={signOut} resetRouteOnAuth={resetRouteOnAuth} />;
  }

  return (
    <AuthFrame step={authView} maxWidth={AUTH_WIDTH[authView]}>
      {authView === 'landing' ? (
        <AuthLandingScreen
          onSelectCategory={category => {
            setLoginCategory(category);
            setAuthView('login');
          }}
        />
      ) : (
        <LoginScreen category={loginCategory} onChangeCategory={() => setAuthView('landing')} />
      )}
    </AuthFrame>
  );
}

// ── Root layout ───────────────────────────────────────────────

function ThemedApplication() {
  const { colors, resolvedTheme } = useAppTheme();
  const navigationTheme = useMemo(() => {
    const base = resolvedTheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        // Transparent so the campus photo (CampusBackdrop) shows behind every screen.
        background: 'transparent',
        card: colors.backgroundElement,
        text: colors.text,
        border: colors.border,
      },
    };
  }, [colors, resolvedTheme]);

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <CampusBackdrop />
        <AppGate />
      </View>
      {Platform.OS !== 'web' && <AnimatedSplashOverlay />}
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <KeyboardRoot>
      <AppThemeProvider>
        <ToastRoot>
          <AuthProvider>
            <ThemedApplication />
          </AuthProvider>
        </ToastRoot>
      </AppThemeProvider>
    </KeyboardRoot>
  );
}
