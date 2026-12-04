import { View } from 'react-native';

import { TextField } from './academic-ui';

export interface DateTimeFieldProps {
  label: string;
  /** "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm", local time. */
  value: string;
  onChange: (value: string) => void;
  mode?: 'datetime' | 'date';
  hint?: string;
  error?: string;
  min?: string;
  disabled?: boolean;
}

/** Native fallback: a validated text field using the same value format as the web picker. */
export default function DateTimeField({ label, value, onChange, mode = 'datetime', hint, error, disabled }: DateTimeFieldProps) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 200, minWidth: 0 }}>
      <TextField
        label={label}
        value={value.replace('T', ' ')}
        onChangeText={text => onChange(text.replace(' ', 'T'))}
        placeholder={mode === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:MM'}
        autoCapitalize="none"
        editable={!disabled}
        hint={hint ?? (mode === 'date' ? 'Format: 2026-12-01' : 'Format: 2026-12-01 13:30')}
        error={error}
      />
    </View>
  );
}
