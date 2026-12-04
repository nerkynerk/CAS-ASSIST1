import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Fonts, Radius, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { supabase } from '@/lib/supabase';

type OfficeStatusReading = {
  state: 'open' | 'break' | 'closed';
  until?: string;
  next_open?: string | null;
  holiday?: string | null;
  timezone: string;
};

/** Refresh often enough that "open" turns into "on break" or "closed" while the screen is open. */
const REFRESH_MS = 5 * 60 * 1000;

function time(iso: string, timeZone: string) {
  return new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone });
}

function dayAndTime(iso: string, timeZone: string) {
  const date = new Date(iso);
  const sameDay = date.toLocaleDateString('en-PH', { timeZone }) === new Date().toLocaleDateString('en-PH', { timeZone });
  return sameDay
    ? `today at ${time(iso, timeZone)}`
    : `${date.toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone })}, ${time(iso, timeZone)}`;
}

function describe(status: OfficeStatusReading) {
  const tz = status.timezone;
  if (status.state === 'open') return { title: 'CAS office is open', detail: status.until ? `until ${time(status.until, tz)}` : '' };
  if (status.state === 'break') return { title: 'CAS office is on break', detail: status.until ? `back at ${time(status.until, tz)}` : '' };
  const opens = status.next_open ? `opens ${dayAndTime(status.next_open, tz)}` : 'check the academic calendar for the next office day';
  return { title: status.holiday ? `CAS office is closed today: ${status.holiday}` : 'CAS office is closed', detail: opens };
}

/**
 * Whether the CAS office is open now, from the configured office hours and holidays in the academic
 * calendar (get_office_status). One quiet line under a page title; nothing if it cannot be loaded.
 */
export function OfficeStatus() {
  const { colors } = useAppTheme();
  const [status, setStatus] = useState<OfficeStatusReading | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_office_status');
    setStatus(error ? null : (data as OfficeStatusReading | null));
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { void load(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!status) return null;
  const { title, detail } = describe(status);
  const dot = status.state === 'open' ? colors.success : status.state === 'break' ? colors.warning : colors.textTertiary;

  return (
    <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={[styles.text, { color: colors.textSecondary }]}>
        <Text style={[styles.title, { color: colors.navy }]}>{title}</Text>
        {detail ? `, ${detail}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', maxWidth: '100%', minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderRadius: Radius.control, paddingHorizontal: 12, paddingVertical: 6, marginTop: 2 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  text: { flexShrink: 1, fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  title: { fontWeight: '600' },
});
