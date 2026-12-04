import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { AcademicIcon, fieldWell } from '@/components/ui/academic-ui';
import { Fonts, Radius, TypeScale } from '@/constants/theme';
import type { UserProfile } from '@/context/auth';
import { useAppTheme } from '@/context/theme';

/** Where the top bar searches: staff look for requests, everyone else for CAS procedures. */
function searchFor(role: UserProfile['role']): { placeholder: string; label: string; href: (text: string) => Href } {
  if (role === 'staff' || role === 'super_admin') {
    return {
      placeholder: 'Search requests or students',
      label: 'Search advising requests by number, student or details',
      href: text => `/admin?tab=tickets&q=${encodeURIComponent(text)}` as Href,
    };
  }
  return {
    placeholder: 'Search CAS procedures',
    label: 'Search CAS procedures and answers',
    href: text => `/faq?q=${encodeURIComponent(text)}` as Href,
  };
}

function isTyping(target: EventTarget | null) {
  const element = target as HTMLElement | null;
  return Boolean(element?.isContentEditable) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element?.tagName ?? '');
}

/** React Native has no search landmark; react-native-web passes it through. */
const SEARCH_LANDMARK = { role: 'search' } as object;

/** The search field in the desktop top bar. Pressing / moves to it from anywhere on the page. */
export function TopSearch({ role }: { role: UserProfile['role'] }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const input = useRef<TextInput>(null);
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const { placeholder, label, href } = searchFor(role);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      event.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', focusSearch);
    return () => document.removeEventListener('keydown', focusSearch);
  }, []);

  function submit() {
    const text = value.trim();
    if (!text) return;
    setValue('');
    input.current?.blur();
    router.navigate(href(text));
  }

  return (
    <View {...SEARCH_LANDMARK} style={[styles.shell, focused ? fieldWell(colors, true) : { backgroundColor: colors.surfaceMuted, borderColor: colors.surfaceMuted }]}>
      <AcademicIcon name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={18} color={focused ? colors.accent : colors.textSecondary} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={setValue}
        onSubmitEditing={submit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={label}
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.input, { color: colors.text }]}
      />
      {focused || value ? null : (
        <View aria-hidden style={[styles.key, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.keyText, { color: colors.textSecondary }]}>/</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flexGrow: 1, flexShrink: 1, flexBasis: 200, maxWidth: 440, minWidth: 0, height: 40, borderRadius: Radius.control, borderWidth: 1, paddingLeft: 14, paddingRight: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, minWidth: 0, height: 38, paddingVertical: 0, fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 20 },
  key: { minWidth: 28, height: 28, borderRadius: Radius.chip, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
});
