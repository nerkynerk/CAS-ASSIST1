import { StyleSheet, Text, View } from 'react-native';

import { Fonts, Radius, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** A date as it reads on a desk calendar: the month over the day. */
export function DateBlock({ iso }: { iso: string }) {
  const { colors } = useAppTheme();
  const date = new Date(iso);
  return (
    <View style={[styles.block, { borderColor: colors.border }]}>
      <Text style={[styles.month, { color: colors.accent }]}>{date.toLocaleDateString('en-PH', { month: 'short' })}</Text>
      <Text style={[styles.day, { color: colors.navy }]}>{date.getDate()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { width: 48, borderWidth: 1, borderRadius: Radius.control, alignItems: 'center', paddingVertical: 4, flexShrink: 0 },
  month: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17, fontWeight: '600' },
  day: { fontFamily: Fonts.display, fontSize: 20, lineHeight: 24, fontWeight: '600', fontVariant: ['lining-nums'] },
});
