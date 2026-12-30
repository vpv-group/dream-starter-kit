import { Linking, View } from "react-native";

import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import type { InlineSpan } from "../markdown-lite";
import { parseMarkdown } from "../markdown-lite";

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
              span.code && "bg-background/60 font-mono text-[13px]",
            )}
          >
            {span.text}
          </Text>
        ),
      )}
    </>
  );
}

const HEADING = {
  1: "text-lg font-semibold",
  2: "text-base font-semibold",
  3: "text-[15px] font-semibold",
} as const;

export function Markdown({ text }: { text: string }) {
  const blocks = parseMarkdown(text);
  return (
    <View className="gap-2">
      {blocks.map((block, i) => {
        switch (block.type) {
          case "heading":
            return (
              <Text key={i} className={HEADING[block.level]}>
                <Spans spans={block.spans} />
              </Text>
            );
          case "code":
            return (
              <View key={i} className="bg-background/60 rounded-md p-2">
                <Text className="font-mono text-[13px]">{block.text}</Text>
              </View>
            );
          case "list":
            return (
              <View key={i} className="gap-1">
                {block.items.map((item, n) => (
                  <View key={n} className="flex-row gap-2">
                    <Text className="text-muted-foreground">
                      {block.ordered ? `${n + 1}.` : "•"}
                    </Text>
                    <Text className="flex-1 leading-5">
                      <Spans spans={item} />
                    </Text>
                  </View>
                ))}
              </View>
            );
          case "paragraph":
            return (
              <Text key={i} className="leading-5">
                <Spans spans={block.spans} />
              </Text>
            );
        }
      })}
    </View>
  );
}
