import { useEffect, useState } from "react";
import { Animated, Image, Linking, Pressable, View } from "react-native";

import { APP_NAME } from "@acme/config";
import { Button } from "@acme/ui-native/button";
import { Text } from "@acme/ui-native/text";

import type { LiveDocument } from "../document-stream";
import type { ChatPaywallNotice } from "../index";
import type { MessageItem } from "../parts";
import type { OpenDocument } from "./cards";
import { dayLabel, renewsAtText, timeLabel } from "../conversation";
import {
  ApprovalCard,
  DocumentCard,
  SuggestionsCard,
  WeatherCard,
} from "./cards";
import { QUIET } from "./icon";
import { Markdown } from "./markdown";

/** Hold a message to copy, edit or rate it; VoiceOver offers it by name. */
function holdFor(onActions: () => void) {
  return {
    onLongPress: onActions,
    accessibilityActions: [
      { name: "longpress", label: "More options" },
    ] as const,
    onAccessibilityAction: onActions,
  };
}

/** What the member wrote, with its photos above it, on the right. */
export function Mine({
  items,
  onActions,
}: {
  items: MessageItem[];
  onActions: () => void;
}) {
  return (
    <View className="items-end gap-1.5">
      {items.map((item) =>
        item.type === "photo" ? (
          <Image
            key={item.key}
            source={{ uri: item.url }}
            accessibilityLabel="Photo you sent"
            accessibilityIgnoresInvertColors
            className="bg-secondary"
            style={{ width: 220, height: 220, borderRadius: 20 }}
          />
        ) : item.type === "text" ? (
          <Pressable
            key={item.key}
            {...holdFor(onActions)}
            className="bg-primary/25 rounded-[20px] px-4 py-2.5"
            style={{ maxWidth: "82%" }}
          >
            <Text className="text-[17px] leading-6">{item.text}</Text>
          </Pressable>
        ) : null,
      )}
    </View>
  );
}

/** The assistant's side: bubbles as wide as their words, and its cards. */
export function Answer({
  items,
  live,
  canAnswer,
  onAnswer,
  onOpen,
  onActions,
}: {
  items: MessageItem[];
  /** The document being written in this message, if any. */
  live: LiveDocument | null;
  canAnswer: boolean;
  onAnswer: (approvalId: string, approved: boolean) => void;
  onOpen: (document: OpenDocument) => void;
  onActions: () => void;
}) {
  return (
    <View className="items-start gap-1.5">
      {items.map((item) => {
        switch (item.type) {
          case "text":
            return (
              <Pressable
                key={item.key}
                {...holdFor(onActions)}
                className="bg-secondary rounded-[20px] px-4 py-2.5"
                style={{ maxWidth: "94%" }}
              >
                <Markdown text={item.text} />
              </Pressable>
            );
          case "document":
            return (
              <DocumentCard
                key={item.key}
                item={item}
                // A new document's stream names it; a rewrite's doesn't.
                live={
                  live &&
                  (live.id === null) === (item.action !== "create") &&
                  (item.working || live.id === item.id)
                    ? live
                    : null
                }
                onOpen={onOpen}
              />
            );
          case "suggestions":
            return (
              <SuggestionsCard key={item.key} item={item} onOpen={onOpen} />
            );
          case "approval":
            return (
              <ApprovalCard
                key={item.key}
                item={item}
                canAnswer={canAnswer}
                onAnswer={onAnswer}
              />
            );
          case "weather":
            return <WeatherCard key={item.key} weather={item.weather} />;
          case "photo":
            return null;
        }
      })}
    </View>
  );
}

/** Three dots while the answer is on its way, or words when it is slow. */
export function Typing({ status }: { status: string | null }) {
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(beat, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [beat]);
  return (
    <View
      accessible
      accessibilityLabel={status ?? `${APP_NAME} is writing`}
      accessibilityLiveRegion="polite"
      className="bg-secondary min-h-11 flex-row items-center gap-1.5 self-start rounded-[20px] px-4"
    >
      {status ? (
        <Text className="text-muted-foreground text-[15px]">{status}</Text>
      ) : (
        [0, 1, 2].map((dot) => (
          <Animated.View
            key={dot}
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: QUIET,
              opacity: beat.interpolate({
                inputRange: [0, 0.15 + dot * 0.2, 0.35 + dot * 0.2, 1],
                outputRange: [0.35, 1, 0.35, 0.35],
              }),
            }}
          />
        ))
      )}
    </View>
  );
}

/** "Today 7:50 AM", centered between two messages. */
export function Moment({ at }: { at: string }) {
  return (
    <Text className="text-muted-foreground py-3 text-center text-[13px] font-medium">
      {dayLabel(at)} {timeLabel(at)}
    </Text>
  );
}

export function PaywallCard({
  notice,
  siteUrl,
  onFollow,
}: {
  notice: ChatPaywallNotice;
  siteUrl: string;
  /** The button was used (counted in the chat's activity numbers). */
  onFollow: () => void;
}) {
  const url = /^https?:\/\//.test(notice.cta.url)
    ? notice.cta.url
    : `${siteUrl}${notice.cta.url}`;
  return (
    <View className="border-border bg-card gap-2 rounded-[28px] border p-5">
      <Text className="text-[15px]">{notice.message}</Text>
      {notice.renewsAt ? (
        <Text className="text-muted-foreground text-[15px]">
          You can send more messages {renewsAtText(notice.renewsAt)}.
        </Text>
      ) : null}
      <Button
        title={notice.cta.label}
        variant="outline"
        className="rounded-full"
        onPress={() => {
          onFollow();
          void Linking.openURL(url);
        }}
      />
    </View>
  );
}
