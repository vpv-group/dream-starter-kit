import type { ScrollViewInstance } from "react-native";
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { fetch as streamingFetch } from "expo/fetch";

import { Button } from "@acme/ui-native/button";
import { cn } from "@acme/ui-native/cn";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import type { ChatPaywallNotice, StreamingFetch } from "../index";
import {
  useChatConfig,
  useChatThreads,
  useStreamMessage,
  useThreadMessages,
} from "../index";
import { Markdown } from "./markdown";

// `EXPO_PUBLIC_*` is inlined by Metro at build time — literal reads only.
declare const process: { env: Record<string, string | undefined> };
const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? "";

/**
 * A chat thread on iOS and Android: the answer appears while it is written
 * (expo/fetch streams the body), Markdown is drawn, the keyboard never
 * covers the composer, and a member who is out of messages sees the
 * paywall's own words and when they can write again.
 */

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function Bubble({ role, text }: { role: string; text: string }) {
  const mine = role === "user";
  return (
    <View className={cn("my-1", mine ? "items-end" : "items-start")}>
      <View
        className={cn(
          "max-w-[88%] rounded-2xl px-3 py-2",
          mine ? "bg-primary" : "bg-muted",
        )}
      >
        {mine ? (
          <Text className="text-primary-foreground leading-5">{text}</Text>
        ) : (
          <Markdown text={text} />
        )}
      </View>
    </View>
  );
}

function PaywallCard({ notice }: { notice: ChatPaywallNotice }) {
  const url = /^https?:\/\//.test(notice.cta.url)
    ? notice.cta.url
    : `${API_BASE}${notice.cta.url}`;
  return (
    <View className="border-border bg-card gap-2 rounded-xl border p-3">
      <Text className="text-sm">{notice.message}</Text>
      {notice.renewsAt ? (
        <Text className="text-muted-foreground text-sm">
          You can send more messages at {timeOf(notice.renewsAt)}.
        </Text>
      ) : null}
      <Button
        title={notice.cta.label}
        variant="outline"
        onPress={() => void Linking.openURL(url)}
      />
    </View>
  );
}

export function ChatThreadScreen() {
  const { threadId } = useLocalSearchParams<{ threadId: string }>();
  const messages = useThreadMessages(threadId);
  const threads = useChatThreads();
  const config = useChatConfig(API_BASE);
  const turn = useStreamMessage(threadId, {
    apiBaseUrl: API_BASE,
    fetch: streamingFetch as unknown as StreamingFetch,
  });
  const [input, setInput] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);

  const title = threads.data?.find((t) => t.id === threadId)?.title ?? "Chat";
  const rows = (messages.data ?? []).filter(
    (m) => m.role === "user" || m.role === "assistant",
  );
  const status = config.data?.paywall ?? null;
  // Turned away just now, or already blocked when the screen opened.
  const blocked = turn.paywall ?? (status?.blocked ? status : null);
  const welcome = config.data?.welcome ?? null;
  const empty =
    messages.isSuccess && rows.length === 0 && turn.pendingText === null;

  useEffect(() => {
    scroll.current?.scrollToEnd({ animated: true });
  }, [rows.length, turn.partial, turn.pendingText]);

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || turn.isStreaming) return;
    setInput("");
    // A message that was not saved (the paywall, no connection, too many
    // requests) goes back to the composer.
    const outcome = await turn.send(clean);
    if (outcome === "paywall" || outcome === "unsent") setInput(clean);
  }

  return (
    <KeyboardAvoidingView
      className="bg-background flex-1"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={100}
    >
      <Stack.Screen options={{ title }} />
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="p-4 pb-2"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {empty && welcome ? (
          <View className="gap-3 py-8">
            <Text className="text-center text-xl font-semibold">
              {welcome.title}
            </Text>
            {welcome.text ? (
              <Text className="text-muted-foreground text-center text-sm">
                {welcome.text}
              </Text>
            ) : null}
            {blocked
              ? null
              : welcome.suggestions.map((s) => (
                  <Pressable
                    key={s}
                    accessibilityRole="button"
                    className="border-border bg-card rounded-xl border px-3 py-3"
                    onPress={() => void send(s)}
                  >
                    <Text className="text-sm">{s}</Text>
                  </Pressable>
                ))}
          </View>
        ) : null}
        {rows.map((m) => (
          <Bubble key={m.id} role={m.role} text={m.content} />
        ))}
        {turn.pendingText !== null ? (
          <Bubble role="user" text={turn.pendingText} />
        ) : null}
        {turn.isStreaming ? (
          turn.partial ? (
            <Bubble role="assistant" text={turn.partial} />
          ) : (
            <Text className="text-muted-foreground py-2 text-sm">
              Thinking…
            </Text>
          )
        ) : null}
        {turn.error ? (
          <Pressable accessibilityRole="button" onPress={turn.dismiss}>
            <Text className="text-destructive py-2 text-sm">
              {turn.error} Tap to dismiss.
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View className="border-border gap-2 border-t p-3">
        {blocked ? (
          <PaywallCard notice={blocked} />
        ) : (
          <>
            <View className="flex-row items-end gap-2">
              <Input
                className="max-h-32 flex-1"
                value={input}
                onChangeText={setInput}
                placeholder="Message…"
                multiline
                editable={!turn.isStreaming}
              />
              <Button
                title="Send"
                loading={turn.isStreaming}
                onPress={() => void send(input)}
              />
            </View>
            {status && !status.isPremium && status.remaining !== null ? (
              <Text className="text-muted-foreground text-xs">
                {status.remaining} free{" "}
                {status.remaining === 1 ? "message" : "messages"} left
                {status.periodLabel ? ` ${status.periodLabel}` : ""}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
