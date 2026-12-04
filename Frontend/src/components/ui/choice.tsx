import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION, rowFeedback } from '@/components/ui/academic-ui';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

type Interaction = PressableStateCallbackType & { hovered?: boolean };

const CHECK = { ios: 'checkmark', android: 'check', web: 'check' } as const;

/** One choice among options that need a line of explanation each. Use FilterChips when the label is enough. */
export function ChoiceCards<T extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: readonly { value: T; label: string; description?: string }[];
  value: T | '';
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map(option => {
        const active = value === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            aria-checked={active}
            onPress={() => onChange(option.value)}
            disabled={disabled}
            style={(state: Interaction) => [
              styles.option,
              INTERACTIVE_TRANSITION,
              { backgroundColor: active ? colors.accentSoft : state.hovered ? colors.surfaceMuted : colors.surface, borderColor: active ? colors.accent : colors.border },
              state.pressed && styles.pressed,
            ]}>
            <View style={[styles.radio, INTERACTIVE_TRANSITION, { borderColor: active ? colors.accent : colors.borderStrong, backgroundColor: active ? colors.accent : 'transparent' }]}>
              {active ? <AcademicIcon name={CHECK} size={13} color={colors.surface} /> : null}
            </View>
            <View style={styles.copy}>
              <Text style={[styles.label, { color: colors.navy }]}>{option.label}</Text>
              {option.description ? <Text style={[styles.description, { color: colors.textSecondary }]}>{option.description}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Several choices at once, each a short label. */
export function CheckChips<T extends string>({ label, options, values, onToggle, disabled }: {
  label: string;
  options: readonly { value: T; label: string }[];
  values: readonly T[];
  onToggle: (value: T) => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View role="group" aria-label={label} style={styles.grid}>
      {options.map(option => {
        const checked = values.includes(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole="checkbox"
            aria-checked={checked}
            onPress={() => onToggle(option.value)}
            disabled={disabled}
            style={(state: Interaction) => [
              styles.chip,
              INTERACTIVE_TRANSITION,
              { borderColor: checked ? colors.accent : colors.borderStrong, backgroundColor: checked ? colors.accentSoft : state.hovered ? colors.surfaceMuted : colors.surface },
              disabled && styles.disabled,
            ]}>
            <View style={[styles.chipBox, INTERACTIVE_TRANSITION, { borderColor: checked ? colors.accent : colors.borderStrong, backgroundColor: checked ? colors.accent : 'transparent' }]}>
              {checked ? <AcademicIcon name={CHECK} size={13} color={colors.surface} /> : null}
            </View>
            <Text style={[styles.chipText, { color: colors.navy }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A list row that can be selected together with others. */
export function CheckRow({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={checked}
      onPress={onToggle}
      style={(state: Interaction) => [styles.row, rowFeedback(colors, state), checked && { backgroundColor: colors.accentSoft }]}>
      <CheckBox checked={checked} />
      <View style={styles.copy}>{children}</View>
    </Pressable>
  );
}

function CheckBox({ checked }: { checked: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.box, INTERACTIVE_TRANSITION, { borderColor: checked ? colors.accent : colors.borderStrong, backgroundColor: checked ? colors.accent : colors.field }]}>
      {checked ? <AcademicIcon name={CHECK} size={14} color={colors.surface} /> : null}
    </View>
  );
}

/** A yes or no setting in a form. The hint says what turning it on does. */
export function CheckField({ label, hint, checked, onChange, disabled }: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={hint ? `${label}. ${hint}` : label}
      aria-checked={checked}
      onPress={() => onChange(!checked)}
      disabled={disabled}
      style={(state: Interaction) => [styles.check, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.surfaceMuted }, disabled && styles.disabled]}>
      <CheckBox checked={checked} />
      <View style={styles.copy}>
        <Text style={[styles.checkLabel, { color: colors.navy }]}>{label}</Text>
        {hint ? <Text style={[styles.description, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  option: { flexGrow: 1, flexShrink: 1, flexBasis: 260, flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: Radius.control, borderWidth: 1 },
  pressed: { transform: [{ scale: 0.985 }] },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  description: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: Radius.control, paddingHorizontal: 12, minHeight: 44 },
  chipBox: { width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 20, paddingVertical: 12 },
  check: { minHeight: 44, flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginHorizontal: -10, padding: 10, borderRadius: Radius.control },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '500' },
  disabled: { opacity: 0.55 },
});
