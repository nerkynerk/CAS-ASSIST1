import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, KeyValueRow, Notice, StatusBadge, SurfaceCard, TextField, heading } from '@/components/ui/academic-ui';
import { CheckChips } from '@/components/ui/choice';
import { Disclosure } from '@/components/ui/disclosure';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { ENROLLMENT_STATUS_LABEL } from '@/lib/registry';
import { supabase } from '@/lib/supabase';
import { formatShortDate } from '@/lib/tickets';

interface RegistrarRecord {
  student_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  institutional_email: string;
  enrollment: { program_code: string; program_name: string; year_level: number; block_code: string | null; enrollment_status: string; term: string } | null;
  correction: { status: 'open' | 'resolved' | 'dismissed'; fields: string[]; created_at: string; resolution: string | null; resolved_at: string | null } | null;
}

const FIELDS = [
  { value: 'name', label: 'Name' },
  { value: 'student_number', label: 'Student number' },
  { value: 'email', label: 'Email' },
  { value: 'program', label: 'Program' },
  { value: 'year_level', label: 'Year level' },
  { value: 'block', label: 'Block' },
  { value: 'enrollment_status', label: 'Enrollment status' },
] as const;
type CorrectionField = (typeof FIELDS)[number]['value'];

/**
 * The registrar's details for this student (section 12.1). They cannot be edited
 * here; a student who finds a mistake reports it and the CAS office follows up
 * with the Registrar.
 */
export function RegistrarRecordCard() {
  const { colors } = useAppTheme();
  const [record, setRecord] = useState<RegistrarRecord | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [fields, setFields] = useState<CorrectionField[]>([]);
  const [details, setDetails] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc('my_registry_record');
    if (rpcError) { setError(describeError(rpcError, 'Your registrar details could not be loaded.')); return; }
    setError(null);
    setRecord((data as RegistrarRecord | null) ?? null);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function send() {
    if (!fields.length) { setFormError('Choose what is wrong.'); return; }
    if (details.trim().length < 10) { setFormError('Describe the mistake in at least 10 characters.'); return; }
    setSending(true);
    setFormError(null);
    const { error: rpcError } = await supabase.rpc('report_registry_correction', { p_fields: fields, p_details: details.trim() });
    setSending(false);
    if (rpcError) { setFormError(describeError(rpcError, 'Your report could not be sent. Try again.')); return; }
    setReporting(false);
    setFields([]);
    setDetails('');
    await load();
  }

  if (record === undefined && !error) return null;
  if (error) return <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void load(); } }} />;
  if (!record) return null;

  const enrollment = record.enrollment;
  const correction = record.correction;
  const openReport = correction?.status === 'open';

  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.head}>
        <Text {...heading(2)} style={[styles.title, { color: colors.navy }]}>Registrar record</Text>
        <StatusBadge label="Verified record" tone="success" />
      </View>
      <View>
        <KeyValueRow label="Name" value={[record.first_name, record.middle_name, record.last_name].filter(Boolean).join(' ')} />
        <KeyValueRow label="Student number" value={record.student_number} />
        <KeyValueRow label="Institutional email" value={record.institutional_email} />
        {enrollment ? (
          <>
            <KeyValueRow label="Program" value={`${enrollment.program_name} (${enrollment.program_code})`} />
            <KeyValueRow label="Year and block" value={`Year ${enrollment.year_level}${enrollment.block_code ? `, block ${enrollment.block_code}` : ''}`} />
            <KeyValueRow label={enrollment.term} value={ENROLLMENT_STATUS_LABEL[enrollment.enrollment_status] ?? enrollment.enrollment_status} />
          </>
        ) : (
          <Text style={[styles.text, { color: colors.textSecondary }]}>You are not on the current term&apos;s roster yet.</Text>
        )}
      </View>

      {correction ? (
        <Notice
          tone={openReport ? 'info' : correction.status === 'resolved' ? 'success' : 'warning'}
          title={openReport ? 'Your report is with the CAS office' : correction.status === 'resolved' ? 'Your report was resolved' : 'Your report was reviewed'}
          message={openReport
            ? `Sent ${formatShortDate(correction.created_at)}. You will get a notice when they reply.`
            : correction.resolution ?? ''}
        />
      ) : null}

      <Text style={[styles.text, { color: colors.textSecondary }]}>
        These details come from the Registrar, so you cannot change them here.
      </Text>
      {!reporting && !openReport ? (
        <ActionButton label="Report incorrect information" variant="secondary" size="sm" onPress={() => setReporting(true)} style={styles.start} />
      ) : null}
      <Disclosure open={reporting} gap={Spacing.two}>
        <View style={styles.form}>
          <Text style={[styles.label, { color: colors.navy }]}>What is wrong?</Text>
          <CheckChips
            label="What is wrong"
            options={FIELDS}
            values={fields}
            onToggle={value => setFields(current => (current.includes(value) ? current.filter(item => item !== value) : [...current, value]))}
            disabled={sending}
          />
          <TextField label="What should it say?" value={details} onChangeText={setDetails} multiline editable={!sending}
            hint="For example: my block is 2B, not 2A. Do not include passwords or other private information." />
          {formError ? <Notice tone="error" message={formError} /> : null}
          <View style={styles.buttons}>
            <ActionButton label="Send report" size="sm" onPress={() => { void send(); }} loading={sending} />
            <ActionButton label="Cancel" variant="ghost" size="sm" onPress={() => { setReporting(false); setFormError(null); }} disabled={sending} />
          </View>
        </View>
      </Disclosure>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, flexWrap: 'wrap' },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600' },
  text: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  label: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  form: { gap: 12 },
  buttons: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  start: { alignSelf: 'flex-start' },
});
