import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { AcknowledgeNotice, useMyAcknowledgements } from '@/components/announcements/acknowledgement';
import { RoomSlip } from '@/components/classes/room-slip';
import {
  ARRIVES,
  AcademicIcon,
  ActionButton,
  EmptyState,
  FilterChips,
  ListCard,
  Notice,
  RoleHeroHeader,
  SearchField,
  SectionHeader,
  StatusBadge,
  SurfaceCard,
  formatRelative,
  heading,
} from '@/components/ui/academic-ui';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Screen, screenStyles } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { isUpcoming } from '@/lib/classes';
import { describeError } from '@/lib/errors';
import { audienceSummary } from '@/lib/roles';
import { supabase } from '@/lib/supabase';

interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  priority: string;
  audience_roles: string[];
  publish_at: string;
  expires_at: string | null;
  requires_acknowledgement: boolean;
}

interface RoomChange {
  id: string;
  original_room: string;
  new_room: string;
  subject_code: string | null;
  section_code: string | null;
  reason: string | null;
  effective_at: string;
}

type UpdateFilter = 'all' | 'room' | 'announcements';
type RoomStatusFilter = 'all' | 'pending' | 'acknowledged';
const UPDATE_FILTERS: readonly UpdateFilter[] = ['all', 'room', 'announcements'];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-PH', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function RoomUpdate({
  item,
  acknowledged,
  acknowledging,
  onAcknowledge,
}: {
  item: RoomChange;
  acknowledged: boolean;
  acknowledging: boolean;
  onAcknowledge: () => void;
}) {
  const { profile } = useAuth();
  const upcoming = isUpcoming(item.effective_at);
  return (
    <RoomSlip
      title={[item.subject_code, item.section_code].filter(Boolean).join(' ') || 'Room change'}
      badge={upcoming ? <StatusBadge label="Upcoming" tone="warning" /> : undefined}
      from={item.original_room}
      to={item.new_room}
      upcoming={upcoming}
      when={`${upcoming ? 'Takes effect' : 'Took effect'} ${formatRelative(item.effective_at).toLowerCase()}`}
      note={item.reason ?? undefined}
      acknowledged={acknowledged}
      acknowledging={acknowledging}
      canAcknowledge={Boolean(profile?.hasActiveCasAccess)}
      onAcknowledge={onAcknowledge}
    />
  );
}

/** Long notices open in place; short ones are shown whole, so nothing hides behind a toggle that adds nothing. */
function AnnouncementRow({
  item,
  expanded,
  onToggle,
  acknowledgement,
}: {
  item: Announcement;
  expanded: boolean;
  onToggle: () => void;
  acknowledgement: ReactNode;
}) {
  const { colors } = useAppTheme();
  // Well past four lines at any width, so "Read full announcement" never opens onto nothing.
  const long = item.body.length > 420 || item.body.split('\n').length > 6;
  const clamped = long && !expanded;
  // A blank line would use up one of the four, and can leave the ellipsis alone on its line.
  const body = clamped ? item.body.replace(/\n\s*\n/g, '\n') : item.body;
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <Text {...heading(3)} style={[styles.rowTitle, { color: colors.navy }]}>{item.title}</Text>
        {item.priority === 'urgent' || item.priority === 'high' ? (
          <StatusBadge label={item.priority === 'urgent' ? 'Urgent' : 'Important'} tone={item.priority === 'urgent' ? 'error' : 'warning'} />
        ) : null}
      </View>
      <View style={styles.rowMeta}>
        {item.pinned ? (
          <View style={styles.pinned}>
            <AcademicIcon name={{ ios: 'pin', android: 'push_pin', web: 'push_pin' }} size={14} color={colors.textSecondary} />
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Pinned</Text>
          </View>
        ) : null}
        <Text style={[styles.meta, { color: colors.textSecondary }]}>{formatDate(item.publish_at)}</Text>
        {item.audience_roles.length > 0 ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]}>For {audienceSummary(item.audience_roles)}</Text>
        ) : null}
      </View>
      <Text style={[styles.rowBody, { color: colors.text }]} numberOfLines={clamped ? 4 : undefined}>{body}</Text>
      {long ? (
        <ActionButton
          label={expanded ? 'Show less' : 'Read full announcement'}
          accessibilityLabel={`${expanded ? 'Show less' : 'Read full announcement'}, ${item.title}`}
          variant="ghost"
          size="sm"
          flush
          aria-expanded={expanded}
          onPress={onToggle}
          style={styles.toggle}
        />
      ) : null}
      {acknowledgement}
    </View>
  );
}

