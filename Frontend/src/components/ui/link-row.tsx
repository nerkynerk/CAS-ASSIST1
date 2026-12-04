import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, rowFeedback, type AcademicIconName } from '@/components/ui/academic-ui';
import { Fonts, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/** A list row that opens another screen: what it is, and one line on what it is for. */
export function LinkRow({ icon, label, caption, onPress }: {
  icon: AcademicIconName;
  label: string;
  caption: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.row, rowFeedback(colors, state)]}>
      <AcademicIcon name={icon} size={22} color={colors.accent} />
      <View style={styles.copy}>
        <Text style={[styles.label, { color: colors.navy }]}>{label}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{caption}</Text>
      </View>
      <AcademicIcon name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 18, paddingVertical: 14, minHeight: 64 },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  caption: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
