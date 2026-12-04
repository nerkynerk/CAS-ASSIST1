import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, heading } from '@/components/ui/academic-ui';
import { Fonts, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

interface Props {
  children: ReactNode;
  onSignOut: () => Promise<void>;
}

export default class AuthenticatedErrorBoundary extends Component<Props, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (__DEV__) {
      console.error('Authenticated application render failed', {
        name: error.name,
        message: error.message,
        stack: error.stack,
        componentStack: info.componentStack,
      });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return <ErrorScreen onRetry={() => this.setState({ hasError: false })} onSignOut={() => void this.props.onSignOut()} />;
  }
}

function ErrorScreen({ onRetry, onSignOut }: { onRetry: () => void; onSignOut: () => void }) {
  const { colors } = useAppTheme();
  return (
    <View role="main" style={[styles.container, { backgroundColor: colors.page }]}>
      <Text {...heading(1)} style={[styles.title, { color: colors.navy }]}>CAS Assist could not display this screen</Text>
      <Text style={[styles.message, { color: colors.textSecondary }]}>Please retry. If the problem continues, sign out and sign in again.</Text>
      <View style={styles.actions}>
        <ActionButton label="Retry" onPress={onRetry} />
        <ActionButton label="Sign out" variant="secondary" onPress={onSignOut} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.five },
  title: { fontFamily: Fonts.display, fontSize: TypeScale.title, lineHeight: 32, fontWeight: '600', textAlign: 'center' },
  message: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 24, textAlign: 'center', maxWidth: ReadableWidth },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.two, marginTop: Spacing.two },
});
