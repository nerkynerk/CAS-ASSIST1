import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';

import RoleGuard from '@/components/role-guard';
import {
  AcademicIcon,
  ActionButton,
  EmptyState,
  ExpandIcon,
  FilterChips,
  ListCard,
  Notice,
  SearchField,
  SurfaceCard,
  formatCategory,
  heading,
  rowFeedback,
  type AcademicIconName,
} from '@/components/ui/academic-ui';
import { BackHeader } from '@/components/ui/back-header';
import { Disclosure } from '@/components/ui/disclosure';
import { Screen } from '@/components/ui/screen';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Fonts, Layout, ReadableWidth, Spacing, TypeScale, type ThemeColors } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { canUseAssistant } from '@/lib/roles';
import { supabase } from '@/lib/supabase';

import { DocumentBody } from './document-body';

interface FaqDocument {
  id: string;
  title: string;
  category: string;
  source_type: string;
  status: 'provisional' | 'approved';
  summary: string;
  body: string;
  keywords: string[];
}

/** How much weight an entry carries. The whole label always shows; it is the point of the line. */
function sourceLine(doc: FaqDocument, colors: ThemeColors): { label: string; color: string; icon: AcademicIconName } {
  if (doc.source_type === 'app_guide') return { label: 'CAS Assist help', color: colors.textSecondary, icon: { ios: 'info.circle', android: 'info', web: 'info' } };
  if (doc.status === 'provisional') return { label: 'General guidance, confirm with the CAS office', color: colors.warning, icon: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' } };
  return { label: 'Approved by the CAS office', color: colors.success, icon: { ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' } };
}

/**
 * The same knowledge base the assistant answers from (review M1: one source of
 * truth). Students see what applies to them; provisional guidance is labelled.
 */
function FaqContent() {
  const router = useRouter();
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const [docs, setDocs] = useState<FaqDocument[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  // Home and Services open this screen with ?q=; the screen stays mounted between visits on web.
  const { q } = useLocalSearchParams<{ q?: string }>();
  useEffect(() => {
    if (typeof q === 'string') {
      setSearch(q);
      setCategory('all');
    }
  }, [q]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('knowledge_documents')
      .select('id, title, category, source_type, status, summary, body, keywords')
      .in('status', ['provisional', 'approved'])
      .order('category')
      .order('title');
    setError(queryError ? describeError(queryError, 'The FAQ could not be loaded. Try again.') : null);
    if (!queryError) setDocs((data as FaqDocument[] | null) ?? []);
  }, []);

  useEffect(() => { void load().finally(() => setLoading(false)); }, [load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const categories = useMemo(() => Array.from(new Set(docs.map(doc => doc.category))).sort(), [docs]);
  const visible = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    const inTopic = docs.filter(doc => category === 'all' || doc.category === category);
    if (!terms.length) return inTopic;
    // Every word must appear somewhere in the entry ("office hours" also finds "hours of the office").
    // Entries whose title, summary or keywords match come first; ties keep the topic order.
    const hits = (text: string) => terms.filter(term => text.includes(term)).length;
    return inTopic
      .map(doc => {
        const title = doc.title.toLowerCase();
        const lead = [doc.summary, ...doc.keywords].join(' ').toLowerCase();
        const text = `${title} ${lead} ${doc.body.toLowerCase()}`;
        return { doc, matches: terms.every(term => text.includes(term)), score: hits(title) * 3 + hits(lead) * 2 };
      })
      .filter(entry => entry.matches)
      .sort((a, b) => b.score - a.score)
      .map(entry => entry.doc);
  }, [category, docs, search]);
  const hasProvisional = docs.some(doc => doc.status === 'provisional' && doc.source_type !== 'app_guide');

  return (
    <Screen>
      <BackHeader
        title="Frequently asked questions"
        subtitle="The same information the CAS assistant answers from."
        right={profile?.hasActiveCasAccess && canUseAssistant(profile.role) ? (
          <ActionButton label="Ask CAS AI" variant="secondary" size="sm" icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} onPress={() => router.push('/chatbot')} />
        ) : undefined}
      />

      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <SearchField value={search} onChangeText={setSearch} placeholder="Search, in English or Filipino" label="Search frequently asked questions" />
          {categories.length > 1 ? (
            <FilterChips
              label="Topic"
              value={category}
              onChange={setCategory}
              scrolls={width < Layout.compactBreakpoint}
              options={[{ value: 'all', label: 'All topics' }, ...categories.map(value => ({ value, label: formatCategory(value) }))]}
            />
          ) : null}

          {hasProvisional ? (
            <Notice
              tone="warning"
              message="The CAS handbook has not been added yet. Entries marked general guidance follow common practice in Philippine colleges; confirm deadlines, fees and requirements with the CAS office."
            />
          ) : null}

          {loading ? (
            <SurfaceCard style={styles.listCard}><SkeletonRows rows={4} label="Loading frequently asked questions" /></SurfaceCard>
          ) : error && docs.length === 0 ? (
            <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} />
          ) : visible.length === 0 ? (
            <EmptyState
              title={docs.length === 0 ? 'No entries yet' : 'Nothing matches'}
              message={docs.length === 0 ? 'Entries appear here once the CAS office adds them.' : 'Try other words, choose another topic, or ask CAS AI.'}
              icon={{ ios: 'questionmark.circle', android: 'info', web: 'info' }}
              action={docs.length > 0 ? { label: 'Show everything', onPress: () => { setSearch(''); setCategory('all'); } } : undefined}
            />
          ) : (
            <>
              {error ? <Notice tone="error" message={error} action={{ label: 'Retry', onPress: () => { void onRefresh(); } }} /> : null}
              <ListCard>
                {visible.map(doc => {
                  const open = expanded === doc.id;
                  const source = sourceLine(doc, colors);
                  return (
                    <View key={doc.id}>
                      <View {...heading(2)}>
                        <Pressable
                          onPress={() => setExpanded(open ? null : doc.id)}
                          accessibilityRole="button"
                          aria-expanded={open}
                          style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.questionRow, rowFeedback(colors, state)]}>
                          <View style={styles.questionCopy}>
                            <Text style={[styles.question, { color: colors.navy }]}>{doc.title}</Text>
                            {doc.summary ? <Text style={[styles.summary, { color: colors.textSecondary }]}>{doc.summary}</Text> : null}
                            <View style={styles.source}>
                              <View style={styles.sourceIcon}><AcademicIcon name={source.icon} size={14} color={source.color} /></View>
                              <Text style={[styles.sourceText, { color: source.color }]}>{source.label}</Text>
                            </View>
                          </View>
                          <ExpandIcon open={open} color={colors.textSecondary} size={20} />
                        </Pressable>
                      </View>
                      <Disclosure open={open}>
                        <View style={styles.answer}><DocumentBody body={doc.body} /></View>
                      </Disclosure>
                    </View>
                  );
                })}
              </ListCard>
            </>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default function FaqScreen() {
  return (
    <RoleGuard allowed={['student', 'faculty', 'staff', 'super_admin']}>
      <FaqContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.six },
  content: { width: '100%', maxWidth: 848, alignSelf: 'center', gap: Spacing.three },
  listCard: { padding: 0 },
  questionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingHorizontal: 20, paddingVertical: 16 },
  questionCopy: { flex: 1, minWidth: 0, gap: 3 },
  question: { fontFamily: Fonts.display, fontSize: TypeScale.section, lineHeight: 25, fontWeight: '600', letterSpacing: -0.2 },
  summary: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '400', maxWidth: ReadableWidth },
  source: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  sourceIcon: { paddingTop: 2 },
  sourceText: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500' },
  answer: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 20 },
});
