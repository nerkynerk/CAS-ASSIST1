import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ActionButton, EmptyState, FilterChips, ListCard, Notice, SearchField, SectionHeader, StatusBadge, SurfaceCard, TextField } from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { RoomPlate } from '@/components/ui/room-plate';
import { Fonts, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

import { PanelLoading, PanelScroll, panelStyles } from './panel';

interface Room { code: string; name: string; building: string | null; is_active: boolean }
type RoomDraft = { code: string; name: string; building: string };

const ADD = 'add';
const EMPTY_ROOM: RoomDraft = { code: '', name: '', building: '' };

/** Code, name and building. The code of an existing room is its identity, so it cannot be changed. */
function RoomFields({ draft, onChange, existing = false }: { draft: RoomDraft; onChange: (draft: RoomDraft) => void; existing?: boolean }) {
  return (
    <View style={styles.fields}>
      <TextField label="Room code" value={draft.code} onChangeText={code => onChange({ ...draft, code })} placeholder="e.g. CAS 402" maxLength={40} editable={!existing} containerStyle={styles.code} />
      <TextField label="Name" value={draft.name} onChangeText={name => onChange({ ...draft, name })} placeholder="e.g. CAS Building, Room 402" maxLength={120} containerStyle={styles.name} />
      <TextField label="Building (optional)" value={draft.building} onChangeText={building => onChange({ ...draft, building })} placeholder="e.g. CAS Building" maxLength={80} containerStyle={styles.building} />
    </View>
  );
}

/**
 * The verified room list faculty choose from when posting a room change
 * (paper §3.8.2). Rooms are retired rather than deleted so past changes keep
 * pointing at a real room.
 */
export function RoomsPanel() {
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const canUpdate = profile?.hasActiveCasAccess === true;
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'active' | 'retired' | 'all'>('active');
  const [adding, setAdding] = useState<RoomDraft>(EMPTY_ROOM);
  // The draft stays set while its row closes; `openRow` says which one is showing.
  const [editing, setEditing] = useState<RoomDraft | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [formError, setFormError] = useState<{ at: string; message: string } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase.from('campus_rooms').select('code, name, building, is_active').order('code');
    setError(loadError ? describeError(loadError, 'Rooms could not be loaded. Try again.') : null);
    if (!loadError) setRooms((data as Room[] | null) ?? []);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (rooms ?? []).filter(room => (filter === 'all' || (filter === 'active') === room.is_active)
      && (!needle || `${room.code} ${room.name} ${room.building ?? ''}`.toLowerCase().includes(needle)));
  }, [filter, rooms, search]);

  function edit(room: Room | null) {
    if (room) setEditing({ code: room.code, name: room.name, building: room.building ?? '' });
    setOpenRow(room?.code ?? null);
    setFormError(null);
  }

  /** `at` is where the change was made: the add form, or a room's own row. */
  async function save(at: string, room: RoomDraft & { isActive: boolean }, done: string) {
    if (!room.code.trim() || !room.name.trim()) { setFormError({ at, message: 'Enter a room code and a name.' }); return; }
    setSaving(at);
    setFormError(null);
    const { error: saveError } = await supabase.rpc('save_campus_room', {
      p_code: room.code.trim(), p_name: room.name.trim(), p_building: room.building.trim() || null, p_is_active: room.isActive,
    });
    setSaving(null);
    if (saveError) { setFormError({ at, message: describeError(saveError, 'The room was not saved. Try again.') }); return; }
    setNotice(done);
    if (at === ADD) setAdding(EMPTY_ROOM);
    else setOpenRow(null);
    await load();
  }

  return (
    <PanelScroll onRefresh={load}>
      {notice ? <Notice tone="success" message={notice} action={{ label: 'Dismiss', onPress: () => setNotice(null) }} /> : null}
      {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void load(); } }} /> : null}

      {canUpdate ? (
        <SurfaceCard style={styles.add}>
          <SectionHeader title="Add a room" />
          <RoomFields draft={adding} onChange={setAdding} />
          {formError?.at === ADD ? <Notice tone="error" message={formError.message} /> : null}
          <ActionButton
            label="Add room"
            size="sm"
            onPress={() => { void save(ADD, { ...adding, isActive: true }, `${adding.code.trim()} added to the verified list.`); }}
            loading={saving === ADD}
            style={styles.start}
          />
        </SurfaceCard>
      ) : null}

      <View style={panelStyles.toolbar}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search rooms" label="Search rooms" style={panelStyles.search} />
        <FilterChips label="Show" value={filter} onChange={setFilter} options={[{ value: 'active', label: 'In use' }, { value: 'retired', label: 'Retired' }, { value: 'all', label: 'All' }]} />
      </View>
      {rooms === null ? error ? null : <PanelLoading label="Loading rooms" /> : visible.length === 0 ? (
        <EmptyState
          title={search ? 'No rooms match' : 'No rooms here'}
          message={search ? 'Try a different word, or clear the search.' : 'Add the rooms classes can meet in.'}
          icon={{ ios: 'building.2', android: 'domain', web: 'domain' }}
          action={search ? { label: 'Clear search', onPress: () => setSearch('') } : undefined}
        />
      ) : (
        <ListCard>
          {visible.map(room => {
            const open = openRow === room.code;
            const draft = editing?.code === room.code ? editing : null;
            const failed = formError?.at === room.code ? formError.message : null;
            const description = [room.name !== room.code ? room.name : null, room.building].filter(Boolean).join(', ');
            return (
              <View key={room.code} style={styles.row}>
                <View style={styles.rowTop}>
                  <View style={styles.plate}><RoomPlate room={room.code} /></View>
                  <View style={description ? styles.rowCopy : styles.rowSpace}>
                    {description ? <Text style={[styles.rowText, { color: colors.text }]}>{description}</Text> : null}
                  </View>
                  {room.is_active ? null : <StatusBadge label="Retired" tone="muted" />}
                  {canUpdate ? (
                    <View style={panelStyles.actionRow}>
                      <ActionButton label="Edit" accessibilityLabel={`Edit ${room.code}`} variant="secondary" size="sm" aria-expanded={open} onPress={() => edit(open ? null : room)} />
                      <ActionButton
                        label={room.is_active ? 'Retire' : 'Put back in use'}
                        accessibilityLabel={`${room.is_active ? 'Retire' : 'Put back in use'}, ${room.code}`}
                        variant="ghost"
                        size="sm"
                        onPress={() => { void save(room.code, { code: room.code, name: room.name, building: room.building ?? '', isActive: !room.is_active }, room.is_active ? `${room.code} retired.` : `${room.code} is back in use.`); }}
                        loading={saving === room.code}
                      />
                    </View>
                  ) : null}
                </View>
                {failed ? <Notice tone="error" message={failed} /> : null}
                <Disclosure open={open} gap={10}>
                  {draft ? (
                    <View style={styles.form}>
                      <RoomFields draft={draft} onChange={setEditing} existing />
                      <View style={panelStyles.actionRow}>
                        <ActionButton label="Save room" size="sm" onPress={() => { void save(room.code, { ...draft, isActive: room.is_active }, `${room.code} updated.`); }} loading={saving === room.code} />
                        <ActionButton label="Cancel" variant="ghost" size="sm" onPress={() => edit(null)} disabled={saving === room.code} />
                      </View>
                    </View>
                  ) : null}
                </Disclosure>
              </View>
            );
          })}
        </ListCard>
      )}
    </PanelScroll>
  );
}

const styles = StyleSheet.create({
  add: { gap: 12 },
  start: { alignSelf: 'flex-start' },
  fields: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 },
  code: { flexGrow: 1, flexBasis: 150 },
  name: { flexGrow: 2, flexBasis: 230 },
  building: { flexGrow: 1, flexBasis: 170 },
  row: { paddingHorizontal: 20, paddingVertical: 10, gap: 10 },
  rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.three, rowGap: 6 },
  plate: { minWidth: 96 },
  rowCopy: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0 },
  rowSpace: { flexGrow: 1 },
  rowText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  form: { gap: 12, paddingBottom: Spacing.two },
});
