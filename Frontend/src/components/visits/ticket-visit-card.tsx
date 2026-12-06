import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, FilterChips, Notice, StatusBadge, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { formatVisitSlot, type VisitSlot } from '@/lib/office-visits';
import { supabase } from '@/lib/supabase';
import { VISIT_LABEL, queueVisit, useOpenVisits } from '@/lib/visits';

/**
 * Staff: mark one request as needing an in-person visit at a desk. The request keeps its reference and
 * academic status; requests never added here stay digital-only.
 */
export function TicketVisitCard({ ticketId, canUpdate, resolved, bookedSlot = null }: {
  ticketId: string;
  canUpdate: boolean;
  resolved: boolean;
  /** The office-visit time the student has booked and not yet checked in for, if any. */
  bookedSlot?: Pick<VisitSlot, 'starts_at' | 'ends_at'> | null;
}) {
  const { colors } = useAppTheme();
  const { visits, reload } = useOpenVisits(ticketId);
  const [desks, setDesks] = useState<{ id: number; name: string }[]>([]);
  const [deskId, setDeskId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visit = visits[0];

  useEffect(() => {
    void supabase.from('advising_desks').select('id, name').eq('is_active', true).order('sort_order')
      .then(({ data }) => {
        const list = (data as { id: number; name: string }[] | null) ?? [];
        setDesks(list);
        setDeskId(current => current || String(list[0]?.id ?? ''));
      });
  }, []);

  async function add() {
    setSaving(true); setError(null);
    try {
      await queueVisit(ticketId, Number(deskId));
      await reload();
    } catch (cause) {
      setError(describeError(cause, 'The request could not be added to the desk line.'));
    } finally {
      setSaving(false);
    }
  }

  if (resolved && !visit) return null;
  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.head}>
        <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>In-person visit</Text>
        {visit ? <StatusBadge label={VISIT_LABEL[visit.status]} tone={visit.status === 'waiting' ? 'muted' : 'blue'} /> : null}
      </View>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {visit
          ? visit.status === 'waiting'
            ? `In line for the ${visit.desk_name}, position ${visit.position ?? '?'}. Call the student from the desk panel in the queue.`
            : `${VISIT_LABEL[visit.status]} at the ${visit.desk_name}.`
          : bookedSlot
            ? `Office visit booked for ${formatVisitSlot(bookedSlot)}. When the student arrives, check them in from the office visit card or the desk panel. Add them here only if they come without using the booking.`
            : 'Digital only. Add the request to a desk line if the student needs to come to the office.'}
      </Text>
      {error ? <Notice tone="error" message={error} /> : null}
      {canUpdate && !resolved && (!visit || visit.status === 'waiting') && desks.length ? (
        <>
          <FilterChips label="Desk" value={deskId} onChange={setDeskId} options={desks.map(desk => ({ value: String(desk.id), label: desk.name }))} />
          <ActionButton
            label={visit ? 'Move to this desk' : bookedSlot ? 'Add to desk line now' : 'Add to desk line'}
            variant="secondary"
            loading={saving}
            disabled={visit?.desk_id === Number(deskId)}
            onPress={() => { void add(); }}
          />
        </>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.three },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  title: { fontSize: 19, lineHeight: 26, fontWeight: '600' },
  meta: { fontSize: 14, lineHeight: 20 },
});
