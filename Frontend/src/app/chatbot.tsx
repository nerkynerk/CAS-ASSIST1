import { useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type PressableStateCallbackType,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import RoleGuard from '@/components/role-guard';
import { TicketCategoryPicker, readCategorySuggestion, useTicketCategories } from '@/components/tickets/ticket-category-picker';
import { ARRIVES, AcademicIcon, ActionButton, FieldError, INTERACTIVE_TRANSITION, Notice, TextField, fieldWell, heading, material } from '@/components/ui/academic-ui';
import { BackHeader } from '@/components/ui/back-header';
import { Disclosure } from '@/components/ui/disclosure';
import { KeyboardSafeView } from '@/components/ui/keyboard';
import { Screen } from '@/components/ui/screen';
import { Fonts, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useAppTheme } from '@/context/theme';
import { apiPost } from '@/lib/api';
import { describeError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { requestReference } from '@/lib/tickets';
import { showToast } from '@/lib/toast';

type AnswerStatus = 'answered' | 'insufficient' | 'out_of_scope' | 'decision_request';

interface AnswerSource {
  title: string;
  section: string | null;
  sourceType: string;
  status: string;
  version: number;
}

interface QueryResponse {
  queryId: string;
  status: AnswerStatus;
  mode: 'generated' | 'extractive' | 'abstained';
  answer: string;
  knowledgeStatus: 'approved' | 'provisional' | 'app_guide' | 'mixed' | null;
  sources: AnswerSource[];
  canGiveFeedback: boolean;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  question?: string;
  response?: QueryResponse;
  feedback?: 'helpful' | 'not_helpful';
  ticket?: { id: string; label: string };
}

const QUESTION_LIMIT = 1000;
/** The count appears once the limit is worth knowing about. */
const SHOW_COUNT_FROM = 800;
const HISTORY_TURNS = 6;

const WELCOME: Message = {
  id: 'welcome',
  role: 'system',
  content:
    'I answer common questions about CAS procedures from the CAS knowledge base, in English or Filipino. I never approve requests, change records or decide on academic matters; for those, I help you send your question to CAS staff.',
};

const SUGGESTIONS = [
  'Paano mag-complete ng INC?',
  'What do I need to shift to another program?',
  'When is the CAS office open?',
  'How do I track my advising request?',
];

/** How much weight a source carries, in words a student understands. */
function sourceLabel(source: AnswerSource): string {
  if (source.sourceType === 'app_guide') return 'CAS Assist help';
  if (source.status === 'provisional') return 'General guidance, not yet confirmed by the CAS office';
  return 'Approved by the CAS office';
}

function MessageBubble({ message, onFeedback, onEscalate, canEscalate }: {
  message: Message;
  onFeedback: (message: Message, helpful: boolean) => void;
  onEscalate: (message: Message) => void;
  canEscalate: boolean;
}) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const isUser = message.role === 'user';
  const response = message.response;
  const unanswered = response && response.status !== 'answered';
  const offerEscalation = canEscalate && response && !message.ticket && (unanswered || message.feedback === 'not_helpful');
  const provisional = response?.sources.some(source => source.status === 'provisional' && source.sourceType !== 'app_guide');

  return (
    <View style={[styles.messageRow, isUser && styles.messageRowUser, message.role !== 'system' && styles.arrives]}>
      {!isUser ? (
        <View aria-hidden style={[styles.botAvatar, { backgroundColor: colors.accentSoft }]}>
          <AcademicIcon name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} color={colors.accent} size={18} />
        </View>
      ) : null}
      <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble, { backgroundColor: isUser ? colors.primary : colors.card, borderColor: colors.border }]}>
        <Text style={[styles.messageText, { color: isUser ? colors.onPrimary : colors.text }]} selectable>{message.content}</Text>

        {response?.sources.length ? (
          <View style={[styles.sources, { borderTopColor: colors.border }]}>
            {response.sources.map(source => (
              <View key={`${source.title}-${source.section ?? ''}`} style={styles.sourceRow}>
                <AcademicIcon name={{ ios: 'book', android: 'menu_book', web: 'menu_book' }} color={source.status === 'provisional' ? colors.warning : colors.accent} size={14} />
                <View style={styles.sourceCopy}>
                  <Text style={[styles.sourceTitle, { color: colors.navy }]} numberOfLines={2}>{source.title}{source.section ? `: ${source.section}` : ''}</Text>
                  <Text style={[styles.sourceLabel, { color: source.status === 'provisional' ? colors.warning : colors.textSecondary }]}>{sourceLabel(source)}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        {provisional ? (
          <Text style={[styles.caveat, { color: colors.textSecondary }]}>
            The CAS handbook has not been added yet, so this answer follows common practice in Philippine colleges. Confirm the details with the CAS office before acting on it.
          </Text>
        ) : null}

        {response?.canGiveFeedback ? (
          <View style={styles.feedbackRow}>
            {message.feedback ? (
              <Text accessibilityLiveRegion="polite" style={[styles.feedbackThanks, { color: colors.success }]}>
                {message.feedback === 'helpful' ? 'Thanks. Glad it helped.' : 'Thanks for telling us.'}
              </Text>
            ) : (
              <>
                <Text style={[styles.feedbackPrompt, { color: colors.textSecondary }]}>Did this answer your question?</Text>
                <ActionButton label="Yes" variant="secondary" size="sm" onPress={() => onFeedback(message, true)} />
                <ActionButton label="No" variant="secondary" size="sm" onPress={() => onFeedback(message, false)} />
              </>
            )}
          </View>
        ) : null}

        {offerEscalation ? (
          <View style={[styles.escalateRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.escalateText, { color: colors.textSecondary }]}>
              {response?.status === 'decision_request'
                ? 'Only authorized CAS staff can decide this. Send it to them as an advising request.'
                : 'A person at the CAS office can answer this. Send it to them as an advising request you can track.'}
            </Text>
            <ActionButton label="Ask CAS staff" size="sm" onPress={() => onEscalate(message)} style={styles.escalateButton} />
          </View>
        ) : null}

        {message.ticket ? (
          <View style={[styles.ticketNotice, { backgroundColor: colors.successBg }]}>
            <Text accessibilityLiveRegion="polite" style={[styles.ticketNoticeText, { color: colors.success }]}>Sent to CAS staff as {message.ticket.label}. Current status: Submitted.</Text>
            <ActionButton label="Open request" size="sm" variant="ghost" flush onPress={() => router.push(`/ticket/${message.ticket!.id}` as Href)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

function ChatbotScreenContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { profile } = useAuth();
  const { colors } = useAppTheme();
  const [messages, setMessages] = useState<Message[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The message stays set while the sheet closes, so the sheet does not empty on its way out.
  const [escalating, setEscalating] = useState<Message | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const listRef = useRef<FlatList<Message>>(null);
  const nextMessageId = useRef(0);
  const canEscalate = profile?.role === 'student' && profile.hasActiveCasAccess === true;

  function addMessage(message: Omit<Message, 'id'>) {
    nextMessageId.current += 1;
    const created: Message = { ...message, id: `message-${nextMessageId.current}` };
    setMessages(previous => [...previous, created]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    return created;
  }

  function history() {
    return messages
      .filter(message => message.role !== 'system')
      .slice(-HISTORY_TURNS)
      .map(message => ({ role: message.role === 'user' ? 'student' as const : 'assistant' as const, text: message.content.slice(0, 2000) }));
  }

  async function sendText(rawText: string) {
    const text = rawText.trim();
    if (text.length < 3 || sending || !profile?.hasActiveCasAccess) return;
    setInput('');
    setError(null);
    const priorTurns = history();
    addMessage({ role: 'user', content: text });
    setSending(true);
    try {
      const response = await apiPost<QueryResponse>('/api/ai/query', { query: text, history: priorTurns });
      addMessage({ role: 'assistant', content: response.answer, question: text, response });
    } catch (cause) {
      setError(describeError(cause, 'The assistant could not answer right now. Try again, or start an advising request from My requests.'));
      setInput(text);
    } finally {
      setSending(false);
    }
  }

  async function sendFeedback(message: Message, helpful: boolean) {
    if (!message.response || message.feedback) return;
    setError(null);
    try {
      await apiPost('/api/ai/feedback', { queryId: message.response.queryId, resolved: helpful });
      setMessages(current => current.map(item => (item.id === message.id ? { ...item, feedback: helpful ? 'helpful' : 'not_helpful' } : item)));
    } catch (cause) {
      setError(describeError(cause, 'Your feedback was not recorded. The answer is still here.'));
    }
  }

  function handleEscalated(message: Message, ticket: { id: string; label: string }) {
    setMessages(current => current.map(item => (item.id === message.id ? { ...item, ticket } : item)));
    setSheetOpen(false);
  }

  function escalate(message: Message) {
    setEscalating(message);
    setSheetOpen(true);
  }

  const canSend = !sending && input.trim().length >= 3;

  return (
    <Screen>
      <BackHeader
        title="Ask CAS AI"
        subtitle="Answers come from the CAS knowledge base and show their source."
        right={<ActionButton label="FAQ" variant="secondary" size="sm" icon={{ ios: 'book', android: 'menu_book', web: 'menu_book' }} onPress={() => router.push('/faq')} />}
      />

      <KeyboardSafeView style={styles.flex}>
        <FlatList
          ref={listRef}
          role="log"
          aria-label="Conversation with CAS AI"
          data={messages}
          keyExtractor={item => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.messageList}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          renderItem={({ item }) => <MessageBubble message={item} onFeedback={sendFeedback} onEscalate={escalate} canEscalate={canEscalate} />}
          ListFooterComponent={sending ? (
            <View style={[styles.typingRow, styles.arrives]} accessibilityLiveRegion="polite" accessibilityLabel="Looking up the answer">
              <View aria-hidden style={[styles.botAvatar, { backgroundColor: colors.accentSoft }]}>
                <AcademicIcon name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} color={colors.accent} size={18} />
              </View>
              <View style={[styles.typingBubble, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={[styles.typingText, { color: colors.textSecondary }]}>Checking the CAS knowledge base</Text>
              </View>
            </View>
          ) : messages.length === 1 ? (
            <View role="group" aria-label="Questions you can ask" style={styles.suggestions}>
              {SUGGESTIONS.map(text => (
                <Pressable
                  key={text}
                  onPress={() => sendText(text)}
                  accessibilityRole="button"
                  style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.suggestionChip, material(colors, 'control'), state.hovered && { backgroundColor: colors.surfaceMuted }, state.pressed && styles.pressed]}>
                  <Text style={[styles.suggestionText, { color: colors.navy }]}>{text}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        />

        {error ? <View style={styles.errorWrap}><Notice tone="error" message={error} /></View> : null}

        <Disclosure open={sheetOpen}>
          {escalating ? <EscalationSheet key={escalating.id} message={escalating} maxHeight={height * 0.6} onCancel={() => setSheetOpen(false)} onEscalated={handleEscalated} /> : null}
        </Disclosure>

        <View style={[styles.composerDock, { paddingBottom: Math.max(12, insets.bottom) }]}>
          <View style={[styles.composer, material(colors, 'raised')]}>
            <View style={styles.inputRow}>
              <TextInput
                nativeID="assistant-question"
                style={[styles.input, fieldWell(colors, inputFocused) as TextStyle, { color: colors.text }]}
                placeholder="Ask about CAS procedures"
                placeholderTextColor={colors.textTertiary}
                accessibilityLabel="Question for CAS AI"
                value={input}
                onChangeText={setInput}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                multiline
                maxLength={QUESTION_LIMIT}
                returnKeyType="send"
                submitBehavior="submit"
                onSubmitEditing={() => sendText(input)}
                editable={!sending}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send question"
                style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
                  styles.sendButton,
                  INTERACTIVE_TRANSITION,
                  { backgroundColor: canSend ? state.hovered ? colors.primaryPressed : colors.primary : colors.muted },
                  state.pressed && canSend && styles.pressed,
                ]}
                onPress={() => sendText(input)}
                disabled={!canSend}>
                <AcademicIcon name={{ ios: 'arrow.up', android: 'arrow_upward', web: 'arrow_upward' }} color={canSend ? colors.onPrimary : colors.textSecondary} size={20} />
              </Pressable>
            </View>
            <Text style={[styles.inputCount, { color: colors.textSecondary }]}>
              {input.length >= SHOW_COUNT_FROM ? `${input.length}/${QUESTION_LIMIT}. ` : ''}Do not share passwords or private information.
            </Text>
          </View>
        </View>
      </KeyboardSafeView>
    </Screen>
  );
}

/**
 * AI-to-human escalation (paper module 13, PRD FR-12). The question and the
 * assistant's reply travel with the request; the student chooses the type and
 * may add details. Sending twice returns the same request.
 */
function EscalationSheet({ message, maxHeight, onCancel, onEscalated }: {
  message: Message;
  maxHeight: number;
  onCancel: () => void;
  onEscalated: (message: Message, ticket: { id: string; label: string }) => void;
}) {
  const { colors } = useAppTheme();
  const { labelOf } = useTicketCategories();
  const question = message.question ?? '';
  const [category, setCategory] = useState('');
  const [details, setDetails] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionNote, setSuggestionNote] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  async function suggest() {
    if (question.trim().length < 3 || suggesting) return;
    setSuggesting(true);
    setSuggestionNote(null);
    try {
      const suggestion = readCategorySuggestion(await apiPost('/api/ai/classify', { text: question.slice(0, 800) }), labelOf);
      chooseCategory(suggestion.code);
      setSuggestionNote(suggestion.uncertain
        ? 'Not sure, so it chose Others. Change it if another type fits better.'
        : `Suggested ${suggestion.label}. ${suggestion.explanation}`);
    } catch {
      setSuggestionNote('Suggestion unavailable. Choose a type yourself.');
    } finally {
      setSuggesting(false);
    }
  }

  function chooseCategory(value: string) {
    setCategory(value);
    setCategoryError(null);
  }

  async function send() {
    if (sending || !message.response) return;
    setError(null);
    if (!category) { setCategoryError('Choose a request type.'); return; }
    setSending(true);
    try {
      const result = await apiPost<{ id: string }>('/api/ai/escalate', { queryId: message.response.queryId, category, details: details.trim() });
      const { data } = await supabase.from('advising_ticket_pipeline').select('id, reference_no').eq('id', result.id).maybeSingle();
      const label = requestReference((data as { id: string; reference_no: number | null } | null) ?? { id: result.id });
      onEscalated(message, { id: result.id, label });
      showToast('Sent to CAS staff', { description: `${label} is now Submitted. You will be notified when it changes.`, id: `ticket-${result.id}` });
    } catch (cause) {
      setError(describeError(cause, 'Your request was not sent. Try again; your text is kept.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={[styles.sheet, { maxHeight, backgroundColor: colors.card, borderColor: colors.border }]} contentContainerStyle={styles.sheetContent}>
      <View style={styles.sheetHead}>
        <Text {...heading(2)} style={[styles.sheetTitle, { color: colors.navy }]}>Send this question to CAS staff</Text>
        <Text style={[styles.sheetHint, { color: colors.textSecondary }]}>Your question and the assistant&apos;s reply are included. It becomes an advising request you can track.</Text>
      </View>
      <View style={[styles.quote, { backgroundColor: colors.surfaceMuted }]}>
        <Text style={[styles.sheetHint, { color: colors.text }]} numberOfLines={3}>{question}</Text>
      </View>
      <TextField label="Anything to add (optional)" value={details} onChangeText={setDetails} multiline maxLength={3000} placeholder="e.g. my student number, the subject code, or what you already tried" />
      <View style={styles.sheetRow}>
        <Text style={[styles.sheetLabel, { color: colors.navy }]}>Request type</Text>
        <ActionButton label="Suggest a type" size="sm" variant="ghost" icon={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} onPress={suggest} loading={suggesting} />
      </View>
      {suggestionNote ? <Text accessibilityLiveRegion="polite" style={[styles.sheetHint, { color: colors.textSecondary }]}>{suggestionNote}</Text> : null}
      <TicketCategoryPicker value={category} onChange={chooseCategory} disabled={sending} />
      {categoryError ? <FieldError message={categoryError} /> : null}
      {error ? <Notice tone="error" message={error} /> : null}
      <View style={styles.sheetActions}>
        <ActionButton label="Cancel" variant="secondary" onPress={onCancel} disabled={sending} />
        <ActionButton label="Send to CAS staff" icon={{ ios: 'paperplane', android: 'send', web: 'send' }} onPress={send} loading={sending} />
      </View>
    </ScrollView>
  );
}

export default function ChatbotScreen() {
  return (
    <RoleGuard allowed={['student', 'super_admin']} requireActive>
      <ChatbotScreenContent />
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  arrives: ARRIVES,
  pressed: { transform: [{ scale: 0.97 }] },
  messageList: { width: '100%', maxWidth: 880, alignSelf: 'center', paddingHorizontal: Spacing.three, paddingTop: Spacing.two, paddingBottom: Spacing.three, gap: 16 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 46 },
  suggestionChip: { flexShrink: 1, maxWidth: '100%', minHeight: 40, justifyContent: 'center', paddingHorizontal: 15, paddingVertical: 8, borderRadius: Radius.pill, borderWidth: 1 },
  suggestionText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '500' },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  messageRowUser: { flexDirection: 'row-reverse' },
  botAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  bubble: { flexShrink: 1, maxWidth: ReadableWidth, borderRadius: Radius.tile, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  assistantBubble: { borderWidth: 1, borderTopLeftRadius: 5 },
  userBubble: { borderBottomRightRadius: 5, marginLeft: 46 },
  messageText: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23 },
  sources: { gap: 8, paddingTop: 8, borderTopWidth: 1 },
  sourceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  sourceCopy: { flex: 1, gap: 1 },
  sourceTitle: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  sourceLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '500' },
  caveat: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 19 },
  feedbackRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 36 },
  feedbackPrompt: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  feedbackThanks: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  escalateRow: { gap: 10, paddingTop: 10, borderTopWidth: 1 },
  escalateText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  escalateButton: { alignSelf: 'flex-start' },
  ticketNotice: { borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  ticketNoticeText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  typingBubble: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: Radius.tile, borderTopLeftRadius: 5, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1 },
  typingText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  errorWrap: { width: '100%', maxWidth: 880, alignSelf: 'center', paddingHorizontal: Spacing.three, paddingBottom: 8 },
  sheet: { width: '100%', maxWidth: 848, alignSelf: 'center', flexGrow: 0, borderWidth: 1, borderRadius: Radius.card },
  sheetContent: { padding: 20, gap: 12 },
  sheetHead: { gap: 2 },
  sheetTitle: { fontFamily: Fonts.display, fontSize: 21, lineHeight: 28, fontWeight: '600', letterSpacing: -0.4 },
  sheetHint: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  quote: { borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetLabel: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  sheetActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: Spacing.two },
  composerDock: { width: '100%', paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  composer: { width: '100%', maxWidth: 880, alignSelf: 'center', gap: 4, padding: 10, borderRadius: 24, borderWidth: 1 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: { flex: 1, fontFamily: Fonts.sans, maxHeight: 120, minHeight: 46, borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 11, fontSize: 15, lineHeight: 20 },
  inputCount: { fontFamily: Fonts.sans, paddingHorizontal: 14, fontSize: TypeScale.caption, lineHeight: 18 },
  sendButton: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
