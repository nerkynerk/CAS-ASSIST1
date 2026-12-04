import { useState, type CSSProperties } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fieldWell } from '@/components/ui/academic-ui';
import { Fonts, Radius, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

import type { DateTimeFieldProps } from './date-time-field';

export default function DateTimeField({ label, value, onChange, mode = 'datetime', hint, error, min, disabled }: DateTimeFieldProps) {
  const { colors, resolvedTheme } = useAppTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.group}>
      <Text style={[styles.label, { color: colors.navy }]}>{label}</Text>
      <input
        type={mode === 'date' ? 'date' : 'datetime-local'}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        value={value}
        min={min}
        disabled={disabled}
        onChange={event => onChange(event.currentTarget.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          ...(fieldWell(colors, focused, Boolean(error)) as CSSProperties),
          minHeight: 46,
          borderRadius: Radius.control,
          borderWidth: 1,
          borderStyle: 'solid',
          padding: '0 12px',
          outline: 'none',
          color: colors.text,
          fontFamily: 'var(--font-sans)',
          fontSize: 16,
          colorScheme: resolvedTheme,
          opacity: disabled ? 0.6 : 1,
        }}
      />
      {error || hint ? (
        <Text style={[styles.hint, { color: error ? colors.error : colors.textSecondary }]}>{error ?? hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 6, flexGrow: 1, flexBasis: 200, minWidth: 0 },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  hint: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
});