export default function UpdatesScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const compact = width < Layout.compactBreakpoint;
  // Both columns keep a readable width only with room to spare.
  const sideBySide = width >= 1160;
  const [filter, setFilter] = useState<UpdateFilter>('all');
  // Services links here with ?show=room or ?show=announcements; the screen stays mounted between visits on web.
  const { show } = useLocalSearchParams<{ show?: string }>();
  useEffect(() => {
    const wanted = UPDATE_FILTERS.find(value => value === show);
    if (wanted) setFilter(wanted);
  }, [show]);
  const [roomStatus, setRoomStatus] = useState<RoomStatusFilter>('all');
  const [announcementSearch, setAnnouncementSearch] = useState('');
  const [announcementSort, setAnnouncementSort] = useState<'newest' | 'oldest'>('newest');
  const [expandedAnnouncementId, setExpandedAnnouncementId] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const { acknowledged, markAcknowledged } = useMyAcknowledgements(announcements.filter(item => item.requires_acknowledgement).map(item => item.id));
  const [roomChanges, setRoomChanges] = useState<RoomChange[]>([]);
  const [acknowledgedIds, setAcknowledgedIds] = useState<Set<string>>(new Set());
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);
  const [liveTag, setLiveTag] = useState(false);

  const fetchRef = useRef<() => Promise<void>>(async () => {});
  const profileId = profile?.id;
  const isStudent = !profile || profile.role === 'student';
  const canCreateAnnouncements = profile?.hasActiveCasAccess
    && (profile.role === 'staff' || profile.role === 'super_admin');

  const fetchAnnouncements = useCallback(async () => {
    setError(null);
    const now = new Date().toISOString();
    const { data, error: dbErr } = await supabase
      .from('announcements')
      .select('id, title, body, pinned, priority, audience_roles, publish_at, expires_at, requires_acknowledgement')
      .eq('state', 'published')
      .or(`expires_at.is.null,expires_at.gt.${now}`)
      .order('pinned', { ascending: false })
      .order('publish_at', { ascending: false });

    if (dbErr) {
      setError(describeError(dbErr, 'Announcements could not be loaded.'));
    } else {
      setAnnouncements(data ?? []);
    }
  }, []);

  const fetchRoomChanges = useCallback(async () => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data, error: dbErr } = await supabase
      .from('spatial_logs')
      .select('id, original_room, new_room, subject_code, section_code, reason, effective_at')
      .gte('effective_at', since)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order('effective_at', { ascending: false })
      .limit(20);

    setRoomError(dbErr ? describeError(dbErr, 'Room changes could not be loaded.') : null);
    if (dbErr) return;
    const changes = (data as unknown as RoomChange[]) ?? [];
    setRoomChanges(changes);

    if (profileId && changes.length > 0) {
      const { data: acks } = await supabase
        .from('spatial_log_acknowledgments')
        .select('spatial_log_id')
        .in('spatial_log_id', changes.map(change => change.id))
        .eq('student_id', profileId);
      setAcknowledgedIds(new Set((acks ?? []).map((ack: { spatial_log_id: string }) => ack.spatial_log_id)));
    }
  }, [profileId]);

  const fetchAll = useCallback(async () => {
    await Promise.all([fetchAnnouncements(), isStudent ? fetchRoomChanges() : Promise.resolve()]);
  }, [fetchAnnouncements, fetchRoomChanges, isStudent]);

  const load = useCallback(async () => {
    setLoading(true);
    await fetchAll();
    setLoading(false);
  }, [fetchAll]);

  async function onRefresh() {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }

  async function handleAcknowledge(id: string) {
    if (!profile?.id || !profile.hasActiveCasAccess || acknowledgingId) return;
    setAckError(null);
    setAcknowledgingId(id);
    const { error: rpcError } = await supabase.rpc('acknowledge_room_change', {
      p_spatial_log_id: id,
    });
    if (!rpcError) {
      setAcknowledgedIds(prev => new Set([...prev, id]));
    } else {
      setAckError('We could not record that acknowledgement. Please try again.');
    }
    setAcknowledgingId(null);
  }

  useEffect(() => {
    fetchRef.current = fetchAll;
  }, [fetchAll]);

  useEffect(() => {
    void load();

    const announcementsChannel = supabase
      .channel('announcements-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'announcements' },
        () => {
          setLiveTag(true);
          fetchRef.current();
          setTimeout(() => setLiveTag(false), 3000);
        },
      )
      .subscribe();

    const roomChannel = supabase
      .channel('updates-room-changes-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'spatial_logs' },
        () => {
          setLiveTag(true);
          fetchRef.current();
          setTimeout(() => setLiveTag(false), 3000);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(announcementsChannel);
      supabase.removeChannel(roomChannel);
    };
  }, [isStudent, load]);

  const showRoom = isStudent && (filter === 'all' || filter === 'room');
  const showAnnouncements = !isStudent || filter === 'all' || filter === 'announcements';
  // The finer filter belongs to the Room changes view; the overview always shows them all.
  const appliedRoomStatus = filter === 'room' ? roomStatus : 'all';
  const visibleRoomChanges = useMemo(() => roomChanges.filter(change => {
    const acknowledged = acknowledgedIds.has(change.id);
    return appliedRoomStatus === 'all' || (appliedRoomStatus === 'acknowledged' ? acknowledged : !acknowledged);
  }), [acknowledgedIds, appliedRoomStatus, roomChanges]);
  const visibleAnnouncements = useMemo(() => {
    const query = announcementSearch.trim().toLowerCase();
    return announcements
      .filter(item => !query || `${item.title} ${item.body} ${item.audience_roles.join(' ')}`.toLowerCase().includes(query))
      .sort((left, right) => {
        const pinnedOrder = Number(right.pinned) - Number(left.pinned);
        if (pinnedOrder !== 0) return pinnedOrder;
        const direction = announcementSort === 'newest' ? -1 : 1;
        return direction * (new Date(left.publish_at).getTime() - new Date(right.publish_at).getTime());
      });
  }, [announcementSearch, announcementSort, announcements]);
  const pendingRoomCount = roomChanges.filter(change => !acknowledgedIds.has(change.id)).length;
  // A count is shown only for what actually loaded.
  const roomsKnown = !loading && !(roomError && roomChanges.length === 0);
  const announcementsKnown = !loading && !(error && announcements.length === 0);
  const filters: { value: UpdateFilter; label: string; count?: number }[] = [
    { value: 'all', label: 'All', count: roomsKnown && announcementsKnown ? roomChanges.length + announcements.length : undefined },
    { value: 'room', label: 'Room changes', count: roomsKnown ? roomChanges.length : undefined },
    { value: 'announcements', label: 'Announcements', count: announcementsKnown ? announcements.length : undefined },
  ];
  const roomFilters: { value: RoomStatusFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: roomChanges.length },
    { value: 'pending', label: 'Awaiting acknowledgement', count: pendingRoomCount },
    { value: 'acknowledged', label: 'Acknowledged', count: roomChanges.length - pendingRoomCount },
  ];

  const roomSection = showRoom ? (
    <View style={[screenStyles.section, sideBySide && showAnnouncements && styles.roomColumn]}>
      <SectionHeader
        title="Room changes"
        description="For your enrolled classes, from the last 24 hours."
        badge={pendingRoomCount ? `${pendingRoomCount} to acknowledge` : undefined}
      />
      {filter === 'room' && roomChanges.length > 0 ? (
        <FilterChips label="Filter room changes" options={roomFilters} value={roomStatus} onChange={setRoomStatus} />
      ) : null}
      {loading ? (
        <SurfaceCard style={styles.listCard}><SkeletonRows rows={2} label="Loading room changes" /></SurfaceCard>
      ) : visibleRoomChanges.length > 0 ? visibleRoomChanges.map(change => (
        <RoomUpdate
          key={change.id}
          item={change}
          acknowledged={acknowledgedIds.has(change.id)}
          acknowledging={acknowledgingId === change.id}
          onAcknowledge={() => handleAcknowledge(change.id)}
        />
      )) : roomError ? (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>Room changes are unavailable right now.</Text>
      ) : roomChanges.length > 0 ? (
        <EmptyState title="No matching room changes" message="Try another acknowledgement filter." icon={{ ios: 'location', android: 'location_on', web: 'location_on' }} />
      ) : (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>No room changes in the last 24 hours.</Text>
      )}
    </View>
  ) : null;

  const announcementSection = showAnnouncements ? (
    <View style={[screenStyles.section, styles.announcementColumn]}>
      <SectionHeader title="Announcements" description="Pinned notices stay at the top." />
      {announcements.length > 1 ? (
        <View style={styles.toolbar}>
          <SearchField
            value={announcementSearch}
            onChangeText={setAnnouncementSearch}
            placeholder="Search announcements"
            label="Search announcements"
            style={styles.search}
          />
          <ActionButton
            label={announcementSort === 'newest' ? 'Show oldest first' : 'Show newest first'}
            variant="ghost"
            size="sm"
            flush={compact}
            onPress={() => setAnnouncementSort(current => (current === 'newest' ? 'oldest' : 'newest'))}
          />
        </View>
      ) : null}
      {loading ? (
        <SurfaceCard style={styles.listCard}><SkeletonRows rows={3} label="Loading announcements" /></SurfaceCard>
      ) : visibleAnnouncements.length > 0 ? (
        <ListCard>
          {visibleAnnouncements.map(item => (
            <AnnouncementRow
              key={item.id}
              item={item}
              expanded={expandedAnnouncementId === item.id}
              onToggle={() => setExpandedAnnouncementId(current => current === item.id ? null : item.id)}
              acknowledgement={item.requires_acknowledgement && profile?.role && item.audience_roles.includes(profile.role) ? (
                <AcknowledgeNotice
                  announcementId={item.id}
                  acknowledged={acknowledged.has(item.id)}
                  onAcknowledged={() => markAcknowledged(item.id)}
                />
              ) : null}
            />
          ))}
        </ListCard>
      ) : error ? (
        <Text style={[styles.quiet, { color: colors.textSecondary }]}>Announcements are unavailable right now.</Text>
      ) : announcements.length === 0 ? (
        <EmptyState title="No announcements" message="Official CAS academic updates will appear here." icon={{ ios: 'megaphone', android: 'campaign', web: 'campaign' }} />
      ) : (
        <EmptyState
          title="No matching announcements"
          message="Try a different word, or clear the search."
          icon={{ ios: 'megaphone', android: 'campaign', web: 'campaign' }}
          action={{ label: 'Clear search', onPress: () => setAnnouncementSearch('') }}
        />
      )}
    </View>
  ) : null;

  return (
    <Screen>
      <KeyboardScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        contentContainerStyle={screenStyles.scroll}>
        <View>
          <RoleHeroHeader
            title="Updates"
            subtitle={isStudent ? 'Room changes for your classes and official notices from the CAS office.' : 'Official notices from the CAS office.'}
            right={canCreateAnnouncements ? (
              <ActionButton
                label="Create announcement"
                icon={{ ios: 'plus', android: 'add', web: 'add' }}
                onPress={() => router.navigate({ pathname: '/admin', params: { tab: 'announce' } })}
              />
            ) : undefined}
          />
          {/* Outside the flow, so news arriving does not push the page down and back. */}
          <View accessibilityLiveRegion="polite" style={styles.live}>
            {liveTag ? <View style={styles.arrives}><StatusBadge label="Updated just now" tone="success" /></View> : null}
          </View>
        </View>

        {isStudent ? <FilterChips label="Show updates" options={filters} value={filter} onChange={setFilter} /> : null}

        {error || (showRoom && roomError) ? (
          <Notice tone="error" message={[...new Set([error, showRoom ? roomError : null])].filter(Boolean).join(' ')} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} />
        ) : null}
        {ackError ? <Notice tone="error" message={ackError} /> : null}

        {/* Room changes are read first. Beside the notices on desktop, they sit in the right column. */}
        <View style={sideBySide && roomSection && announcementSection ? styles.columns : styles.stack}>
          {roomSection}
          {announcementSection}
        </View>
      </KeyboardScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  arrives: ARRIVES,
  live: { position: 'absolute', top: Spacing.two, right: 0 },
  stack: { gap: Spacing.four },
  columns: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: Spacing.four },
  roomColumn: { width: 372, flexShrink: 0 },
  announcementColumn: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  listCard: { padding: 0 },
  quiet: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  search: { flexGrow: 1, flexShrink: 1, flexBasis: 240 },
  row: { paddingHorizontal: 20, paddingVertical: 18, gap: 8 },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', columnGap: Spacing.three, rowGap: 6, flexWrap: 'wrap' },
  rowTitle: { flexGrow: 1, flexShrink: 1, flexBasis: 220, fontFamily: Fonts.display, fontSize: 19, lineHeight: 26, fontWeight: '600', letterSpacing: -0.3 },
  rowMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2, marginTop: -4 },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  rowBody: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 24, maxWidth: ReadableWidth },
  toggle: { alignSelf: 'flex-start' },
});
