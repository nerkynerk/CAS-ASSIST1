import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { ActionButton, KeyValueRow, Notice, StatusBadge, SurfaceCard, heading, rowFeedback } from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export interface Assignee {
  id: string;
  display_name: string;
}

let assigneeCache: Promise<Assignee[]> | null = null;

/** Active CAS staff and administrators who can take requests. */
export function useAssignees() {
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const load = useCallback(async () => {
    assigneeCache ??= (async () => {
      const { data, error } = await supabase.rpc('list_ticket_assignees');
      if (error) throw error;
      return (data as Assignee[] | null) ?? [];
    })();
    try {
      setAssignees(await assigneeCache);
    } catch {
      assigneeCache = null;
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return assignees;
}

/** Staff-only: who handles the request, and whether it is flagged for attention. */
export function TicketHandlingCard({ ticketId, assignedTo, flagged, viewerId, canUpdate, resolved, onChanged }: {
  ticketId: string;
  assignedTo: string | null;
  flagged: boolean;
  viewerId: string | undefined;
  canUpdate: boolean;
  resolved: boolean;
  onChanged: (message: string) => Promise<void>;
}) {
  const { colors } = useAppTheme();
  const assignees = useAssignees();
  const [choosing, setChoosing] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const assigneeName = assignedTo ? assignees.find(person => person.id === assignedTo)?.display_name ?? 'A CAS staff member' : null;

  async function assign(personId: string | null) {
    setPending(personId ?? 'none');
    setError(null);
    const { error: rpcError } = await supabase.rpc('assign_advising_ticket', { p_ticket_id: ticketId, p_assignee: personId, p_reason: null });
    setPending(null);
    if (rpcError) { setError(describeError(rpcError, 'The assignment was not saved. Try again.')); return; }
    setChoosing(false);
    const name = personId === viewerId ? 'you' : assignees.find(person => person.id === personId)?.display_name ?? 'no one';
    await onChanged(personId ? `Assigned to ${name}.` : 'The request is unassigned.');
  }

  async function toggleFlag() {
    setPending('flag');
    setError(null);
    const { error: rpcError } = await supabase.rpc('set_advising_ticket_flag', { p_ticket_id: ticketId, p_flagged: !flagged });
    setPending(null);
    if (rpcError) { setError(describeError(rpcError, 'The flag was not changed. Try again.')); return; }
    await onChanged(flagged ? 'Flag removed.' : 'Flagged for attention.');
  }

  return (
    <SurfaceCard style={styles.card}>
      <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>Handling</Text>
      <KeyValueRow label="Assigned to" value={assignedTo === viewerId ? 'You' : assigneeName ?? 'Unassigned'} />
      {flagged ? <StatusBadge label="Flagged for attention" tone="warning" /> : null}
      {error ? <Notice tone="error" message={error} /> : null}
      {canUpdate && !resolved ? (
        <>
          <View style={styles.actions}>
            {assignedTo !== viewerId && viewerId ? (
              <ActionButton label="Assign to me" variant="secondary" size="sm" onPress={() => assign(viewerId)} loading={pending === viewerId} disabled={Boolean(pending)} />
            ) : null}
            <ActionButton label={choosing ? 'Close' : 'Reassign'} variant="secondary" size="sm" onPress={() => setChoosing(value => !value)} disabled={Boolean(pending)} />
            <ActionButton label={flagged ? 'Remove flag' : 'Flag'} variant="ghost" size="sm" onPress={toggleFlag} loading={pending === 'flag'} disabled={Boolean(pending)} />
          </View>
          <Disclosure open={choosing} gap={Spacing.two}>
            <View style={[styles.picker, { borderColor: colors.border }]} accessibilityRole="radiogroup" accessibilityLabel="Assign to">
              {assignees.map((person, index) => (
                <Pressable
                  key={person.id}
                  accessibilityRole="radio"
                  aria-checked={person.id === assignedTo}
                  onPress={() => assign(person.id)}
                  disabled={Boolean(pending) || person.id === assignedTo}
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                    styles.option,
                    index > 0 && { borderTopWidth: 1, borderTopColor: colors.border },
                    rowFeedback(colors, state),
                    person.id === assignedTo && { backgroundColor: colors.surfaceMuted },
                  ]}>
                  <Text style={[styles.optionText, { color: colors.navy }]}>{person.display_name}{person.id === viewerId ? ' (you)' : ''}</Text>
                </Pressable>
              ))}
              {assignedTo ? (
                <Pressable
                  onPress={() => assign(null)}
                  accessibilityRole="button"
                  disabled={Boolean(pending)}
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.option, { borderTopWidth: 1, borderTopColor: colors.border }, rowFeedback(colors, state)]}>
                  <Text style={[styles.optionText, { color: colors.error }]}>Unassign</Text>
                </Pressable>
              ) : null}
            </View>
          </Disclosure>
        </>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, padding: Spacing.four },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  picker: { borderWidth: 1, borderRadius: Radius.control, overflow: 'hidden' },
  option: { paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' },
  optionText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21 },
});
