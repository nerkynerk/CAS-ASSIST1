import type { Session } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { forgetPushTargets } from '@/lib/device-push';
import { supabase } from '@/lib/supabase';

// ── Types ────────────────────────────────────────────────────

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  student_number: string | null;
  role: 'student' | 'faculty' | 'staff' | 'super_admin';
  state: 'active' | 'archived_read_only';
  verification_status: 'pending' | 'verified' | 'rejected';
  rejection_reason: string | null;
  hasActiveCasAccess: boolean;
  accessError: string | null;
  /** Storage path of the profile photo in the 'profile-photos' bucket, if one is set. */
  avatarPath: string | null;
  /** False until the database has profile photos (migration 202611290001). */
  photosAvailable: boolean;
}

/**
 * The photo is read on its own so that a database without the photo columns still signs
 * people in; profile photos then simply stay unavailable.
 */
async function fetchAvatar(userId: string): Promise<{ avatarPath: string | null; photosAvailable: boolean }> {
  const { data, error } = await supabase.from('users_account_registry').select('avatar_path').eq('id', userId).maybeSingle();
  if (error) return { avatarPath: null, photosAvailable: error.code !== '42703' };
  return { avatarPath: (data as { avatar_path: string | null } | null)?.avatar_path ?? null, photosAvailable: true };
}

export type LoginCategory = 'student' | 'institutional';

interface AuthContextValue {
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isProfileLoading: boolean;
  profileError: string | null;
  /** True after opening a password reset link, until a new password is saved. */
  passwordRecovery: boolean;
  refreshProfile: () => Promise<void>;
  signIn: (email: string, password: string, category?: LoginCategory) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (password: string) => Promise<{ error: string | null }>;
  completePasswordRecovery: () => void;
}

// ── Context ──────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null);

type ProfileResult =
  | { ok: true; profile: UserProfile }
  | { ok: false; message: string };

function safeProfileError(error: { code?: string; message?: string } | null): string {
  const message = error?.message?.toLowerCase() ?? '';
  if (error?.code === 'PGRST116') {
    return 'Your account is signed in, but no CAS Assist profile was found. Please contact an administrator.';
  }
  if (error?.code === '42501' || message.includes('row-level security') || message.includes('permission denied')) {
    return 'CAS Assist could not access your account profile. Please contact an administrator.';
  }
  return 'We could not load your CAS Assist profile. Check your connection and try signing in again.';
}

function categoryAllowsRole(category: LoginCategory, role: UserProfile['role']): boolean {
  return category === 'student'
    ? role === 'student'
    : role === 'faculty' || role === 'staff' || role === 'super_admin';
}

const CATEGORY_MISMATCH_MESSAGE =
  'This account does not match the selected sign-in category. Choose the other account type or use a different account.';
const SESSION_ENDED_MESSAGE = 'Your session has ended. Sign in again to continue.';
const RESET_LINK_INVALID_MESSAGE = 'That password reset link has expired or was already used. Request a new one from the sign-in screen.';

type RecoveryLink = { kind: 'tokens'; accessToken: string; refreshToken: string } | { kind: 'invalid' } | null;

/**
 * Reads a Supabase password-recovery redirect (implicit flow) from the address
 * bar on web and removes it, so tokens never stay visible or in history.
 */
function takeRecoveryLink(): RecoveryLink {
  if (process.env.EXPO_OS !== 'web' || typeof window === 'undefined' || !window.location.hash) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const isRecovery = params.get('type') === 'recovery';
  const failed = params.has('error') || params.has('error_code');
  if (!isRecovery && !failed) return null;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (isRecovery && accessToken && refreshToken) return { kind: 'tokens', accessToken, refreshToken };
  return { kind: 'invalid' };
}

function passwordResetRedirect(): string | undefined {
  if (process.env.EXPO_OS === 'web' && typeof window !== 'undefined') return `${window.location.origin}/reset-password`;
  const site = process.env.EXPO_PUBLIC_SITE_URL?.trim();
  return site ? `${site.replace(/\/+$/, '')}/reset-password` : undefined;
}

