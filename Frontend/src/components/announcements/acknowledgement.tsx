import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AcademicIcon, ActionButton } from '@/components/ui/academic-ui';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Which of these notices the signed-in person has already confirmed (row-level security: own rows only). */
export function useMyAcknowledgements(announcementIds: string[]) {
  const [acknowledged, setAcknowledged] = useState<Set<string>>(new Set());
  const key = announcementIds.join(',');

  const reload = useCallback(async () => {
    const ids = key ? key.split(',') : [];
    if (ids.length === 0) { setAcknowledged(new Set()); return; }
    const { data } = await supabase.from('announcement_acknowledgements').select('announcement_id').in('announcement_id', ids);
    setAcknowledged(new Set(((data as { announcement_id: string }[] | null) ?? []).map(row => row.announcement_id)));
  }, [key]);

  useEffect(() => { void reload(); }, [reload]);
  return { acknowledged, markAcknowledged: (id: string) => setAcknowledged(current => new Set(current).add(id)) };
}

/** "Got it" for a notice that requires acknowledgement; afterwards a quiet confirmation. */
export function AcknowledgeNotice({ announcementId, acknowledged, onAcknowledged }: {
  announcementId: string;
  acknowledged: boolean;
  onAcknowledged: () => void;
}) {
  const { colors } = useAppTheme();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (acknowledged) {
    return (
      <View style={styles.row}>
        <AcademicIcon name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }} size={16} color={colors.success} />
        <Text style={[styles.text, { color: colors.success }]} accessibilityLiveRegion="polite">You confirmed you read this.</Text>
      </View>
    );
  }

  async function acknowledge() {
    setSaving(true);
    setError(null);
    const { error: rpcError } = await supabase.rpc('acknowledge_announcement', { p_announcement_id: announcementId });
    setSaving(false);
    if (rpcError) { setError(describeError(rpcError, 'Your confirmation was not saved. Try again.')); return; }
    onAcknowledged();
  }

  return (
    <View style={[styles.ask, { backgroundColor: colors.warningBg }]}>
      <View style={styles.askRow}>
        <Text style={[styles.text, styles.askText, { color: colors.navy }]}>CAS asks you to confirm you have read this notice.</Text>
        <ActionButton label="Got it" size="sm" onPress={() => { void acknowledge(); }} loading={saving} />
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={[styles.text, { color: colors.error }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { gap: Spacing.two, borderRadius: Radius.control, paddingVertical: 10, paddingLeft: 16, paddingRight: 10 },
  askRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: Spacing.three, rowGap: Spacing.two },
  askText: { flexGrow: 1, flexShrink: 1, flexBasis: 220 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
});
