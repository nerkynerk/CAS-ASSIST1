import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AcademicIcon, ActionButton, Notice, heading } from '@/components/ui/academic-ui';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { acknowledgeVisit, useOpenVisits, type Visit } from '@/lib/visits';

/**
 * The student's in-person visit, shown in the app whether or not a phone alert arrived. "Waiting" says
 * the student is in a desk's line; only "called" tells them to come now, and it stays until they tap
 * "I'm here" or staff move the visit on. Give `ticketId` to show one request's visit.
 */
export function VisitCallCard({ ticketId, showLink = true }: { ticketId?: string; showLink?: boolean }) {
  const { visits, reload } = useOpenVisits(ticketId);
  // The call that needs action comes first.
  const ordered = [...visits].sort((a, b) => Number(b.status === 'called') - Number(a.status === 'called'));
  if (!ordered.length) return null;
  return (
    <View style={styles.stack}>
      {ordered.map(visit => <VisitCard key={visit.id} visit={visit} showLink={showLink} onChanged={reload} />)}
    </View>
  );
}

function VisitCard({ visit, showLink, onChanged }: { visit: Visit; showLink: boolean; onChanged: () => Promise<void> }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const called = visit.status === 'called';

  async function here() {
    setBusy(true); setError(null);
    try {
      await acknowledgeVisit(visit.id);
      await onChanged();
    } catch (cause) {
      setError(describeError(cause, 'That did not go through. Tell the desk staff you are here.'));
    } finally {
      setBusy(false);
    }
  }

  const copy = called
    ? { title: `${visit.reference} — It's your turn`, body: `Please proceed to the ${visit.desk_name} now.` }
    : visit.status === 'arrived'
      ? { title: `${visit.reference} — Staff know you're here`, body: `Stay near the ${visit.desk_name}. You will be served shortly.` }
      : visit.status === 'serving'
        ? { title: `${visit.reference} — You're being served`, body: `At the ${visit.desk_name}.` }
        : {
            title: `${visit.reference} — In line for the ${visit.desk_name}`,
            body: `${visit.position === 1 ? 'You are next in line.' : `Position ${visit.position ?? '?'} in line.`} You don't need to go yet: the desk will call you, and this card will tell you when.`,
          };

  return (
    <View
      accessibilityRole={called ? 'alert' : undefined}
      aria-live={called ? 'assertive' : 'polite'}
      style={[styles.card, called
        ? { backgroundColor: colors.primary, borderColor: colors.primary }
        : { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.head}>
        <AcademicIcon
          name={called ? { ios: 'bell.fill', android: 'notifications_active', web: 'notifications_active' } : { ios: 'person.2', android: 'groups', web: 'groups' }}
          size={22}
          color={called ? colors.onPrimary : colors.navy}
        />
        <Text {...heading(2)} style={[styles.title, { color: called ? colors.onPrimary : colors.navy }]}>{copy.title}</Text>
      </View>
      <Text style={[styles.body, called && styles.bodyCalled, { color: called ? colors.onPrimary : colors.textSecondary }]}>{copy.body}</Text>
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.actions}>
        {called ? <ActionButton label="I'm here" variant="secondary" loading={busy} onPress={() => { void here(); }} /> : null}
        {showLink ? (
          <ActionButton label={`Open ${visit.reference}`} variant="ghost" size="sm"
            onPress={() => router.push(`/ticket/${visit.ticket_id}` as Href)} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.four, gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flexShrink: 1, fontFamily: Fonts.display, fontSize: 20, lineHeight: 27, fontWeight: '600' },
  body: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  bodyCalled: { fontSize: 18, lineHeight: 26, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
});
