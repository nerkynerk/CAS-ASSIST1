import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AcademicIcon, ActionButton, ARRIVES, Notice, TextField } from '@/components/ui/academic-ui';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

export type TicketOutcome = 'solved' | 'needs_help' | null;

/** Reopening is allowed for 7 days after resolution (record_ticket_outcome enforces it). */
const REOPEN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * After a request is resolved the student says whether it solved the concern. "I still need help"
 * reopens it to Under Evaluation with their note. Staff see the answer read-only.
 */
export function TicketOutcomeCard({ ticketId, outcome, resolvedAt, canAnswer, isOwner, onDone }: {
  ticketId: string;
  outcome: TicketOutcome;
  resolvedAt: string | null;
  canAnswer: boolean;
  isOwner: boolean;
  onDone: (message: string) => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const [mode, setMode] = useState<'ask' | 'explain'>('ask');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<'solved' | 'needs_help' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Read the clock once per mount; the server enforces the window exactly.
  const [openedAt] = useState(() => Date.now());
  const canReopen = resolvedAt !== null && openedAt - new Date(resolvedAt).getTime() < REOPEN_WINDOW_MS;

  if (outcome === 'solved') {
    return (
      <View style={styles.confirmed}>
        <AcademicIcon name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={17} color={colors.success} />
        <Text style={[styles.answered, styles.answeredStrong, { color: colors.success }]}>
          {isOwner ? 'You confirmed this solved your concern.' : 'The student confirmed this solved their concern.'}
        </Text>
      </View>
    );
  }
  if (!isOwner) {
    return <Text style={[styles.answered, { color: colors.textSecondary }]}>The student has not confirmed the resolution yet.</Text>;
  }
  if (!canAnswer) return null;

  async function answer(next: 'solved' | 'needs_help') {
    setPending(next);
    setError(null);
    const { error: rpcError } = await supabase.rpc('record_ticket_outcome', {
      p_ticket_id: ticketId,
      p_outcome: next,
      p_note: next === 'needs_help' ? note.trim() : null,
    });
    setPending(null);
    if (rpcError) {
      setError(describeError(rpcError, 'Your answer was not saved. Try again.'));
      return;
    }
    if (next === 'needs_help') requestPushDelivery();
    await onDone(next === 'solved' ? 'Thanks. Your answer was recorded.' : 'Your request is back with CAS staff for evaluation.');
  }

  return (
    <View style={[styles.card, styles.arrives, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.navy }]}>Did this solve your concern?</Text>
      {error ? <Notice tone="error" message={error} /> : null}
      {mode === 'ask' ? (
        <View style={styles.actions}>
          <ActionButton label="This solved it" size="sm" onPress={() => { void answer('solved'); }} loading={pending === 'solved'} disabled={Boolean(pending)} />
          {canReopen ? (
            <ActionButton label="I still need help" variant="secondary" size="sm" onPress={() => setMode('explain')} disabled={Boolean(pending)} />
          ) : null}
        </View>
      ) : (
        <>
          <TextField
            label="What do you still need?"
            hint="Your request goes back to CAS staff for evaluation."
            value={note}
            onChangeText={setNote}
            placeholder="For example: the overload form was not attached"
            maxLength={5000}
            multiline
          />
          <View style={styles.actions}>
            <ActionButton label="Send and reopen" size="sm" onPress={() => { void answer('needs_help'); }} loading={pending === 'needs_help'} disabled={Boolean(pending) || note.trim().length < 10} />
            <ActionButton label="Back" variant="ghost" size="sm" onPress={() => setMode('ask')} disabled={Boolean(pending)} />
          </View>
        </>
      )}
      {!canReopen ? (
        <Text style={[styles.hint, { color: colors.textSecondary }]}>It has been more than 7 days since this was resolved. For a new or remaining concern, submit a new request.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  arrives: ARRIVES,
  card: { gap: 12, marginTop: Spacing.three, padding: Spacing.three, borderWidth: 1, borderRadius: Radius.tile },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  confirmed: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: Spacing.two },
  answered: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  answeredStrong: { fontWeight: '600' },
  hint: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