// ── Provider ─────────────────────────────────────────────────

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const requestRef = useRef<{ userId: string; promise: Promise<ProfileResult> } | null>(null);
  const generationRef = useRef(0);
  const pendingLoginRef = useRef<{ userId: string | null; category: LoginCategory } | null>(null);
  // Distinguishes a sign-out the app asked for from a session that ended on its own.
  const expectedSignOutRef = useRef(false);
  const hasSessionRef = useRef(false);
  const currentUserIdRef = useRef<string | null>(null);

  // ── Supabase profile helpers ──────────────────────────────

  const fetchProfile = useCallback((userId: string): Promise<ProfileResult> => {
    if (requestRef.current?.userId === userId) return requestRef.current.promise;
    const promise = (async (): Promise<ProfileResult> => {
      try {
        const { data, error } = await supabase
          .from('users_account_registry')
          .select('id, email, display_name, student_number, role, state, verification_status, rejection_reason')
          .eq('id', userId)
          .maybeSingle();
        if (error) return { ok: false, message: safeProfileError(error) };
        if (!data) {
          return { ok: false, message: 'Your account is signed in, but no CAS Assist profile was found. Please contact an administrator.' };
        }
        let hasActiveCasAccess = false;
        let accessError: string | null = null;
        if (data.state === 'active' && data.verification_status === 'verified') {
          const access = await supabase.rpc('has_active_cas_access');
          hasActiveCasAccess = !access.error && access.data === true;
          if (access.error) accessError = 'Your CAS access could not be checked. Check your connection and refresh your status.';
        }
        const avatar = await fetchAvatar(userId);
        return { ok: true, profile: { ...data, hasActiveCasAccess, accessError, ...avatar } as UserProfile };
      } catch {
        return { ok: false, message: 'We could not load your CAS Assist profile. Check your connection and try signing in again.' };
      }
    })().finally(() => {
      if (requestRef.current?.promise === promise) requestRef.current = null;
    });
    requestRef.current = { userId, promise };
    return promise;
  }, []);

  const clearLocalAuth = useCallback(async (message?: string) => {
    generationRef.current += 1;
    pendingLoginRef.current = null;
    expectedSignOutRef.current = true;
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // State is still cleared locally below.
    }
    hasSessionRef.current = false;
    currentUserIdRef.current = null;
    setSession(null);
    setProfile(null);
    setIsProfileLoading(false);
    setPasswordRecovery(false);
    if (message) setProfileError(message);
  }, []);

  const loadAuthenticatedProfile = useCallback(async (
    nextSession: Session,
    expectedCategory?: LoginCategory,
  ): Promise<ProfileResult> => {
    const generation = generationRef.current;
    setIsProfileLoading(true);
    setProfileError(null);
    const result = await fetchProfile(nextSession.user.id);
    if (generation !== generationRef.current) return result;
    if (result.ok) {
      if (expectedCategory && !categoryAllowsRole(expectedCategory, result.profile.role)) {
        await clearLocalAuth(CATEGORY_MISMATCH_MESSAGE);
        return { ok: false, message: CATEGORY_MISMATCH_MESSAGE };
      }
      hasSessionRef.current = true;
      currentUserIdRef.current = nextSession.user.id;
      setSession(nextSession);
      setProfile(result.profile);
      setIsProfileLoading(false);
    } else {
      await clearLocalAuth(result.message);
    }
    return result;
  }, [clearLocalAuth, fetchProfile]);

  // ── Bootstrap: restore session on app launch ──────────────

  useEffect(() => {
    let active = true;
    const recoveryLink = takeRecoveryLink();

    async function restore() {
      if (recoveryLink?.kind === 'tokens') {
        const { data, error } = await supabase.auth.setSession({
          access_token: recoveryLink.accessToken,
          refresh_token: recoveryLink.refreshToken,
        });
        if (!active) return;
        if (error || !data.session) {
          setProfileError(RESET_LINK_INVALID_MESSAGE);
        } else {
          setPasswordRecovery(true);
          await loadAuthenticatedProfile(data.session);
          return;
        }
      } else if (recoveryLink?.kind === 'invalid') {
        setProfileError(RESET_LINK_INVALID_MESSAGE);
      }
      const { data: { session: restoredSession }, error } = await supabase.auth.getSession();
      if (!active) return;
      if (error || !restoredSession) {
        setSession(null);
        setProfile(null);
      } else {
        await loadAuthenticatedProfile(restoredSession);
      }
    }

    void restore()
      .catch(() => {
        if (!active) return;
        setSession(null);
        setProfile(null);
        setProfileError('CAS Assist could not restore your session. Check your connection and sign in again.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true);
      if (!nextSession) {
        const unexpected = hasSessionRef.current && !expectedSignOutRef.current;
        expectedSignOutRef.current = false;
        hasSessionRef.current = false;
        currentUserIdRef.current = null;
        generationRef.current += 1;
        pendingLoginRef.current = null;
        setSession(null);
        setProfile(null);
        setIsProfileLoading(false);
        setPasswordRecovery(false);
        if (unexpected) setProfileError(SESSION_ENDED_MESSAGE);
        return;
      }
      // Token refreshes, password changes and tab refocus keep the same person:
      // update the session without reloading the profile, which would remount
      // the whole workspace and discard unsaved work.
      if (hasSessionRef.current && currentUserIdRef.current === nextSession.user.id && event !== 'PASSWORD_RECOVERY') {
        setSession(nextSession);
        return;
      }
      const pendingLogin = pendingLoginRef.current;
      const expectedCategory = pendingLogin
        && (!pendingLogin.userId || pendingLogin.userId === nextSession.user.id)
        ? pendingLogin.category
        : undefined;
      void loadAuthenticatedProfile(nextSession, expectedCategory);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadAuthenticatedProfile]);

  // ── Auth actions ─────────────────────────────────────────

  async function signIn(
    email: string,
    password: string,
    category?: LoginCategory,
  ): Promise<{ error: string | null }> {
    setProfileError(null);
    pendingLoginRef.current = category ? { userId: null, category } : null;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      pendingLoginRef.current = null;
      return { error: error.message };
    }
    if (!data.session) {
      pendingLoginRef.current = null;
      return { error: 'Sign in did not create a valid session. Please try again.' };
    }
    if (category) pendingLoginRef.current = { userId: data.session.user.id, category };
    const result = await loadAuthenticatedProfile(data.session, category);
    return { error: result.ok ? null : result.message };
  }

  async function signOut(): Promise<void> {
    expectedSignOutRef.current = true;
    await forgetPushTargets();
    await clearLocalAuth();

    // Clear both the document and router URL. Reloading the current URL
    // (for example /profile) would otherwise make the next user inherit it.
    if (typeof window !== 'undefined' && process.env.EXPO_OS === 'web') {
      window.location.replace('/');
    }
  }

  async function requestPasswordReset(email: string): Promise<{ error: string | null }> {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: passwordResetRedirect() });
    if (!error) return { error: null };
    return { error: error.status === 429
      ? 'Too many reset requests. Wait a few minutes before trying again.'
      : 'The reset email could not be sent. Check your connection and try again.' };
  }

  async function updatePassword(password: string): Promise<{ error: string | null }> {
    const { error } = await supabase.auth.updateUser({ password });
    if (!error) return { error: null };
    if (error.code === 'same_password') return { error: 'Choose a password different from your current one.' };
    if (error.code === 'weak_password') return { error: 'Choose a stronger password: at least 8 characters with letters and numbers.' };
    if (error.code === 'reauthentication_needed') return { error: 'For your security, sign out and use "Forgot password?" to set a new password.' };
    return { error: 'Your password was not changed. Try again.' };
  }

  async function refreshProfile(): Promise<void> {
    if (session) await loadAuthenticatedProfile(session);
  }

  return (
    <AuthContext.Provider
      value={{
        session, profile, isLoading, isProfileLoading, profileError, passwordRecovery,
        refreshProfile, signIn, signOut, requestPasswordReset, updatePassword,
        completePasswordRecovery: () => setPasswordRecovery(false),
      }}>
      {children}
    </AuthContext.Provider>
  );
}

// ── Hook ─────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
