import { useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, FilterChips, Notice, StatusBadge, SurfaceCard, formatRelative, heading, type StatusTone } from '@/components/ui/academic-ui';
import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { randomUuid } from '@/lib/ids';
import { supabase } from '@/lib/supabase';
import { VISIT_LABEL, callNextVisit, fetchDeskQueue, updateVisit, type DeskQueue, type Visit } from '@/lib/visits';

const STATUS_TONE: Record<Visit['status'], StatusTone> = {
  waiting: 'muted', called: 'blue', arrived: 'success', serving: 'warning', completed: 'success', cancelled: 'muted',
};

function pushNote(status: Visit['push_status']): string {
  switch (status) {
    case 'sent': return 'Phone alert sent';
    case 'pending':
    case 'sending': return 'Phone alert sending';
    case 'failed': return 'Phone alert not delivered; the call shows in the app';
    case 'skipped': return 'No phone alerts on; the call shows in the app';
    default: return '';
  }
}

/**
 * In-person desk line for staff. "Call next" asks the server to call the oldest waiting student at the
 * chosen desk; the server records who called and when, and notifies the student. One press is one key,
 * so a retry after a network error returns the same call instead of calling someone else.
 */
export function DeskCallPanel({ canUpdate }: { canUpdate: boolean }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [deskId, setDeskId] = useState(1);
  const [queue, setQueue] = useState<DeskQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [calling, setCalling] = useState(false);
  const [lastCall, setLastCall] = useState<{ message: string; tone: 'success' | 'info' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pressKey = useRef<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const next = await fetchDeskQueue(deskId);
      if (request === latest.current) { setQueue(next); setError(null); }
    } catch (cause) {
      if (request === latest.current) setError(describeError(cause, 'The desk line could not be loaded.'));
    }
  }, [deskId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { void load(); }, 15_000);
    const channel = supabase.channel(`desk-${deskId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'advising_visits' }, () => { void load(); })
      .subscribe();
    return () => { clearInterval(timer); void supabase.removeChannel(channel); };
  }, [deskId, load]);

  async function callNext() {
    // Reuse the key if the last press failed before an answer arrived; a new press gets a new key.
    pressKey.current ??= randomUuid();
    setCalling(true); setError(null);
    try {
      const result = await callNextVisit(deskId, pressKey.current);
      pressKey.current = null;
      setLastCall(result.called
        ? { tone: 'success', message: `Called ${result.called.reference} to the ${result.called.desk_name}.` }
        : { tone: 'info', message: 'Nobody is waiting at this desk.' });
      await load();
    } catch (cause) {
      setError(describeError(cause, 'The call was not confirmed. Press Call next again: it will not call a second student.'));
    } finally {
      setCalling(false);
    }
  }

  async function act(visit: Visit, action: 'serve' | 'complete' | 'cancel') {
    setBusy(`${visit.id}:${action}`); setError(null);
    try {
      await updateVisit(visit.id, action);
      await load();
    } catch (cause) {
      setError(describeError(cause, 'That change was not saved.'));
    } finally {
      setBusy(null);
    }
  }

  const desks = queue?.desks ?? [];
  const desk = desks.find(item => item.id === deskId);
  const waiting = queue?.waiting ?? [];

  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.top}>
        <View style={styles.titleBlock}>
          <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>In-person desk</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {desk ? `${desk.name}: ${desk.waiting} waiting` : 'Loading desks'}
          </Text>
        </View>
        {canUpdate ? (
          <ActionButton
            label="Call next"
            icon={{ ios: 'megaphone', android: 'campaign', web: 'campaign' }}
            onPress={() => { void callNext(); }}
            loading={calling}
            disabled={calling || !waiting.length}
            accessibilityLabel={desk ? `Call the next student to ${desk.name}` : 'Call next'}
          />
        ) : null}
      </View>
      {desks.length > 1 ? (
        <FilterChips label="Desk" value={String(deskId)} onChange={value => { setDeskId(Number(value)); setLastCall(null); }}
          options={desks.map(item => ({ value: String(item.id), label: `${item.name} (${item.waiting})` }))} />
      ) : null}
      {lastCall ? <Notice tone={lastCall.tone} message={lastCall.message} /> : null}
      {error ? <Notice tone="error" message={error} /> : null}

      {(queue?.open ?? []).map(visit => (
        <View key={visit.id} style={[styles.row, { borderColor: colors.border }]}>
          <View style={styles.rowTop}>
            <Text style={[styles.reference, { color: colors.navy }]} onPress={() => router.push(`/ticket/${visit.ticket_id}` as Href)}>
              {visit.reference}
            </Text>
            <StatusBadge label={VISIT_LABEL[visit.status]} tone={STATUS_TONE[visit.status]} />
          </View>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {visit.student_name}, called {visit.called_at ? formatRelative(visit.called_at) : ''}{visit.called_by ? ` by ${visit.called_by}` : ''}
            {visit.arrived_at ? `. Arrived ${formatRelative(visit.arrived_at)}` : ''}
          </Text>
          {pushNote(visit.push_status) ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{pushNote(visit.push_status)}.</Text> : null}
          {canUpdate ? (
            <View style={styles.actions}>
              {visit.status !== 'serving' ? (
                <ActionButton label="Start serving" size="sm" loading={busy === `${visit.id}:serve`} onPress={() => { void act(visit, 'serve'); }} />
              ) : (
                <ActionButton label="Complete visit" size="sm" loading={busy === `${visit.id}:complete`} onPress={() => { void act(visit, 'complete'); }} />
              )}
              {visit.status !== 'serving' ? (
                <ActionButton label="No-show" variant="ghost" size="sm" loading={busy === `${visit.id}:cancel`} onPress={() => { void act(visit, 'cancel'); }} />
              ) : null}
            </View>
          ) : null}
        </View>
      ))}

      {waiting.length ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Waiting: {waiting.slice(0, 6).map(visit => visit.reference).join(', ')}{waiting.length > 6 ? ` and ${waiting.length - 6} more` : ''}
        </Text>
      ) : (
        <Text style={[styles.meta, { color: colors.textSecondary }]}>
          Nobody is waiting. Open a request and choose “Add to desk line” when the student needs to come in person.
        </Text>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  titleBlock: { flexShrink: 1, gap: 2 },
  title: { fontSize: 19, lineHeight: 26, fontWeight: '600' },
  meta: { fontSize: 14, lineHeight: 20 },
  row: { borderTopWidth: 1, paddingTop: Spacing.three, gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  reference: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: 4 },
});
