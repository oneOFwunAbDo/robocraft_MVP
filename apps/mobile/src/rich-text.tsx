import { Text, type TextStyle, View } from 'react-native';
import { theme as t, type } from './theme';

/** The little Markdown Friday writes: **bold**, "- " bullets and "1. " lists. Nothing else. */
export function RichText({ text, style }: { text: string; style?: TextStyle }) {
  const lines = text.replace(/\r/g, '').split('\n');
  return (
    <View style={{ gap: 6 }}>
      {lines.map((line, i) => {
        const key = `${i}:${line.slice(0, 12)}`;
        if (!line.trim())
          return lines[i - 1]?.trim() ? <View key={key} style={{ height: 2 }} /> : null;
        const bullet = /^\s*[-•*]\s+(.*)$/.exec(line);
        const numbered = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
        const marker = bullet ? '•' : numbered ? `${numbered[1]}.` : null;
        const body = bullet?.[1] ?? numbered?.[2] ?? line;
        if (!marker) return <Inline key={key} text={body} style={style} />;
        return (
          <View key={key} style={{ flexDirection: 'row', gap: 8, paddingLeft: 2 }}>
            <Text style={[type.body, style, { color: t.muted, minWidth: 14 }]}>{marker}</Text>
            <View style={{ flex: 1 }}>
              <Inline text={body} style={style} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Inline({ text, style }: { text: string; style?: TextStyle }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text style={[type.body, { color: t.ink }, style]} selectable>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed string
          <Text key={i} style={{ fontWeight: '700' }}>
            {p.slice(2, -2)}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}
