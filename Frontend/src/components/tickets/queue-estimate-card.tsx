import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, ExpandIcon, INTERACTIVE_TRANSITION, MOVE_TRANSITION, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import {
  describeOfficeHours,
  fetchStudentEstimate,
  formatOfficeDuration,
  formatOfficeRange,
  formatProjection,
  type StudentEstimate,
} from '@/lib/queue';
import { formatTime, requestReference } from '@/lib/tickets';

/** The few colors this card draws with, in the theme or on the seal's yellow. */
type Ink = Record<'navy' | 'textSecondary' | 'primary' | 'onPrimary' | 'borderStrong', string>;

/** What the card says: one headline, one sentence, and the method behind it for anyone who asks. */
type Reading = {
  figure: string;
  figureLabel?: string;
  /** People ahead in line, when the student is waiting to be opened. */
  ahead?: number;
  facts?: { label: string; value: string }[];
  text?: string;
  method?: string;
};

function read(estimate: StudentEstimate): Reading {
  const hours = estimate.officeHours;
  const student = estimate.student;
  const reference = student ? requestReference({ id: '', reference_no: student.referenceNo }) : null;

  if (estimate.availability === 'no_request' || !student) {
    // No request of their own: show the office's line now, from the same data (Little's Law).
    const law = estimate.littleLaw;
    if (law && law.openRequests === 0) {
      return { figure: 'No one is waiting', text: 'The advising queue is empty right now. A request you submit now goes to the front of the line.' };
    }
    if (!law) {
      return {
        figure: 'You are not in line',
        text: 'You have no request waiting, and there is not enough recent history to estimate the office queue, so CAS Assist will not guess.',
      };
    }
    return {
      figure: `${law.openRequests} ${law.openRequests === 1 ? 'request' : 'requests'} open now`,
      text: `You have no request waiting. A request currently spends about ${formatOfficeDuration(law.averageOfficeMinutes, hours).replace(/^About /, '').toLowerCase()} with the office on average. This is an estimate, not a promise.`,
      method: `Little's Law over the last ${estimate.windowDays} days, counting office hours only (${describeOfficeHours(hours)}).`,
    };
  }
  if (estimate.availability === 'waiting_on_you') {
    return {
      figure: 'Waiting for your reply',
      text: `CAS staff asked for more information on ${reference}. Reply on the request and it returns to staff for evaluation.`,
    };
  }
  if (estimate.availability === 'in_review') {
    return {
      figure: 'Being reviewed now',
      text: estimate.completion
        ? `A staff member is working on ${reference}. Reviews usually take ${formatOfficeDuration(estimate.completion.expectedOfficeMinutes, hours).toLowerCase()}, so expect an update by ${formatProjection(estimate.completion.projectedAt)}. This is an estimate.`
        : `A staff member is working on ${reference}. There is not enough recent history to estimate how long reviews take.`,
    };
  }

  const place = student.position;
  const ahead = place ? place - 1 : undefined;
  return {
    figure: place === 1 ? 'You are next' : place ? `${place - 1} ahead of you` : 'In line',
    figureLabel: place ? `Place in line: ${place}` : undefined,
    ahead,
    facts: estimate.start
      ? [
        { label: 'Likely opened by', value: formatProjection(estimate.start.projectedAt) },
        ...(estimate.completion ? [{ label: 'Likely resolved by', value: formatProjection(estimate.completion.projectedAt) }] : []),
      ]
      : undefined,
    text: estimate.availability === 'insufficient_history'
      ? 'There is not enough recent history to estimate times, so CAS Assist will not guess. Your place in line is current.'
      : 'This is an estimate, not a countdown. The office may be faster or slower.',
    method: estimate.availability === 'insufficient_history'
      ? undefined
      : [
        estimate.start?.recentRange ? `Recent requests waited ${formatOfficeRange(estimate.start.recentRange.low, estimate.start.recentRange.high, hours)} to be opened.` : null,
        `Estimates count office hours only (${describeOfficeHours(hours)}) and are based on ${estimate.basis.starts} requests opened in the last ${estimate.windowDays} days.`,
      ].filter(Boolean).join(' '),
  };
}

/**
 * The student's place in line and estimated start and finish (research
 * objective 5, PRD FR-17). Estimates are labelled as estimates, use office
 * hours only, and are withheld when history is too thin to support them.
 */
