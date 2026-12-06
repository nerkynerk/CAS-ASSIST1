import { StyleSheet, Text, View } from 'react-native';

import { AcademicIcon, type AcademicIconName } from '@/components/ui/academic-ui';
import { Fonts, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { nextStep, type TicketViewer, type VisitStep } from '@/lib/tickets';

const ICON: Record<'viewer' | 'other' | 'done', AcademicIconName> = {
  viewer: { ios: 'arrow.right.circle', android: 'arrow_forward', web: 'arrow_forward' },
  other: { ios: 'clock', android: 'schedule', web: 'schedule' },
  done: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' },
};

/**
 * Who moves a request forward next, and what they do, for the person looking at it.
 * Always text first; the colour and icon only repeat what the words say.
 */
export function NextStepLine({ status, viewer, lastMessageRole = null, visit = null, prominent = false }: {
  status: string;
  viewer: TicketViewer;
  lastMessageRole?: 'student' | 'staff' | null;
  /** An office visit holding the request, if any. */
  visit?: VisitStep | null;
  /** Larger, for the status card on the request page. Rows use the compact line. */
  prominent?: boolean;
}) {
  const { colors } = useAppTheme();
  const step = nextStep(status, viewer, lastMessageRole, visit);
  if (!step) return null;

  const tone = step.owner === 'done'
    ? { fg: colors.success, bg: colors.successBg }
    : step.owner === 'viewer'
      // A student's turn holds the request up, so it reads as urgent; a staff turn is routine work.
      ? viewer === 'student' ? { fg: colors.warning, bg: colors.warningBg } : { fg: colors.accent, bg: colors.accentSoft }
      : { fg: colors.textSecondary, bg: colors.muted };

  if (prominent) {
    return (
      <View style={styles.block} accessibilityLabel={`Next step. ${step.label}: ${step.detail}${step.note ? ` ${step.note}` : ''}`} accessible>
        <View style={[styles.badge, { backgroundColor: tone.bg }]}>
          <AcademicIcon name={ICON[step.owner]} size={18} color={tone.fg} />
        </View>
        <View style={styles.blockCopy}>
          <Text style={[styles.blockLabel, { color: step.owner === 'other' ? colors.navy : tone.fg }]}>{step.label}</Text>
          <Text style={[styles.blockDetail, { color: colors.text }]}>{step.detail}</Text>
          {step.note ? <Text style={[styles.blockNote, { color: colors.textSecondary }]}>{step.note}</Text> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.line}>
      <AcademicIcon name={ICON[step.owner]} size={15} color={tone.fg} />
      <Text style={[styles.lineText, { color: colors.textSecondary }]} numberOfLines={2}>
        <Text style={[styles.lineLabel, { color: step.owner === 'other' ? colors.navy : tone.fg }]}>{step.label}:</Text> {step.detail}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  lineText: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  lineLabel: { fontWeight: '600' },
  block: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  blockCopy: { flex: 1, minWidth: 0, gap: 2 },
  blockLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 24, fontWeight: '600' },
  blockDetail: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 23 },
  blockNote: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, marginTop: 2 },
});
