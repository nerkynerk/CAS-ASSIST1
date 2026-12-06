import { useState, type Ref } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { ActionButton, ARRIVES, Avatar, Notice, TextField } from '@/components/ui/academic-ui';
import { Fonts, Radius, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';
import { formatDateTime, type TicketStatus } from '@/lib/tickets';

export interface TicketMessage {
  id: string;
  author_id: string;
  author_role: 'student' | 'staff';
  kind: 'message' | 'info_request' | 'visit_request' | 'reply' | 'resolution';
  body: string;
  created_at: string;
  author: { display_name: string } | null;
}

const KIND_LABEL: Record<TicketMessage['kind'], string> = {
  message: 'Message',
  info_request: 'Information requested',
  visit_request: 'Office visit requested',
  reply: 'Reply',
  resolution: 'Official response',
};

/** The conversation between the student and CAS staff, oldest first. */
export function TicketThread({ messages, viewerId }: { messages: TicketMessage[]; viewerId: string | undefined }) {
  const { colors } = useAppTheme();
  const [loadedIds] = useState(() => new Set(messages.map(message => message.id)));
  if (messages.length === 0) {
    return <Text style={[styles.empty, { color: colors.textSecondary }]}>No messages yet.</Text>;
  }
  return (
    <View role="list" style={styles.thread}>
      {messages.map(message => {
        const mine = message.author_id === viewerId;
        const fromStaff = message.author_role === 'staff';
        const tint = message.kind === 'info_request' || message.kind === 'visit_request'
          ? { bg: colors.warningBg, text: colors.warning }
          : message.kind === 'resolution'
            ? { bg: colors.successBg, text: colors.success }
            : null;
        // Students cannot read staff profiles, so staff names appear only to staff.
        const name = message.author?.display_name;
        const author = mine ? 'You' : fromStaff ? (name ? `${name}, CAS office` : 'CAS office') : name ?? 'Student';
        return (
          <View key={message.id} role="listitem" style={[styles.message, !loadedIds.has(message.id) && styles.arrives]}>
            <Avatar name={name ?? (fromStaff ? 'CAS office' : mine ? 'You' : 'Student')} size={34} />
            <View style={styles.messageCopy}>
              <View style={styles.messageHead}>
                <Text style={[styles.messageAuthor, { color: colors.navy }]}>{author}</Text>
                <Text style={[styles.messageTime, { color: colors.textSecondary }]}>{formatDateTime(message.created_at)}</Text>
              </View>
              <View style={tint ? [styles.block, { backgroundColor: tint.bg }] : null}>
                {tint || message.kind === 'reply' ? (
                  <Text style={[styles.messageKind, { color: tint?.text ?? colors.textSecondary }]}>{KIND_LABEL[message.kind]}</Text>
                ) : null}
                <Text style={[styles.messageBody, { color: colors.text }]} selectable>{message.body}</Text>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

type StaffAction = 'message' | 'info_request' | 'resolve';

/** What the person viewing can write on this request. */
export function TicketComposer({ ticketId, status, role, onDone, inputRef }: {
  ticketId: string;
  status: TicketStatus;
  role: 'student' | 'staff';
  onDone: (message: string) => Promise<void>;
  /** Lets the status card's "Write your reply" put the cursor here. */
  inputRef?: Ref<TextInput>;
}) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<StaffAction | 'reply' | null>(null);
  const [confirmingResolve, setConfirmingResolve] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const text = draft.trim();

  if (status === 'resolved') return null;

  async function run(action: StaffAction | 'reply') {
    if (pending) return;
    const minimum = action === 'info_request' || action === 'resolve' ? 10 : 1;
    if (text.length < minimum) {
      setError(minimum > 1 ? 'Write at least 10 characters so the student knows exactly what is needed.' : 'Write a message first.');
      return;
    }
    setError(null);
    setPending(action);
    const rpc = action === 'reply' ? 'reply_to_ticket'
      : action === 'info_request' ? 'request_ticket_information'
        : action === 'resolve' ? 'resolve_advising_ticket'
          : 'post_ticket_message';
    const { error: rpcError } = await supabase.rpc(rpc, { p_ticket_id: ticketId, p_message: text });
    setPending(null);
    setConfirmingResolve(false);
    if (rpcError) {
      setError(describeError(rpcError, 'Your message was not sent. Your text is kept here; try again.'));
      return;
    }
    setDraft('');
    requestPushDelivery();
    await onDone(
      action === 'reply' ? (status === 'action_required' ? 'Reply sent. The request is back with CAS staff for evaluation.' : 'Message sent to CAS staff.')
        : action === 'info_request' ? 'Information requested. The request is now Action Required and the student was notified.'
          : action === 'resolve' ? 'Request resolved. The official response is recorded and the student was notified.'
            : 'Message sent. The student was notified.',
    );
  }

  if (role === 'student') {
    return (
      <View style={styles.composer}>
        <TextField
          label={status === 'action_required' ? 'Your reply to CAS staff' : 'Message CAS staff'}
          inputRef={inputRef}
          value={draft}
          onChangeText={setDraft}
          multiline
          maxLength={5000}
          placeholder={status === 'action_required' ? 'Answer what staff asked. Attach files below if they asked for documents.' : 'Add details or ask about your request.'}
        />
        {error ? <Notice tone="error" message={error} /> : null}
        <ActionButton
          label={status === 'action_required' ? 'Send reply' : 'Send message'}
          icon={{ ios: 'paperplane', android: 'send', web: 'send' }}
          onPress={() => run('reply')}
          loading={pending === 'reply'}
          disabled={!text}
          style={styles.send}
        />
      </View>
    );
  }

  const canRequestInfo = status === 'submitted' || status === 'under_evaluation';
  return (
    <View style={styles.composer}>
      <TextField
        label="Write to the student"
        inputRef={inputRef}
        value={draft}
        onChangeText={setDraft}
        multiline
        maxLength={5000}
        placeholder="Ask for what you need, give an update, or write the official response."
        hint="The student sees this message. Use internal notes for anything staff-only."
      />
      {error ? <Notice tone="error" message={error} /> : null}
      {confirmingResolve ? (
        <View style={[styles.confirm, styles.arrives, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.confirmText, { color: colors.navy }]}>
            Resolve with this message as the official response? This closes the request; only authorized staff record outcomes.
          </Text>
          <View style={styles.actions}>
            <ActionButton label="Keep editing" variant="secondary" size="sm" onPress={() => setConfirmingResolve(false)} disabled={Boolean(pending)} />
            <ActionButton label="Resolve request" size="sm" onPress={() => run('resolve')} loading={pending === 'resolve'} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <ActionButton label="Send message" variant="secondary" size="sm" onPress={() => run('message')} loading={pending === 'message'} disabled={!text || Boolean(pending)} />
          {canRequestInfo ? (
            <ActionButton label="Request information" variant={status === 'under_evaluation' ? 'primary' : 'secondary'} size="sm" onPress={() => run('info_request')} loading={pending === 'info_request'} disabled={!text || Boolean(pending)} />
          ) : null}
          <ActionButton
            label="Resolve with this response"
            variant="secondary"
            size="sm"
            onPress={() => {
              if (text.length < 10) { setError('Write the official response (at least 10 characters) before resolving.'); return; }
              setError(null);
              setConfirmingResolve(true);
            }}
            disabled={!text || Boolean(pending)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  arrives: ARRIVES,
  empty: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
  thread: { gap: Spacing.three, marginTop: Spacing.two },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  messageCopy: { flex: 1, minWidth: 0, gap: 3 },
  messageHead: { flexDirection: 'row', alignItems: 'baseline', columnGap: 10, flexWrap: 'wrap' },
  messageAuthor: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  messageTime: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  block: { borderRadius: Radius.control, paddingHorizontal: 14, paddingVertical: 10, marginTop: 4, gap: 2 },
  messageKind: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18, fontWeight: '600' },
  messageBody: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 23, maxWidth: ReadableWidth },
  composer: { gap: 12, marginTop: Spacing.three },
  send: { alignSelf: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  confirm: { borderWidth: 1, borderRadius: Radius.control, padding: 14, gap: 12 },
  confirmText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 21, maxWidth: ReadableWidth },
});
