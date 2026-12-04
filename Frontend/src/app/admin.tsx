import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import { AccountsPanel } from '@/components/admin/accounts-panel';
import { AnnouncementsPanel } from '@/components/admin/announcements-panel';
import { AuditPanel } from '@/components/admin/audit-panel';
import { DocumentRequestsPanel } from '@/components/admin/document-requests-panel';
import { KnowledgePanel } from '@/components/admin/knowledge-panel';
import { PanelHeader } from '@/components/admin/panel';
import { RegistryPanel } from '@/components/admin/registry-panel';
import { RoomsPanel } from '@/components/admin/rooms-panel';
import { StaffQueuePanel } from '@/components/admin/staff-queue-panel';
import RoleGuard from '@/components/role-guard';
import { INTERACTIVE_TRANSITION, RoleHeroHeader } from '@/components/ui/academic-ui';
import { Screen } from '@/components/ui/screen';
import { Fonts, Layout, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';

type AdminTab = 'tickets' | 'announce' | 'documents' | 'rooms' | 'registry' | 'users' | 'knowledge' | 'audit';

const TABS: { id: AdminTab; label: string; subtitle: string; superAdminOnly?: boolean }[] = [
  { id: 'tickets', label: 'Advising queue', subtitle: 'Every advising request, oldest first, so nobody waiting is missed.' },
  { id: 'announce', label: 'Announcements', subtitle: 'Publish, schedule, pin and withdraw official CAS notices.' },
  {
    id: 'documents',
    label: 'Document requests',
    subtitle: 'CAS document assistance. Official records such as transcripts and diplomas are issued by the University Registrar; record the hand-off here so students can follow it.',
  },
  { id: 'rooms', label: 'Rooms', subtitle: 'The verified rooms faculty can move classes to.' },
  { id: 'registry', label: 'Student Registry', subtitle: 'Registrar rosters and the students they make eligible for CAS Assist.', superAdminOnly: true },
  { id: 'users', label: 'Accounts', subtitle: 'Registrations, roles and access.', superAdminOnly: true },
  { id: 'knowledge', label: 'AI knowledge base', subtitle: 'What the assistant and the FAQ may answer from.', superAdminOnly: true },
  { id: 'audit', label: 'Audit log', subtitle: 'Written by the database whenever these records change. Nobody, including administrators, can edit or delete them.', superAdminOnly: true },
];

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function AdminScreenContent() {
  const { profile } = useAuth();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string | string[]; assignment?: string | string[] }>();
  const isSuperAdmin = profile?.role === 'super_admin';
  const tabs = TABS.filter(tab => !tab.superAdminOnly || isSuperAdmin);
  const requested = first(params.tab);
  // The address is the source of truth, so the side navigation and browser history stay in step.
  const activeTab: AdminTab = tabs.some(tab => tab.id === requested) ? requested as AdminTab : 'tickets';
  const active = tabs.find(tab => tab.id === activeTab) ?? tabs[0]!;
  const assignment = first(params.assignment);

  const header = (
    <RoleHeroHeader
      title={active.label}
      subtitle={profile?.state === 'archived_read_only' ? 'Read-only account. Operational changes are disabled.' : active.subtitle}
    />
  );

  return (
    <Screen>
      {/* The desktop rail lists these same screens, so the tabs are for phones and tablets. */}
      {width >= Layout.wideBreakpoint ? null : (
        <TabBar tabs={tabs} activeTab={activeTab} onSelect={tab => router.setParams({ tab, assignment: undefined })} />
      )}
      <PanelHeader value={header}>
        {activeTab === 'tickets' ? <StaffQueuePanel key={assignment ?? 'all'} initialAssignment={assignment === 'mine' ? 'mine' : 'all'} /> : null}
        {activeTab === 'announce' ? <AnnouncementsPanel /> : null}
        {activeTab === 'documents' ? <DocumentRequestsPanel /> : null}
        {activeTab === 'rooms' ? <RoomsPanel /> : null}
        {activeTab === 'registry' ? <RegistryPanel /> : null}
        {activeTab === 'users' ? <AccountsPanel /> : null}
        {activeTab === 'knowledge' ? <KnowledgePanel /> : null}
        {activeTab === 'audit' ? <AuditPanel /> : null}
      </PanelHeader>
    </Screen>
  );
}

/** One row of tabs that scrolls sideways and keeps the current one in view. */
function TabBar({ tabs, activeTab, onSelect }: { tabs: typeof TABS; activeTab: AdminTab; onSelect: (tab: AdminTab) => void }) {
  const { colors } = useAppTheme();
  const scroller = useRef<ScrollView>(null);
  const offsets = useRef<Partial<Record<AdminTab, number>>>({});

  function reveal(tab: AdminTab, animated: boolean) {
    const x = offsets.current[tab];
    if (x !== undefined) scroller.current?.scrollTo({ x: Math.max(0, x - Spacing.four), animated });
  }
  useEffect(() => { reveal(activeTab, true); }, [activeTab]);

  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll} contentContainerStyle={styles.tabs}>
      <View accessibilityRole="tablist" aria-label="Management" style={styles.tabList}>
        {tabs.map(tab => {
          const active = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="tab"
              aria-selected={active}
              onPress={() => onSelect(tab.id)}
              onLayout={event => {
                offsets.current[tab.id] = event.nativeEvent.layout.x;
                if (active) reveal(tab.id, false);
              }}
              style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                styles.tab,
                INTERACTIVE_TRANSITION,
                active
                  ? { backgroundColor: colors.primary, borderColor: colors.primary }
                  : { backgroundColor: state.hovered ? colors.surfaceMuted : colors.card, borderColor: colors.border },
                state.pressed && styles.pressed,
              ]}>
              <Text style={[styles.tabText, { color: active ? colors.onPrimary : colors.navy }]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

export default function AdminScreen() {
  return (
    <RoleGuard allowed={['staff', 'super_admin']}>
      <AdminScreenContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  tabScroll: { flexGrow: 0, flexShrink: 0 },
  tabs: { paddingHorizontal: Spacing.three, paddingTop: 12, paddingBottom: Spacing.one },
  tabList: { flexDirection: 'row', gap: Spacing.two },
  tab: { minHeight: 40, paddingHorizontal: 16, borderRadius: Radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tabText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  pressed: { transform: [{ scale: 0.97 }] },
});
