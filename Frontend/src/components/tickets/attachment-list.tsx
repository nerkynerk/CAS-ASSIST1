import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableStateCallbackType } from 'react-native';

import { AcademicIcon, ActionButton, ARRIVES, INTERACTIVE_TRANSITION, Notice } from '@/components/ui/academic-ui';
import { Skeleton } from '@/components/ui/skeleton';
import { Fonts, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';
import {
  ATTACHMENT_TYPES,
  MAX_ATTACHMENTS,
  attachmentProblem,
  formatBytes,
  listTicketAttachments,
  openTicketAttachment,
  uploadTicketAttachment,
  type TicketAttachment,
} from '@/lib/attachments';
import { describeError } from '@/lib/errors';
import { pickFile } from '@/lib/file-picker';
import type { PickedFile } from '@/lib/file-picker-types';
import { formatDateTime } from '@/lib/tickets';

const ACCEPT = Object.keys(ATTACHMENT_TYPES);
const TYPES_HINT = 'PDF, JPG, PNG, WEBP or DOCX, up to 10 MB each.';

function FileRow({ name, meta, onPress, onRemove, justAdded = false }: {
  name: string;
  meta: string;
  onPress?: () => void;
  onRemove?: () => void;
  justAdded?: boolean;
}) {
  const { colors } = useAppTheme();
  const content = (
    <>
      <View style={[styles.fileIcon, { backgroundColor: colors.softBlue }]}>
        <AcademicIcon name={{ ios: 'doc', android: 'description', web: 'description' }} size={17} color={colors.navy} />
      </View>
      <View style={styles.fileCopy}>
        <Text style={[styles.fileName, { color: colors.navy }]} numberOfLines={2}>{name}</Text>
        <Text style={[styles.fileMeta, { color: colors.textSecondary }]}>{meta}</Text>
      </View>
    </>
  );
  return (
    <View style={[styles.fileRow, justAdded && styles.arrives, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="link"
          style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.fileMain, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.surfaceMuted }, state.pressed && styles.pressed]}>
          {content}
        </Pressable>
      ) : <View style={styles.fileMain}>{content}</View>}
      {onRemove ? (
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${name}`}
          hitSlop={8}
          style={(state: PressableStateCallbackType & { hovered?: boolean }) => [styles.remove, INTERACTIVE_TRANSITION, state.hovered && { backgroundColor: colors.muted }, state.pressed && styles.pressed]}>
          <AcademicIcon name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} color={colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Files chosen while writing a new request; uploaded after the request exists. */
export function AttachmentPickerList({ files, onChange, max, disabled }: {
  files: PickedFile[];
  onChange: (files: PickedFile[]) => void;
  max: number;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  const [problem, setProblem] = useState<string | null>(null);

  async function add() {
    setProblem(null);
    try {
      const file = await pickFile(ACCEPT);
      if (!file) return;
      const reason = attachmentProblem(file);
      if (reason) { setProblem(reason); return; }
      onChange([...files, file]);
    } catch {
      setProblem('That file could not be opened. Try another file.');
    }
  }

  return (
    <View style={styles.wrap}>
      {files.map((file, index) => (
        <FileRow
          key={`${file.name}-${index}`}
          name={file.name}
          meta={formatBytes(file.size)}
          justAdded
          onRemove={disabled ? undefined : () => onChange(files.filter((_, position) => position !== index))}
        />
      ))}
      {problem ? <Notice tone="error" message={problem} /> : null}
      {files.length < max ? (
        <ActionButton label="Add a file" variant="secondary" size="sm" icon={{ ios: 'paperclip', android: 'attach_file', web: 'attach_file' }} onPress={add} disabled={disabled} style={styles.addButton} />
      ) : null}
      <Text style={[styles.hint, { color: colors.textSecondary }]}>{TYPES_HINT}</Text>
    </View>
  );
}

/** Files on an existing request, with signed-link downloads and uploads while it is open. */
export function TicketAttachments({ ticketId, canUpload, refreshKey, onUploaded }: {
  ticketId: string;
  canUpload: boolean;
  refreshKey?: string;
  onUploaded?: () => void;
}) {
  const { colors } = useAppTheme();
  const [items, setItems] = useState<TicketAttachment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await listTicketAttachments(ticketId));
      setError(null);
    } catch (cause) {
      setItems([]);
      setError(describeError(cause, 'Files could not be loaded. Try again.'));
    }
  }, [ticketId]);

  useEffect(() => { void load(); }, [load, refreshKey]);

  async function upload() {
    setError(null);
    try {
      const file = await pickFile(ACCEPT);
      if (!file) return;
      const reason = attachmentProblem(file);
      if (reason) { setError(reason); return; }
      setUploading(true);
      await uploadTicketAttachment(ticketId, file);
      await load();
      onUploaded?.();
    } catch (cause) {
      setError(describeError(cause, 'The file was not attached. Try again.'));
    } finally {
      setUploading(false);
    }
  }

  async function open(item: TicketAttachment) {
    setError(null);
    try {
      await openTicketAttachment(item.storage_path);
    } catch (cause) {
      setError(describeError(cause, 'The file could not be opened. Try again.'));
    }
  }

  if (items === null) return <View role="status" aria-label="Loading files"><Skeleton height={52} radius={Radius.control} /></View>;

  return (
    <View style={styles.wrap}>
      {items.length === 0 ? (
        error ? null : <Text style={[styles.empty, { color: colors.textSecondary }]}>No files attached.</Text>
      ) : items.map(item => (
        <FileRow
          key={item.id}
          name={item.original_name}
          meta={`${formatBytes(item.size_bytes)}, added by ${item.uploaded_by?.display_name ?? 'CAS Assist'} ${formatDateTime(item.created_at)}`}
          onPress={() => { void open(item); }}
        />
      ))}
      {error ? <Notice tone="error" message={error} /> : null}
      {canUpload && items.length < MAX_ATTACHMENTS ? (
        <>
          <ActionButton label="Attach a file" variant="secondary" size="sm" icon={{ ios: 'paperclip', android: 'attach_file', web: 'attach_file' }} onPress={upload} loading={uploading} style={styles.addButton} />
          <Text style={[styles.hint, { color: colors.textSecondary }]}>{TYPES_HINT} Files cannot be removed once attached.</Text>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  arrives: ARRIVES,
  wrap: { gap: Spacing.two },
  fileRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: Radius.control, overflow: 'hidden' },
  fileMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 10 },
  fileIcon: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  fileCopy: { flex: 1, minWidth: 0, gap: 1 },
  fileName: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 21, fontWeight: '600' },
  fileMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  remove: { width: 36, height: 36, borderRadius: 18, marginRight: 6, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.985 }] },
  addButton: { alignSelf: 'flex-start' },
  hint: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 18 },
  empty: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20 },
});
