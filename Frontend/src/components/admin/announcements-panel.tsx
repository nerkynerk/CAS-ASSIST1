import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type TextInput } from 'react-native';

import DateTimeField from '@/components/ui/date-time-field';
import {
  ActionButton,
  EmptyState,
  FilterChips,
  ListCard,
  Notice,
  SearchField,
  SectionHeader,
  StatusBadge,
  SurfaceCard,
  TextField,
  heading,
  type StatusTone,
} from '@/components/ui/academic-ui';
import { CheckField } from '@/components/ui/choice';
import { screenStyles } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { fromLocalInputValue, toLocalInputValue } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { audienceSummary } from '@/lib/roles';
import { supabase } from '@/lib/supabase';
import { formatDateTime } from '@/lib/tickets';
import { showToast } from '@/lib/toast';

import { PanelLoading, PanelScroll, panelStyles } from './panel';

interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  state: string;
  priority: string;
  pinned: boolean;
  audience_roles: string[];
  publish_at: string | null;
  expires_at: string | null;
  created_at: string;
  requires_acknowledgement: boolean;
}

type AckSummary = { announcement_id: string; acknowledged: number | string; audience: number | string | null };

type Audience = 'all' | 'student' | 'faculty' | 'staff';
type Priority = 'normal' | 'high' | 'urgent';
type ListFilter = 'current' | 'scheduled' | 'ended' | 'all';

const ALL_ROLES = ['student', 'faculty', 'staff', 'super_admin'];

function lifecycle(item: AnnouncementRow, now = Date.now()): { label: string; tone: StatusTone; key: Exclude<ListFilter, 'all'> } {
  if (item.state === 'archived') return { label: 'Withdrawn', tone: 'muted', key: 'ended' };
  if (item.state !== 'published') return { label: 'Draft', tone: 'muted', key: 'scheduled' };
  if (item.expires_at && new Date(item.expires_at).getTime() <= now) return { label: 'Expired', tone: 'muted', key: 'ended' };
  if (item.publish_at && new Date(item.publish_at).getTime() > now) return { label: 'Scheduled', tone: 'blue', key: 'scheduled' };
  return { label: item.pinned ? 'Published, pinned' : 'Published', tone: 'success', key: 'current' };
}

