import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AcademicIcon, ActionButton, StatusBadge, SurfaceCard, heading } from '@/components/ui/academic-ui';
import { RoomMove } from '@/components/ui/room-plate';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** One room change for a student's class: the doors first, then when and why, then the one thing to do. */
export function RoomSlip({ title, badge, from, to, upcoming = false, when, note, acknowledged, acknowledging, canAcknowledge, onAcknowledge }: {
  title: string;
  badge?: ReactNode;
  from: string;
  to: string;
  upcoming?: boolean;
  when: string;
  note?: string;
  acknowledged: boolean;
  acknowledging: boolean;
  canAcknowledge: boolean;
  onAcknowledge: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <SurfaceCard style={styles.slip}>
      <View style={styles.head}>
        <Text {...heading(3)} style={[styles.title, { color: colors.navy }]}>{title}</Text>
        {badge}
      </View>
      <View style={styles.body}>
        <RoomMove from={from} to={to} upcoming={upcoming} />
        <View style={styles.copy}>
          <Text style={[styles.when, { color: colors.navy }]}>{when}</Text>
          {note ? <Text style={[styles.note, { color: colors.textSecondary }]}>{note}</Text> : null}
        </View>
      </View>
      {acknowledged ? (
        <View style={styles.seen}>
          <AcademicIcon name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={17} color={colors.success} />
          <Text style={[styles.seenText, { color: colors.success }]} accessibilityLiveRegion="polite">You confirmed you have seen this change.</Text>
        </View>
      ) : canAcknowledge ? (
        <ActionButton
          label="I have seen this change"
          accessibilityLabel={`I have seen this change, ${title}`}
          variant="secondary"
          size="sm"
          onPress={onAcknowledge}
          loading={acknowledging}
          style={styles.button}
        />
      ) : <StatusBadge label="Read-only account" tone="warning" />}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  slip: { gap: 12, padding: 20 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: Spacing.two },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.control, lineHeight: 22, fontWeight: '600' },
  body: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: Spacing.four, rowGap: 12 },
  copy: { flexGrow: 1, flexShrink: 1, flexBasis: 220, minWidth: 0, gap: 1, paddingBottom: 2 },
  when: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
  note: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  button: { alignSelf: 'flex-start' },
  seen: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 36 },
  seenText: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
});
