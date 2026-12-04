import { useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ActionButton, Notice, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAuth, type LoginCategory } from '@/context/auth';
import { useAppTheme } from '@/context/theme';

import { AuthBackLink } from './auth-frame';

interface Props {
  category: LoginCategory;
  onChangeCategory: () => void;
}

export default function LoginScreen({ category, onChangeCategory }: Props) {
  const { signIn, profileError, requestPasswordReset } = useAuth();
  const { colors } = useAppTheme();
  const isStudent = category === 'student';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordInputRef = useRef<TextInput>(null);
  const [mode, setMode] = useState<'sign-in' | 'reset'>('sign-in');
  const [resetSent, setResetSent] = useState(false);

  async function handleResetRequest() {
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail.endsWith('@neu.edu.ph')) {
      setError('Enter the @neu.edu.ph email you use for CAS Assist.');
      return;
    }
    setLoading(true);
    const { error: resetError } = await requestPasswordReset(trimmedEmail);
    setLoading(false);
    if (resetError) setError(resetError);
    else setResetSent(true);
  }

  function switchMode(next: 'sign-in' | 'reset') {
    setMode(next);
    setError(null);
    setResetSent(false);
  }

  async function handleSignIn() {
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }
    if (!trimmedEmail.endsWith('@neu.edu.ph')) {
      setError('Only @neu.edu.ph email addresses are allowed.');
      return;
    }

    setLoading(true);
    const { error: authError } = await signIn(trimmedEmail, password, category);
    setLoading(false);

    if (authError) setError(authError);
  }

  const problem = error ?? (mode === 'sign-in' ? profileError : null);

  return (
    <>
      {mode === 'reset'
        ? <AuthBackLink label="Back to sign in" onPress={() => switchMode('sign-in')} />
        : <AuthBackLink label="Choose another account type" onPress={onChangeCategory} />}

      <View style={styles.head}>
        <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>
          {mode === 'reset' ? 'Reset your password' : isStudent ? 'Student sign in' : 'Staff sign in'}
        </Text>
        <Text style={[styles.copy, { color: colors.textSecondary }]}>
          {mode === 'reset'
            ? 'Enter your NEU email and we will send a link to set a new password.'
            : isStudent ? 'Use the NEU account approved for CAS Assist.' : 'For faculty, office staff and administrators. Authorized accounts only.'}
        </Text>
      </View>

      <SurfaceCard style={styles.card}>
        {resetSent ? (
          <Notice tone="success" title="Check your NEU email" message="If an account uses this address, a reset link is on its way. Open it on this device to choose a new password." />
        ) : null}

        <TextField
          label="NEU email"
          placeholder="yourname@neu.edu.ph"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          importantForAutofill="yes"
          keyboardType="email-address"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => (mode === 'reset' ? void handleResetRequest() : passwordInputRef.current?.focus())}
          editable={!loading}
        />

        {mode === 'sign-in' ? (
          <TextField
            label="Password"
            inputRef={passwordInputRef}
            placeholder="Enter your password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPass}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            importantForAutofill="yes"
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            onSubmitEditing={handleSignIn}
            editable={!loading}
            trailing={
              <Pressable
                onPress={() => setShowPass(value => !value)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={showPass ? 'Hide password' : 'Show password'}>
                <Text style={[styles.showText, { color: colors.accent }]}>{showPass ? 'Hide' : 'Show'}</Text>
              </Pressable>
            }
          />
        ) : null}

        {problem ? <Notice tone="error" message={problem} /> : null}

        {mode === 'sign-in' ? (
          <>
            <ActionButton label="Sign in" onPress={handleSignIn} loading={loading} />
            <ActionButton label="Forgot password?" variant="ghost" size="sm" onPress={() => switchMode('reset')} style={styles.forgot} />
          </>
        ) : (
          <ActionButton label={resetSent ? 'Send the link again' : 'Send reset link'} onPress={handleResetRequest} loading={loading} />
        )}
      </SurfaceCard>

      {isStudent && mode === 'sign-in' ? (
        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: colors.textSecondary }]}>New CAS students receive an invitation through their institutional email.</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { gap: Spacing.two },
  title: { fontFamily: Fonts.display, fontSize: TypeScale.display, lineHeight: 40, fontWeight: '600', letterSpacing: -0.9 },
  copy: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 24 },
  card: { gap: Spacing.three, padding: Spacing.four },
  showText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  forgot: { alignSelf: 'center', marginTop: -4, marginBottom: -8 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' },
  footerText: { textAlign: 'center', fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21 },
});
