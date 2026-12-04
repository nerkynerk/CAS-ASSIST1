import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';

import { ActionButton, Notice, StatusBadge, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { apiConfigured } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { enablePhonePush, phonePushState, type PhonePushState } from '@/lib/phone-push';
import { disableWebPush, enableWebPush, webPushState, type WebPushState } from '@/lib/web-push';

const isWeb = process.env.EXPO_OS === 'web';

type PushState = WebPushState | PhonePushState;
type Copy = { badge: string; tone: 'success' | 'muted' | 'warning'; text: string; action?: string };

const OFF_TEXT = 'Turn this on to be told about request updates, staff messages and room changes when CAS Assist is closed.';

const BROWSER_COPY: Record<WebPushState, Copy> = {
  on: { badge: 'On', tone: 'success', text: 'This browser shows CAS Assist notifications even when the app is closed.', action: 'Turn off on this browser' },
  off: { badge: 'Off', tone: 'muted', text: OFF_TEXT, action: 'Turn on notifications' },
  blocked: { badge: 'Blocked', tone: 'warning', text: 'Notifications are blocked for this site. Allow them in your browser\'s site settings, then come back here.' },
  unsupported: { badge: 'Not available', tone: 'muted', text: 'This browser does not support notifications. On iPhone, add CAS Assist to your Home Screen first, then open it from there.' },
};

const PHONE_COPY: Record<PhonePushState, Copy> = {
  on: { badge: 'On', tone: 'success', text: 'This phone shows CAS Assist notifications even when the app is closed.' },
  off: { badge: 'Off', tone: 'muted', text: OFF_TEXT, action: 'Turn on notifications' },
  blocked: { badge: 'Blocked', tone: 'warning', text: 'Notifications are turned off for CAS Assist in this phone\'s settings.', action: 'Open phone settings' },
  not_linked: { badge: 'Not connected', tone: 'warning', text: 'Notifications are allowed, but this phone is not connected to your account yet.', action: 'Connect this phone' },
  unsupported: { badge: 'Not available', tone: 'muted', text: 'Notifications need the installed CAS Assist app on a phone.' },
};

function copyFor(state: PushState): Copy {
  return isWeb ? BROWSER_COPY[state as WebPushState] : PHONE_COPY[state as PhonePushState];
}

/** Whether this browser or phone is told about things while CAS Assist is closed. Everything also stays in the Inbox. */
export function NotificationSettings({ canChange }: { canChange: boolean }) {
  const { colors } = useAppTheme();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await (isWeb ? webPushState() : phonePushState()));
    } catch {
      setState(isWeb ? 'unsupported' : 'not_linked');
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Permission can change in the settings app while this screen stays open.
    const subscription = AppState.addEventListener('change', next => { if (next === 'active') void refresh(); });
    return () => subscription.remove();
  }, [refresh]);

  async function act() {
    if (!state || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!isWeb) await (state === 'blocked' ? Linking.openSettings() : enablePhonePush());
      else if (state === 'on') await disableWebPush();
      else await enableWebPush();
    } catch (cause) {
      setError(describeError(cause, 'Notifications could not be changed. Try again.'));
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const copy = state ? copyFor(state) : null;
  const available = apiConfigured || !isWeb;
  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.head}>
        <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>{isWeb ? 'Notifications on this browser' : 'Notifications on this phone'}</Text>
        {copy ? <StatusBadge label={copy.badge} tone={copy.tone} /> : null}
      </View>
      {copy ? <Text style={[styles.text, { color: colors.textSecondary }]}>{copy.text}</Text> : null}
      {available ? null : <Text style={[styles.text, { color: colors.textSecondary }]}>Device notifications are not set up for this build.</Text>}
      {error ? <Notice tone="error" message={error} /> : null}
      {available && canChange && copy?.action ? (
        <ActionButton label={copy.action} variant="secondary" size="sm" onPress={() => { void act(); }} loading={busy} style={styles.button} />
      ) : null}
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Notifications show a short title only; details stay inside CAS Assist. Signing out turns them off for this {isWeb ? 'browser' : 'phone'}.
      </Text>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  note: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  button: { alignSelf: 'flex-start' },
});