/** Official CAS announcements: compose, schedule, pin and withdraw (each change is audited). */
export function AnnouncementsPanel() {
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const sideBySide = width >= 1160;
  const canUpdate = profile?.hasActiveCasAccess === true;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [priority, setPriority] = useState<Priority>('normal');
  const [pinned, setPinned] = useState(false);
  const [requiresAck, setRequiresAck] = useState(false);
  const [acks, setAcks] = useState<Record<string, AckSummary>>({});
  const [schedule, setSchedule] = useState<'now' | 'later'>('now');
  const [publishAt, setPublishAt] = useState(() => toLocalInputValue(new Date(Date.now() + 3_600_000)));
  const [hasExpiry, setHasExpiry] = useState(false);
  const [expiresAt, setExpiresAt] = useState(() => toLocalInputValue(new Date(Date.now() + 7 * 86_400_000)));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [bodyError, setBodyError] = useState<string | null>(null);
  const titleRef = useRef<TextInput>(null);
  const bodyRef = useRef<TextInput>(null);
  const [items, setItems] = useState<AnnouncementRow[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ListFilter>('current');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('announcements')
      .select('id, title, body, state, priority, pinned, audience_roles, publish_at, expires_at, created_at, requires_acknowledgement')
      .order('created_at', { ascending: false })
      .limit(200);
    setListError(error ? describeError(error, 'Announcements could not be loaded. Try again.') : null);
    if (error) return;
    const rows = (data as AnnouncementRow[] | null) ?? [];
    setItems(rows);
    const ackIds = rows.filter(row => row.requires_acknowledgement).map(row => row.id);
    if (ackIds.length) {
      const { data: summary } = await supabase.rpc('announcement_acknowledgement_summary', { p_announcement_ids: ackIds });
      setAcks(Object.fromEntries(((summary as AckSummary[] | null) ?? []).map(row => [row.announcement_id, row])));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (items ?? []).filter(item => (filter === 'all' || lifecycle(item).key === filter)
      && (!needle || `${item.title} ${item.body}`.toLowerCase().includes(needle)));
  }, [filter, items, search]);

  async function publish() {
    if (!canUpdate || saving || !profile) return;
    setFormError(null);
    const shortTitle = title.trim().length < 4 ? 'Write a title of at least 4 characters.' : null;
    const shortBody = body.trim().length < 10 ? 'Write a message of at least 10 characters.' : null;
    setTitleError(shortTitle);
    setBodyError(shortBody);
    if (shortTitle || shortBody) {
      (shortTitle ? titleRef : bodyRef).current?.focus();
      return;
    }
    const start = schedule === 'now' ? new Date() : fromLocalInputValue(publishAt);
    if (!start) { setFormError('Enter when the announcement should be published.'); return; }
    const end = hasExpiry ? fromLocalInputValue(expiresAt) : null;
    if (hasExpiry && (!end || end <= start)) { setFormError('The end date must be after the publish time.'); return; }
    setSaving(true);
    const { error } = await supabase.from('announcements').insert({
      created_by: profile.id,
      title: title.trim(),
      body: body.trim(),
      audience_roles: audience === 'all' ? ALL_ROLES : [audience],
      priority,
      pinned,
      requires_acknowledgement: requiresAck,
      state: 'published',
      publish_at: start.toISOString(),
      expires_at: end ? end.toISOString() : null,
    });
    setSaving(false);
    if (error) { setFormError(describeError(error, 'The announcement was not published. Try again.')); return; }
    setTitle(''); setBody(''); setAudience('all'); setPriority('normal'); setPinned(false); setRequiresAck(false); setSchedule('now'); setHasExpiry(false);
    showToast(schedule === 'now' ? 'Announcement published.' : `Announcement scheduled for ${formatDateTime(start.toISOString())}.`);
    if (schedule === 'now') requestPushDelivery();
    await load();
  }

  async function update(item: AnnouncementRow, changes: Partial<AnnouncementRow>, done: string) {
    setBusyId(item.id);
    setListError(null);
    const { error } = await supabase.from('announcements').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', item.id);
    setBusyId(null);
    if (error) { setListError(describeError(error, 'The announcement was not changed. Try again.')); return; }
    showToast(done);
    await load();
  }

  return (
    <PanelScroll onRefresh={load}>

      <View style={sideBySide ? styles.columns : styles.stack}>
        {canUpdate ? (
          <SurfaceCard style={[styles.composer, sideBySide && styles.composerWide]}>
            <SectionHeader title="New announcement" description="Appears on the dashboards of the audience you choose." />
            <TextField
              label="Title"
              value={title}
              onChangeText={value => { setTitle(value); if (value.trim().length >= 4) setTitleError(null); }}
              maxLength={120}
              placeholder="e.g. Advising week schedule"
              inputRef={titleRef}
              error={titleError ?? undefined}
            />
            <TextField
              label="Message"
              value={body}
              onChangeText={value => { setBody(value); if (value.trim().length >= 10) setBodyError(null); }}
              multiline
              maxLength={2000}
              hint={`${body.length}/2000 characters`}
              placeholder="What students, faculty or staff need to know and do."
              inputRef={bodyRef}
              error={bodyError ?? undefined}
            />
            <View style={styles.field}>
              <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Audience</Text>
              <FilterChips label="Audience" value={audience} onChange={setAudience} options={[
                { value: 'all', label: 'Everyone' }, { value: 'student', label: 'Students' }, { value: 'faculty', label: 'Faculty' }, { value: 'staff', label: 'CAS staff' },
              ]} />
            </View>
            <View style={styles.field}>
              <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Priority</Text>
              <FilterChips label="Priority" value={priority} onChange={setPriority} options={[
                { value: 'normal', label: 'Normal' }, { value: 'high', label: 'Important' }, { value: 'urgent', label: 'Urgent' },
              ]} />
            </View>
            <View style={styles.field}>
              <Text style={[panelStyles.filterLabel, { color: colors.navy }]}>Publish</Text>
              <FilterChips label="Publish" value={schedule} onChange={setSchedule} options={[{ value: 'now', label: 'Now' }, { value: 'later', label: 'At a set time' }]} />
            </View>
            {schedule === 'later' ? <DateTimeField label="Publish at" value={publishAt} onChange={setPublishAt} /> : null}
            <View style={styles.checks}>
              <CheckField label="Pin to the top" checked={pinned} onChange={setPinned} />
              <CheckField label="Require acknowledgement" hint="Readers must tap Got it, and you see how many confirmed." checked={requiresAck} onChange={setRequiresAck} />
              <CheckField label="Set an end date" checked={hasExpiry} onChange={setHasExpiry} />
            </View>
            {hasExpiry ? <DateTimeField label="Remove after" value={expiresAt} onChange={setExpiresAt} /> : null}
            {titleError || bodyError ? <Notice tone="error" message="Not published yet. Fix the fields marked above; everything you entered is kept." /> : null}
            {formError ? <Notice tone="error" message={formError} /> : null}
            <ActionButton label={schedule === 'now' ? 'Publish announcement' : 'Schedule announcement'} onPress={publish} loading={saving} style={styles.publish} />
          </SurfaceCard>
        ) : null}

        <View style={[screenStyles.section, styles.list]}>
          <SectionHeader title="All announcements" description="Published, scheduled and past." />
          <SearchField value={search} onChangeText={setSearch} placeholder="Search titles and messages" label="Search announcements" />
          <FilterChips label="Show" value={filter} onChange={setFilter} options={[
            { value: 'current', label: 'Published' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'ended', label: 'Expired or withdrawn' }, { value: 'all', label: 'All' },
          ]} />
          {listError ? <Notice tone="error" message={listError} /> : null}
          {items === null ? listError ? null : <PanelLoading label="Loading announcements" /> : visible.length === 0 ? (
            <EmptyState
              title={search ? 'No announcements match' : 'No announcements here'}
              message={search ? 'Try a different word, or clear the search.' : 'Published, scheduled and past announcements appear in these lists.'}
              icon={{ ios: 'megaphone', android: 'campaign', web: 'campaign' }}
              action={search ? { label: 'Clear search', onPress: () => setSearch('') } : undefined}
            />
          ) : (
            <ListCard>
              {visible.map(item => {
                const state = lifecycle(item);
                const live = state.key === 'current' || state.key === 'scheduled';
                return (
                  <View key={item.id} style={panelStyles.row}>
                    <View style={panelStyles.cardTop}>
                      <Text {...heading(3)} style={[panelStyles.title, styles.title, { color: colors.navy }]}>{item.title}</Text>
                      <View style={panelStyles.badges}>
                        {item.priority !== 'normal' ? <StatusBadge label={item.priority === 'urgent' ? 'Urgent' : 'Important'} tone={item.priority === 'urgent' ? 'error' : 'warning'} /> : null}
                        <StatusBadge label={state.label} tone={state.tone} />
                      </View>
                    </View>
                    <Text style={[panelStyles.meta, { color: colors.textSecondary }]}>
                      For {audienceSummary(item.audience_roles)}, from {formatDateTime(item.publish_at ?? item.created_at)}
                      {item.expires_at ? ` until ${formatDateTime(item.expires_at)}` : ''}
                    </Text>
                    <Text style={[panelStyles.body, { color: colors.text }]}>{item.body}</Text>
                    {item.requires_acknowledgement ? (
                      <Text style={[panelStyles.meta, { color: colors.accent }]}>
                        {acks[item.id]
                          ? acks[item.id]!.audience !== null
                            ? `${acks[item.id]!.acknowledged} of ${acks[item.id]!.audience} confirmed they read this`
                            : `${acks[item.id]!.acknowledged} confirmed they read this`
                          : 'Acknowledgement required'}
                      </Text>
                    ) : null}
                    {canUpdate && live ? (
                      <View style={panelStyles.actionRow}>
                        <ActionButton
                          label={item.pinned ? 'Unpin' : 'Pin'}
                          accessibilityLabel={`${item.pinned ? 'Unpin' : 'Pin'}, ${item.title}`}
                          variant="secondary"
                          size="sm"
                          onPress={() => update(item, { pinned: !item.pinned }, item.pinned ? 'Announcement unpinned.' : 'Announcement pinned.')}
                          disabled={busyId === item.id}
                        />
                        <ActionButton
                          label="Withdraw"
                          accessibilityLabel={`Withdraw, ${item.title}`}
                          variant="danger"
                          size="sm"
                          onPress={() => update(item, { state: 'archived' }, 'Announcement withdrawn. It no longer appears to anyone.')}
                          loading={busyId === item.id}
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ListCard>
          )}
        </View>
      </View>
    </PanelScroll>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.four },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.four },
  composer: { gap: Spacing.three, padding: 20 },
  composerWide: { width: 440, flexShrink: 0 },
  field: { gap: 6 },
  checks: { gap: 0 },
  publish: { alignSelf: 'flex-start' },
  list: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  title: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
});
