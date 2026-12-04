import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import RoleGuard from '@/components/role-guard';
import { ActionButton, ListCard, RoleHeroHeader, SearchField, SectionHeader, type AcademicIconName } from '@/components/ui/academic-ui';
import { LinkRow } from '@/components/ui/link-row';
import { Screen, screenStyles } from '@/components/ui/screen';
import { Layout, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { OfficeStatus } from '@/components/office-status';
import { canUseAssistant } from '@/lib/roles';

type Service = { key: string; label: string; caption: string; icon: AcademicIconName; href: Href };
type ServiceGroup = { title: string; services: Service[] };

const glyph = (web: string, ios: string): AcademicIconName => ({ ios, android: web, web } as AcademicIconName);

/** Only services that work today are listed; appointments and service queues join when they ship (Phase 7). */
function serviceGroups(active: boolean, assistant: boolean): ServiceGroup[] {
  return [
    {
      title: 'Requests',
      services: [
        {
          key: 'advising',
          label: 'Academic advising',
          caption: active ? 'Raise an academic concern and follow it through the four CAS stages.' : 'Read your previous advising requests.',
          icon: glyph('assignment', 'doc.text'),
          href: (active ? '/tickets?compose=1' : '/tickets') as Href,
        },
        { key: 'documents', label: 'Document requests', caption: 'Ask the CAS office for document assistance and follow its progress.', icon: glyph('description', 'doc'), href: '/documents' },
      ],
    },
    {
      title: 'Classes and schedule',
      services: [
        { key: 'classes', label: 'Class schedule', caption: 'Your classes this term, their faculty and the room each one meets in.', icon: glyph('schedule', 'clock'), href: '/classes' as Href },
        { key: 'rooms', label: 'Room changes', caption: 'Classes of yours that moved, to read and acknowledge.', icon: glyph('location_on', 'mappin'), href: '/explore?show=room' as Href },
        { key: 'calendar', label: 'Academic calendar', caption: 'Deadlines, add and drop periods, holidays and CAS events.', icon: glyph('calendar_today', 'calendar'), href: '/calendar' as Href },
      ],
    },
    {
      title: 'News and answers',
      services: [
        { key: 'announcements', label: 'Official announcements', caption: 'Notices published by the CAS office.', icon: glyph('campaign', 'megaphone'), href: '/explore?show=announcements' as Href },
        { key: 'faq', label: 'Frequently asked questions', caption: 'CAS procedures and requirements, in English or Filipino.', icon: glyph('menu_book', 'book'), href: '/faq' },
        ...(assistant
          ? [{ key: 'assistant', label: 'Ask CAS AI', caption: 'Questions answered from the CAS knowledge base.', icon: glyph('auto_awesome', 'sparkles'), href: '/chatbot' as Href }]
          : []),
        { key: 'contact', label: 'Office hours and contact', caption: 'When the CAS office is open and how to reach it.', icon: glyph('mail', 'envelope'), href: `/faq?q=${encodeURIComponent('office hours')}` as Href },
      ],
    },
  ];
}

function ServicesContent() {
  const router = useRouter();
  const { profile } = useAuth();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const active = Boolean(profile?.hasActiveCasAccess);
  const groups = serviceGroups(active, active && canUseAssistant(profile?.role));
  const wide = width >= Layout.wideBreakpoint;

  function search() {
    const text = query.trim();
    router.navigate((text ? `/faq?q=${encodeURIComponent(text)}` : '/faq') as Href);
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={screenStyles.scroll}>
        <RoleHeroHeader title="Services" meta={<OfficeStatus />} />

        <View style={styles.searchRow}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={search}
            placeholder="Search CAS procedures"
            label="Search CAS procedures and answers"
            style={styles.searchField}
          />
          <ActionButton label="Search" variant="secondary" onPress={search} />
        </View>

        <View style={[styles.groups, wide && styles.groupsWide]}>
          {groups.map(group => (
            <View key={group.title} style={[styles.group, wide && styles.groupWide]}>
              <SectionHeader title={group.title} />
              <ListCard>
                {group.services.map(service => (
                  <LinkRow key={service.key} icon={service.icon} label={service.label} caption={service.caption} onPress={() => router.navigate(service.href)} />
                ))}
              </ListCard>
            </View>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default function ServicesScreen() {
  return (
    <RoleGuard allowed={['student']}>
      <ServicesContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, maxWidth: 720 },
  searchField: { flex: 1 },
  groups: { gap: Spacing.four },
  groupsWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  group: { gap: 12 },
  groupWide: { flexBasis: 320, flexGrow: 1, flexShrink: 1 },
});
