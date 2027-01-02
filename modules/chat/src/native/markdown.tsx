import { memo, useState } from "react";
import { Linking, ScrollView, View } from "react-native";

import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import type { InlineSpan } from "../markdown-lite";
import { parseMarkdown } from "../markdown-lite";
import { CodeBlock } from "./code";
import { WebBlock } from "./web-block";

/** An answer's Markdown, drawn with plain <Text> (src/markdown-lite.ts). */

function Spans({ spans }: { spans: InlineSpan[] }) {
  return (
    <>
      {spans.map((span, i) =>
        span.href ? (
          <Text
            key={i}
            accessibilityRole="link"
            className="text-primary underline"
            onPress={() => void Linking.openURL(span.href ?? "")}
          >
            {span.text}
          </Text>
        ) : (
          <Text
            key={i}
            className={cn(
              span.bold && "font-semibold",
              span.italic && "italic",
              span.strike && "line-through",
              span.code && "bg-background/60 font-mono text-[15px]",
            )}
          >
            {span.text}
          </Text>
        ),
      )}
    </>
  );
}

const BODY = "text-[17px] leading-6";
const HEADING = {
  1: "text-[22px] leading-7 font-semibold",
  2: "text-[19px] leading-7 font-semibold",
  3: "text-[17px] leading-6 font-semibold",
} as const;

/** A diagram or formula, or its source while that can't be drawn. */
function Drawing({
  kind,
  source,
}: {
  kind: "mermaid" | "math";
  source: string;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <CodeBlock code={source} language={kind} />
  ) : (
    <WebBlock kind={kind} source={source} onFailed={() => setFailed(true)} />
  );
}

function Table({
  header,
  rows,
}: {
  header: InlineSpan[][];
  rows: InlineSpan[][][];
}) {
  // Columns as wide as their longest cell, so every row lines up.
  const width = header.map((cell, column) => {
    const longest = Math.max(
      ...[cell, ...rows.map((row) => row[column] ?? [])].map((spans) =>
        spans.reduce((n, span) => n + span.text.length, 0),
      ),
    );
    return Math.min(220, Math.max(64, longest * 8.5 + 24));
  });
  return (
    <ScrollView horizontal>
      <View>
        {[header, ...rows].map((row, r) => (
          <View
            key={r}
            className={cn("flex-row", r > 0 && "border-border border-t")}
          >
            {row.map((cell, column) => (
              <Text
                key={column}
                className={cn(
                  "py-2 pr-4 text-[15px] leading-5",
                  r === 0 && "font-semibold",
                )}
                style={{ width: width[column] }}
              >
                <Spans spans={cell} />
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const blocks = parseMarkdown(text);
  return (
    <View className="gap-3">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading":
            return (
              <Text
                key={i}
                accessibilityRole="header"
                className={HEADING[block.level]}
              >
                <Spans spans={block.spans} />
              </Text>
            );
          case "code":
            return block.language === "mermaid" && !block.open ? (
              <Drawing key={i} kind="mermaid" source={block.text} />
            ) : (
              <CodeBlock key={i} code={block.text} language={block.language} />
            );
          case "math":
            return <Drawing key={i} kind="math" source={block.text} />;
          case "rule":
            return <View key={i} className="border-border border-t" />;
          case "quote":
            return (
              <View key={i} className="border-border border-l-2 pl-3">
                <Text className={cn(BODY, "text-muted-foreground")}>
                  <Spans spans={block.spans} />
                </Text>
              </View>
            );
          case "table":
            return <Table key={i} header={block.header} rows={block.rows} />;
          case "list":
            return (
              <View key={i} className="gap-2">
                {block.items.map((item, n) => (
                  <View key={n} className="flex-row gap-3 pl-1">
                    <Text className={BODY}>
                      {block.ordered ? `${n + 1}.` : "•"}
                    </Text>
                    <Text className={cn(BODY, "flex-1")}>
                      <Spans spans={item} />
                    </Text>
                  </View>
                ))}
              </View>
            );
          case "paragraph":
            return (
              <Text key={i} className={BODY}>
                <Spans spans={block.spans} />
              </Text>
            );
        }
      })}
    </View>
  );
});
