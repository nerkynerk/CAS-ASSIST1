import { StyleSheet, Text, View } from 'react-native';

import { heading } from '@/components/ui/academic-ui';
import { Fonts, ReadableWidth, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] };

/** The small Markdown subset knowledge documents use: ## headings, paragraphs and lists. */
export function parseDocumentBody(body: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (/^#\s/.test(line)) { flush(); continue; }
    const heading = line.match(/^#{2,4}\s+(.*)$/);
    if (heading) { flush(); blocks.push({ kind: 'heading', text: heading[1]! }); continue; }
    const item = line.match(/^(?:([-*])|(\d+)\.)\s+(.*)$/);
    if (item) {
      flush();
      const ordered = Boolean(item[2]);
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'list' && last.ordered === ordered) last.items.push(item[3]!);
      else blocks.push({ kind: 'list', ordered, items: [item[3]!] });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

export function DocumentBody({ body }: { body: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.body}>
      {parseDocumentBody(body).map((block, index) => {
        if (block.kind === 'heading') {
          return <Text key={index} {...heading(3)} style={[styles.heading, { color: colors.navy }]}>{block.text}</Text>;
        }
        if (block.kind === 'paragraph') {
          return <Text key={index} selectable style={[styles.paragraph, { color: colors.text }]}>{block.text}</Text>;
        }
        return (
          <View key={index} style={styles.list}>
            {block.items.map((item, position) => (
              <View key={position} style={styles.item}>
                <Text style={[styles.marker, { color: colors.textSecondary }]}>{block.ordered ? `${position + 1}.` : '•'}</Text>
                <Text selectable style={[styles.paragraph, styles.itemText, { color: colors.text }]}>{item}</Text>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: Spacing.two, maxWidth: ReadableWidth },
  heading: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 22, fontWeight: '600', marginTop: Spacing.one },
  paragraph: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 24 },
  list: { gap: 4 },
  item: { flexDirection: 'row', gap: 8 },
  marker: { fontFamily: Fonts.sans, fontSize: TypeScale.body, lineHeight: 24, minWidth: 18, fontVariant: ['tabular-nums'] },
  itemText: { flex: 1 },
});
