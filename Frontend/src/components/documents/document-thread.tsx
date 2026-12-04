import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TicketThread, type TicketMessage } from '@/components/tickets/ticket-thread';
import { ActionButton, Notice, TextField } from '@/components/ui/academic-ui';
import { Disclosure } from '@/components/ui/disclosure';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Spacing } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import { describeError } from '@/lib/errors';
import { requestPushDelivery } from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

type DocumentMessageRow = {
  id: string;
  author_id: string;
  author_role: 'student' | 'staff';
  body: string;
  created_at: string;
};

/**
 * Messages between the student and CAS staff on one document request. Collapsed until opened;
 * row-level security limits it to the owning student and authorized staff, and writing goes through
 * post_document_request_message.
 */
export function DocumentRequestThread({ requestId, viewerId, closed, onSent }: {
  requestId: string;
  viewerId: string | undefined;
  closed: boolean;
  onSent?: () => void;
}) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<TicketMessage[] | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from('document_request_messages')
      .select('id, author_id, author_role, body, created_at')
      .eq('request_id', requestId)
      .order('created_at', { ascending: true });
    if (loadError) {
      setError(describeError(loadError, 'Messages could not be loaded. Try again.'));
      return;
    }
    setError(null);
    setMessages(((data as DocumentMessageRow[] | null) ?? []).map(row => ({ ...row, kind: 'message' as const, author: null })));
  }, [requestId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    setError(null);
    const { error: sendError } = await supabase.rpc('post_document_request_message', { p_request_id: requestId, p_message: text });
    setSending(false);
    if (sendError) {
      setError(describeError(sendError, 'The message was not sent. Try again.'));
      return;
    }
    setDraft('');
    requestPushDelivery();
    await load();
    onSent?.();
  }

  return (
    <View style={styles.wrap}>
      <ActionButton
        label={open ? 'Hide messages' : 'Messages'}
        variant="ghost"
        size="sm"
        flush
        icon={{ ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' }}
        aria-expanded={open}
        onPress={() => setOpen(value => !value)}
      />
      <Disclosure open={open} gap={Spacing.two}>
        <View style={[styles.box, { borderTopColor: colors.border }]}>
          {error ? <Notice tone="error" message={error} /> : null}
          {messages === null
            ? error ? null : <SkeletonRows rows={2} avatar label="Loading messages" />
            : <TicketThread messages={messages} viewerId={viewerId} />}
          {closed ? null : (
            <>
              <TextField label="Message" value={draft} onChangeText={setDraft} placeholder="Write a message" maxLength={2000} multiline />
              <ActionButton label="Send" size="sm" onPress={() => { void send(); }} loading={sending} disabled={!draft.trim() || sending} style={styles.send} />
            </>
          )}
        </View>
      </Disclosure>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  box: { gap: 12, borderTopWidth: 1, paddingTop: 12 },
  send: { alignSelf: 'flex-start' },
});
