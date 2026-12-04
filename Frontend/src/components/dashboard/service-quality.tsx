import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';

import { AcademicIcon, ActionButton, INTERACTIVE_TRANSITION, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { supabase } from '@/lib/supabase';
import { fetchTicketAging } from '@/lib/ticket-aging';

type Quality = {
  amber: number;
  red: number;
  solved: number;
  needsHelp: number;
};

const WINDOW_DAYS = 30;

/**
 * Service quality from recorded data only: requests past the overdue thresholds right now, and how
 * students answered "Did this solve your concern?" over the last 30 days.
 */
export function ServiceQualityCard({ onOpenQueue, refreshKey, highlight = false, style }: {
  onOpenQueue: () => void;
  refreshKey?: number;
  /** The one sun card of its screen. */
  highlight?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppTheme();
  const [quality, setQuality] = useState<Quality | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const outcome = (value: 'solved' | 'needs_help') => supabase.from('advising_ticket_pipeline')
      .select('id', { count: 'exact', head: true }).eq('student_outcome', value).gte('student_outcome_at', since);
    try {
      const [aging, solved, needsHelp] = await Promise.all([fetchTicketAging(), outcome('solved'), outcome('needs_help')]);
      if (solved.error || needsHelp.error) throw solved.error ?? needsHelp.error;
      const levels = [...aging.values()].map(item => item.level);
      setQuality({
        amber: levels.filter(level => level === 'amber').length,
        red: levels.filter(level => level === 'red').length,
        solved: solved.count ?? 0,
        needsHelp: needsHelp.count ?? 0,
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  const answered = quality ? quality.solved + quality.needsHelp : 0;
  const solvedShare = quality && answered > 0 ? Math.round((quality.solved / answered) * 100) : null;
  const overdue = quality ? quality.amber + quality.red : 0;
  const ink = highlight
    ? { title: colors.onSun, muted: colors.onSunMuted, rule: `${colors.onSun}33`, hover: `${colors.onSun}14`, alert: colors.onSun }
    : { title: colors.navy, muted: colors.textSecondary, rule: colors.border, hover: colors.surfaceMuted, alert: quality?.red ? colors.error : overdue ? colors.warning : colors.navy };

  return (
    <SurfaceCard tone={highlight ? 'sun' : 'default'} style={[styles.card, highlight && styles.cardHighlight, style]}>
      <Text {...heading(2)} style={[styles.title, { color: ink.title }]}>Service quality</Text>
      {failed ? (
        <>
          <Text style={[styles.note, { color: ink.muted }]}>Service quality could not be loaded right now.</Text>
          <ActionButton label="Try again" variant="secondary" size="sm" onPress={() => { void load(); }} style={styles.retry} />
        </>
      ) : !quality ? <SkeletonBlock label="Loading service quality" lines={3} tint={highlight ? `${colors.onSun}1F` : undefined} /> : (
        <>
          <Pressable
            onPress={onOpenQueue}
            accessibilityRole="link"
            style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.fact, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: ink.hover }]}>
            <Text style={[styles.value, highlight && styles.valueHighlight, { color: ink.alert }]}>{overdue}</Text>
            <View style={styles.factCopy}>
              <Text style={[styles.label, { color: ink.title }]}>{overdue === 1 ? 'Overdue request' : 'Overdue requests'}</Text>
              <Text style={[styles.note, { color: ink.muted }]}>
                {overdue === 0 ? 'Nothing has waited past the limit.' : `${quality.red === 0 ? 'None' : quality.red} over 3 office days.`}
              </Text>
            </View>
            <AcademicIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} color={ink.muted} />
          </Pressable>
          <View style={[styles.rule, { backgroundColor: ink.rule }]} />
          <View style={styles.fact}>
            <Text style={[styles.value, highlight && styles.valueHighlight, { color: ink.title }]}>{solvedShare === null ? '–' : `${solvedShare}%`}</Text>
            <View style={styles.factCopy}>
              <Text style={[styles.label, { color: ink.title }]}>Confirmed solved by students</Text>
              <Text style={[styles.note, { color: ink.muted }]}>
                {answered === 0
                  ? `No student has answered "Did this solve your concern?" in the last ${WINDOW_DAYS} days yet.`
                  : `${quality.solved} of ${answered} answers in the last ${WINDOW_DAYS} days; ${quality.needsHelp} reopened the request.`}
              </Text>
            </View>
          </View>
          <Text style={[styles.footnote, { color: ink.muted }]}>Overdue counts office hours in Submitted or Under Evaluation.</Text>
        </>
      )}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { minWidth: 0, gap: Spacing.two },
  cardHighlight: { padding: 24 },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginHorizontal: -10, paddingHorizontal: 10, paddingVertical: Spacing.two, borderRadius: Radius.control },
  factCopy: { flex: 1, minWidth: 0 },
  value: { minWidth: 62, fontFamily: Fonts.display, fontSize: 30, lineHeight: 38, fontWeight: '500', letterSpacing: -0.6, fontVariant: ['lining-nums', 'tabular-nums'] },
  valueHighlight: { minWidth: 86, fontSize: 42, lineHeight: 50, letterSpacing: -1.2 },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600' },
  note: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  rule: { height: 1 },
  footnote: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, maxWidth: ReadableWidth },
  retry: { alignSelf: 'flex-start' },
});