export function QueueEstimateCard({ highlight = false }: {
  /** Shows the estimate as the screen's sun card (dark text on the seal's yellow). */
  highlight?: boolean;
}) {
  const { colors: theme } = useAppTheme();
  const colors: Ink = highlight
    ? { navy: theme.onSun, textSecondary: theme.onSunMuted, primary: theme.onSun, onPrimary: theme.sun, borderStrong: theme.onSun }
    : theme;
  const [estimate, setEstimate] = useState<StudentEstimate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showMethod, setShowMethod] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEstimate(await fetchStudentEstimate());
      setError(null);
    } catch (cause) {
      setError(describeError(cause, 'The wait estimate could not be loaded right now.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const reading = estimate && !error ? read(estimate) : null;

  return (
    <SurfaceCard tone={highlight ? 'sun' : 'default'} style={styles.card}>
      <View style={styles.header}>
        <Text {...heading(2)} style={[styles.name, { color: colors.navy }]}>Your place in the advising queue</Text>
        <Pressable
          onPress={load}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Refresh wait estimate"
          aria-busy={loading}
          hitSlop={6}
          style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
            styles.refresh,
            INTERACTIVE_TRANSITION,
            { borderColor: colors.borderStrong, backgroundColor: state.hovered ? `${colors.navy}14` : 'transparent' },
            (state.pressed || loading) && styles.refreshDim,
          ]}>
          <AcademicIcon name={{ ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' }} size={16} color={colors.navy} />
        </Pressable>
      </View>

      {loading && !estimate && !error ? (
        <SkeletonBlock label="Loading your place in line" tint={highlight ? `${theme.onSun}1F` : undefined} />
      ) : !reading ? (
        <Text style={[styles.text, { color: colors.textSecondary }]}>{error} Your request keeps its place in line.</Text>
      ) : (
        <>
          <Text style={[styles.figure, { color: colors.navy }]} accessibilityLabel={reading.figureLabel}>{reading.figure}</Text>
          {reading.ahead !== undefined ? <QueueLine ahead={reading.ahead} colors={colors} /> : null}
          {reading.facts ? (
            <View style={styles.facts}>
              {reading.facts.map(fact => (
                <View key={fact.label} style={styles.fact}>
                  <Text style={[styles.factLabel, { color: colors.textSecondary }]}>{fact.label}</Text>
                  <Text style={[styles.factValue, { color: colors.navy }]}>{fact.value}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {reading.text ? <Text style={[styles.text, { color: colors.textSecondary }]}>{reading.text}</Text> : null}
          <View style={styles.footer}>
            <Text style={[styles.stamp, { color: colors.textSecondary }]}>Calculated {formatTime(estimate!.calculatedAt)}</Text>
            {reading.method ? (
              <Pressable
                onPress={() => setShowMethod(value => !value)}
                accessibilityRole="button"
                aria-expanded={showMethod}
                hitSlop={8}
                style={styles.methodToggle}>
                <Text style={[styles.methodLabel, { color: colors.navy }]}>How this is estimated</Text>
                <ExpandIcon open={showMethod} color={colors.navy} size={15} />
              </Pressable>
            ) : null}
          </View>
          <Disclosure open={showMethod && Boolean(reading.method)} gap={Spacing.two}>
            <Text style={[styles.text, { color: colors.textSecondary }]}>{reading.method}</Text>
          </Disclosure>
        </>
      )}
    </SurfaceCard>
  );
}

const MAX_MARKS = 6;
const STEP = 25;

/** The line itself: the CAS window, everyone ahead, then you. Your marker moves up as your place does. */
function QueueLine({ ahead, colors }: { ahead: number; colors: Ink }) {
  const shown = Math.min(ahead, MAX_MARKS);
  const hidden = ahead - shown;
  const start = hidden > 0 ? 44 : 0;
  return (
    <View aria-hidden style={styles.line}>
      <View style={[styles.window, { borderColor: colors.navy }]}>
        <AcademicIcon name={{ ios: 'building.columns', android: 'account_balance', web: 'account_balance' }} size={15} color={colors.navy} />
      </View>
      <View style={[styles.people, { width: start + shown * STEP + 48 }]}>
        {hidden > 0 ? <Text style={[styles.hidden, { color: colors.navy }]}>+{hidden}</Text> : null}
        {Array.from({ length: shown }, (_, index) => (
          <View key={index} style={[styles.person, { left: start + index * STEP, borderColor: colors.navy }]} />
        ))}
        <View style={[styles.you, MOVE_TRANSITION, { backgroundColor: colors.primary, transform: [{ translateX: start + shown * STEP }] }]}>
          <Text style={[styles.youLabel, { color: colors.onPrimary }]}>You</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two, padding: Spacing.four },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, marginTop: -4 },
  name: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  refresh: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  refreshDim: { opacity: 0.55 },
  figure: { fontFamily: Fonts.display, fontSize: 36, lineHeight: 42, fontWeight: '500', letterSpacing: -1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: Spacing.two, minHeight: 32 },
  window: { width: 32, height: 32, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  people: { height: 32, justifyContent: 'center' },
  hidden: { position: 'absolute', left: 0, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  person: { position: 'absolute', width: 16, height: 16, borderRadius: 8, borderWidth: 1.5 },
  you: { position: 'absolute', left: 0, height: 28, paddingHorizontal: 11, borderRadius: Radius.pill, justifyContent: 'center' },
  youLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17, fontWeight: '700' },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.four, rowGap: 10, marginBottom: Spacing.one },
  fact: { gap: 1 },
  factLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  factValue: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.three, rowGap: 4 },
  stamp: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  methodToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 },
  methodLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
});
