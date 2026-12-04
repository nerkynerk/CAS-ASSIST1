import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, INTERACTIVE_TRANSITION, Notice, formatCategory } from '@/components/ui/academic-ui';
import { ChoiceCards } from '@/components/ui/choice';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** A request type from `advising_categories`, the list the database accepts. */
export interface TicketCategory {
  code: string;
  label: string;
  description: string;
}

export type CategorySuggestion = { code: string; label: string; explanation: string; uncertain: boolean };

// The classifier's topics map onto existing request types.
const SUGGESTED_CATEGORY: Record<string, string> = {
  academic_advising: 'academic_advising',
  schedule_concern: 'schedule_concern',
  classroom_updates: 'classroom_updates',
  document_inquiry: 'document_request',
  department_information: 'department_information',
  human_review: 'others',
};

let cache: Promise<TicketCategory[]> | null = null;

async function loadCategories(): Promise<TicketCategory[]> {
  const { data, error } = await supabase
    .from('advising_categories')
    .select('code, label, description')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data as TicketCategory[] | null) ?? [];
}

/** Active request types, loaded once per session. */
export function useTicketCategories() {
  const [categories, setCategories] = useState<TicketCategory[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    cache ??= loadCategories();
    try {
      setCategories(await cache);
      setError(null);
    } catch (cause) {
      cache = null;
      setError(describeError(cause, 'Request types could not be loaded. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const labelOf = useCallback(
    (code: string | null | undefined) => categories.find(category => category.code === code)?.label ?? formatCategory(code),
    [categories],
  );

  return { categories, error, loading, reload: load, labelOf };
}

export function readCategorySuggestion(data: unknown, labelOf: (code: string) => string): CategorySuggestion {
  if (!data || typeof data !== 'object' || !('category' in data) || typeof data.category !== 'string'
    || !Object.prototype.hasOwnProperty.call(SUGGESTED_CATEGORY, data.category)
    || !('explanation' in data) || typeof data.explanation !== 'string'
    || !('signal' in data) || data.signal !== (data.category === 'human_review' ? 'uncertain' : 'tentative')) {
    throw new Error('Unrecognized category suggestion.');
  }
  const code = SUGGESTED_CATEGORY[data.category]!;
  return { code, label: labelOf(code), explanation: data.explanation, uncertain: data.signal === 'uncertain' };
}

export function TicketCategoryPicker({ value, onChange, disabled, detailed = false }: {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
  /** Shows each type with what it is for, instead of chips with only the chosen one explained. */
  detailed?: boolean;
}) {
  const { colors } = useAppTheme();
  const { categories, error, loading, reload } = useTicketCategories();
  const selected = categories.find(category => category.code === value);

  if (loading) return <SkeletonBlock label="Loading request types" lines={2} />;
  if (error) return <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void reload(); } }} />;

  if (detailed) {
    return (
      <ChoiceCards
        label="Request type"
        options={categories.map(category => ({ value: category.code, label: category.label, description: category.description }))}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Request type">
        {categories.map(category => {
          const active = value === category.code;
          return (
            <Pressable
              key={category.code}
              accessibilityRole="radio"
              aria-checked={active}
              accessibilityHint={category.description}
              onPress={() => onChange(category.code)}
              disabled={disabled}
              style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                styles.chip,
                INTERACTIVE_TRANSITION,
                { backgroundColor: active ? colors.primary : state.hovered ? colors.surfaceMuted : colors.surface, borderColor: active ? colors.primary : colors.borderStrong },
                state.pressed && styles.pressed,
              ]}>
              {active ? <AcademicIcon name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={14} color={colors.onPrimary} /> : null}
              <Text style={[styles.label, { color: active ? colors.onPrimary : colors.text }]}>{category.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {selected?.description ? (
        <Text style={[styles.description, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">{selected.description}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 15, minHeight: 40, borderRadius: Radius.pill, borderWidth: 1 },
  pressed: { transform: [{ scale: 0.985 }] },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  description: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
