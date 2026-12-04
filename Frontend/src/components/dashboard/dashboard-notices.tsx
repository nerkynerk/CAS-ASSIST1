import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, SectionHeader, SurfaceCard, heading, rowFeedback } from '@/components/ui/academic-ui';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, ReadableWidth, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { useMyAcknowledgements } from '@/components/announcements/acknowledgement';
import { supabase } from '@/lib/supabase';
import { formatShortDate } from '@/lib/tickets';

export interface DashboardNotice {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  publish_at: string | null;
  created_at: string;
  requires_acknowledgement?: boolean;
}

const NOTICES_ROUTE = '/explore?show=announcements' as Href;

/** The three newest published notices, pinned first. Row-level security hides expired and off-audience notices. */
export function fetchDashboardNotices() {
  return supabase
    .from('announcements')
    .select('id, title, body, pinned, publish_at, created_at, requires_acknowledgement')
    .eq('state', 'published')
    .order('pinned', { ascending: false })
    .order('publish_at', { ascending: false })
    .limit(3);
}

/** Official CAS notices, shown first on the student and faculty dashboards. The first one leads. */
export function DashboardNotices({ notices, loading, failed }: { notices: DashboardNotice[]; loading: boolean; failed: boolean }) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;
  const { acknowledged } = useMyAcknowledgements(notices.filter(notice => notice.requires_acknowledgement).map(notice => notice.id));
  const router = useRouter();
  const open = () => router.navigate(NOTICES_ROUTE);
  const [lead, ...rest] = notices;
  const needsReading = (notice: DashboardNotice) => Boolean(notice.requires_acknowledgement) && !acknowledged.has(notice.id);

  return (
    <View style={styles.stack}>
      <SectionHeader title="Official notices" action="See all" onAction={open} />
      {loading ? (
        <SurfaceCard style={styles.card}><SkeletonRows rows={2} label="Loading official notices" /></SurfaceCard>
      ) : !lead ? (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>
          {failed ? 'Notices could not be loaded.' : 'No current notices from the CAS office.'}
        </Text>
      ) : (
        <SurfaceCard style={[styles.card, wide && styles.cardWide]}>
          <Pressable
            onPress={open}
            accessibilityRole="link"
            style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.lead, wide && rest.length > 0 && styles.leadWide, rowFeedback(colors, state)]}>
            <Text {...heading(3)} style={[styles.leadTitle, { color: colors.navy }]} numberOfLines={3}>{lead.title}</Text>
            <Text style={[styles.leadBody, { color: colors.textSecondary }]} numberOfLines={3}>{excerpt(lead.body)}</Text>
            <NoticeMeta notice={lead} unread={needsReading(lead)} />
          </Pressable>
          {rest.length ? (
            <View style={[wide ? styles.restWide : null, wide ? { borderLeftColor: colors.border } : null]}>
              {rest.map((notice, index) => (
                <Pressable
                  key={notice.id}
                  onPress={open}
                  accessibilityRole="link"
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                    styles.row,
                    wide && styles.rowWide,
                    (index > 0 || !wide) && { borderTopWidth: 1, borderTopColor: colors.border },
                    rowFeedback(colors, state),
                  ]}>
                  <Text {...heading(3)} style={[styles.title, { color: colors.navy }]} numberOfLines={2}>{notice.title}</Text>
                  <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={wide ? 1 : 2}>{excerpt(notice.body)}</Text>
                  <NoticeMeta notice={notice} unread={needsReading(notice)} />
                </Pressable>
              ))}
            </View>
          ) : null}
        </SurfaceCard>
      )}
    </View>
  );
}

/** The notice as running text: line breaks would use up the few lines an excerpt has. */
function excerpt(body: string) {
  return body.replace(/\s+/g, ' ').trim();
}

function NoticeMeta({ notice, unread }: { notice: DashboardNotice; unread: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.meta}>
      {notice.pinned ? (
        <View style={styles.pinned}>
          <AcademicIcon name={{ ios: 'pin', android: 'push_pin', web: 'push_pin' }} size={14} color={colors.textSecondary} />
          <Text style={[styles.date, { color: colors.textSecondary }]}>Pinned</Text>
        </View>
      ) : null}
      <Text style={[styles.date, { color: colors.textSecondary }]}>{formatShortDate(notice.publish_at ?? notice.created_at)}</Text>
      {unread ? <Text style={[styles.confirm, { color: colors.warning }]}>Open to confirm you read this</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  card: { padding: 0 },
  cardWide: { flexDirection: 'row', alignItems: 'stretch' },
  lead: { paddingHorizontal: 20, paddingVertical: 18, gap: 8, minWidth: 0 },
  leadWide: { flex: 1.35, paddingHorizontal: 24, paddingVertical: 22 },
  leadTitle: { fontFamily: Fonts.display, fontSize: 22, lineHeight: 28, fontWeight: '600', letterSpacing: -0.4 },
  leadBody: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23, maxWidth: ReadableWidth },
  restWide: { flex: 1, minWidth: 0, borderLeftWidth: 1 },
  row: { paddingHorizontal: 20, paddingVertical: 14, gap: 3, minWidth: 0 },
  rowWide: { flexGrow: 1, justifyContent: 'center' },
  title: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  body: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2, marginTop: 2 },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  date: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  confirm: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
});
