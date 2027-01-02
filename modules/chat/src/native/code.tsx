import { ScrollView, View } from "react-native";
import { useTheme } from "expo-router";

import { Text } from "@acme/ui-native/text";

import type { TokenKind } from "../highlight";
import { highlight } from "../highlight";
import { CopyButton } from "./copy";
import { QUIET } from "./icon";

const LIGHT: Partial<Record<TokenKind, string>> = {
  comment: "#6A737D",
  string: "#0A6847",
  number: "#9A4A00",
  keyword: "#8027B4",
};
const DARK: Partial<Record<TokenKind, string>> = {
  comment: QUIET,
  string: "#8FD9A8",
  number: "#F2B27A",
  keyword: "#CBA6F7",
};

export function CodeText({
  code,
  language,
  size = 15,
}: {
  code: string;
  language?: string;
  size?: number;
}) {
  const { dark } = useTheme();
  const palette = dark ? DARK : LIGHT;
  return (
    <Text
      selectable
      className="font-mono"
      style={{ fontSize: size, lineHeight: Math.round(size * 1.45) }}
    >
      {highlight(code, language).map((token, i) =>
        palette[token.kind] ? (
          <Text key={i} style={{ color: palette[token.kind] }}>
            {token.text}
          </Text>
        ) : (
          token.text
        ),
      )}
    </Text>
  );
}

/** Code inside an answer: it scrolls sideways and has its own copy button. */
export function CodeBlock({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  return (
    <View className="bg-background/60 rounded-2xl">
      <View className="flex-row items-center justify-between pl-4">
        <Text className="text-muted-foreground text-[13px]">
          {language || "Code"}
        </Text>
        <CopyButton text={code} label="Copy code" size={16} />
      </View>
      <ScrollView
        horizontal
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 14 }}
      >
        <CodeText code={code} language={language} />
      </ScrollView>
    </View>
  );
}
