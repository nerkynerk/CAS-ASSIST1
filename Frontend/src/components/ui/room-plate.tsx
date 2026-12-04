import { StyleSheet, Text, View } from 'react-native';

import { AcademicIcon } from '@/components/ui/academic-ui';
import { Fonts, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

type Tone = 'plain' | 'moved' | 'former';

/**
 * A room number set like the plate on its door. `moved` is where to go now; `former` is the usual room,
 * struck through. A label or badge always says which is which, so color is never the only cue.
 */
export function RoomPlate({ room, tone = 'plain', size = 'md', label }: {
  room: string;
  tone?: Tone;
  size?: 'md' | 'lg';
  label?: string;
}) {
  const { colors } = useAppTheme();
  const palette = {
    plain: { fill: colors.surface, edge: colors.borderStrong, text: colors.navy },
    moved: { fill: colors.mint, edge: colors.accent, text: colors.navy },
    former: { fill: 'transparent', edge: colors.border, text: colors.textSecondary },
  }[tone];
  return (
    <View style={styles.wrap}>
      {label ? <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text> : null}
      <View style={[styles.plate, size === 'lg' && styles.plateLarge, { backgroundColor: palette.fill, borderColor: palette.edge }]}>
        <Text
          numberOfLines={1}
          style={[styles.room, size === 'lg' && styles.roomLarge, tone === 'former' && styles.roomFormer, { color: palette.text }]}>
          {room}
        </Text>
      </View>
    </View>
  );
}

/** The usual room and the new one, read left to right. */
export function RoomMove({ from, to, upcoming = false, size = 'lg', fromLabel = 'Usual room' }: {
  from: string;
  to: string;
  upcoming?: boolean;
  size?: 'md' | 'lg';
  fromLabel?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.move}>
      <RoomPlate room={from} tone="former" size={size} label={fromLabel} />
      <View aria-hidden style={[styles.arrow, size === 'md' && styles.arrowMedium]}>
        <AcademicIcon name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={18} color={colors.textTertiary} />
      </View>
      <RoomPlate room={to} tone="moved" size={size} label={upcoming ? 'Will meet in' : 'Meets in'} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, alignItems: 'flex-start', minWidth: 0 },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17, fontWeight: '500' },
  plate: { minHeight: 34, maxWidth: '100%', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1.5, justifyContent: 'center' },
  plateLarge: { minHeight: 44, paddingHorizontal: 14, borderRadius: 10 },
  room: { fontFamily: Fonts.display, fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.1, fontVariant: ['lining-nums', 'tabular-nums'] },
  roomLarge: { fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  roomFormer: { fontWeight: '500', textDecorationLine: 'line-through' },
  move: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' },
  arrow: { height: 44, justifyContent: 'center' },
  arrowMedium: { height: 34 },
});
