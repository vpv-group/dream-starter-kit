import { useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { useHasModSlot } from "@acme/mod-kit/react";
import { Button } from "@acme/ui-native/button";
import { Input } from "@acme/ui-native/input";
import { Text } from "@acme/ui-native/text";

import { shortCaseNumber, timeAgo } from "../format";
import {
  messageOf,
  useAddCaseComment,
  useCase,
  useCases,
  useCreateCase,
  useCreateThread,
  useMessages,
  useSendMessage,
  useThread,
  useThreads,
} from "../hooks/use-portal";
import { PORTAL_PATHS } from "../paths";
import { PREVIEW_READ_ONLY } from "../preview";
import {
  messageSchema,
  newThreadSchema,
  newTicketSchema,
  replySchema,
} from "../validators/portal";
import { PortalGate, StatusPill } from "./shared";

/** Home: open tickets, what waits on the client, quick actions. */
export function ClientPortalScreen() {
  const router = useRouter();
  const open = useCases("open", "", 5);
  const waitingCases = useCases("waiting", "", 1);
  const threads = useThreads();
  // Projects fills this slot, so it says whether Projects is installed; its
  // own screen is /a/projects.
  const hasProjects = useHasModSlot("client-portal.projects");
  return (
    <PortalGate>
      {(me) => {
        const rows = open.data?.rows ?? [];
        const total = open.data?.total ?? 0;
        const waiting = waitingCases.data?.total ?? 0;
        const unread = (threads.data ?? []).reduce((n, t) => n + t.unread, 0);
        return (
          <ScrollView
            className="bg-background flex-1"
            contentContainerClassName="gap-4 p-4"
          >
            <Stack.Screen options={{ title: "Support" }} />
            <Text className="text-xl font-bold">
              Welcome back
              {me.client?.first_name ? `, ${me.client.first_name}` : ""}
            </Text>
            <View className="flex-row gap-3">
              <Tile
                label="Open tickets"
                value={total}
                onPress={() => router.push(PORTAL_PATHS.tickets)}
              />
              <Tile
                label="Waiting on you"
                value={waiting}
                onPress={() => router.push(PORTAL_PATHS.tickets)}
              />
            </View>
            {hasProjects ? (
              <Button
                title="Projects"
                variant="outline"
                onPress={() => router.push(PORTAL_PATHS.projects)}
              />
            ) : null}
            {me.features.messaging ? (
              <Tile
                label="Unread messages"
                value={unread}
                onPress={() => router.push(PORTAL_PATHS.messages)}
              />
            ) : null}
            <Text className="mt-2 font-semibold">Recent tickets</Text>
            {rows.slice(0, 5).map((c) => (
              <Pressable
                key={c.id}
                className="border-border gap-1 border-b py-3"
                onPress={() =>
                  router.push(`${PORTAL_PATHS.tickets}/${c.id}` as never)
                }
              >
                <Text className="font-medium">{c.subject}</Text>
                <View className="flex-row items-center gap-2">
                  <StatusPill status={c.status} />
                  <Text className="text-muted-foreground text-xs">
                    {timeAgo(c.last_activity_at)}
                  </Text>
                </View>
              </Pressable>
            ))}
            <Button
              title="All tickets"
              variant="outline"
              onPress={() => router.push(PORTAL_PATHS.tickets)}
            />
          </ScrollView>
        );
      }}
    </PortalGate>
  );
}

function Tile({
  label,
  value,
  onPress,
}: {
  label: string;
  value: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      className="border-border flex-1 rounded-xl border p-4"
      onPress={onPress}
    >
      <Text className="text-muted-foreground text-xs">{label}</Text>
      <Text className="text-2xl font-semibold">{value}</Text>
    </Pressable>
  );
}

/** Tickets list with an inline "new ticket" form. */
export function PortalTicketsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<"open" | "closed">("open");
  const cases = useCases(filter, "", 100);
  const create = useCreateCase();
  const [composing, setComposing] = useState(false);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const parsed = newTicketSchema.safeParse({ subject, description });
    if (!parsed.success)
      return setError(parsed.error.issues[0]?.message ?? "Check the form");
    create.mutate(
      { subject: parsed.data.subject, description: parsed.data.description },
      {
        onSuccess: (res) => {
          setComposing(false);
          setSubject("");
          setDescription("");
          router.push(`${PORTAL_PATHS.tickets}/${res.id}` as never);
        },
        onError: (e) => setError(messageOf(e)),
      },
    );
  };

  return (
    <PortalGate>
      {() => (
        <View className="bg-background flex-1">
          <Stack.Screen options={{ title: "Tickets" }} />
          <View className="flex-row gap-2 p-4 pb-2">
            <Button
              title="Open"
              variant={filter === "open" ? "default" : "outline"}
              onPress={() => setFilter("open")}
            />
            <Button
              title="Closed"
              variant={filter === "closed" ? "default" : "outline"}
              onPress={() => setFilter("closed")}
            />
            <Button
              title="New"
              variant="ghost"
              onPress={() => setComposing((c) => !c)}
            />
          </View>
          {composing ? (
            <View className="gap-2 px-4 pb-2">
              <Input
                placeholder="Subject"
                value={subject}
                onChangeText={setSubject}
              />
              <Input
                placeholder="What do you need?"
                value={description}
                onChangeText={setDescription}
                multiline
                className="min-h-24"
              />
              {error ? (
                <Text className="text-destructive text-sm">{error}</Text>
              ) : null}
              <Button
                title={create.isPending ? "Creating…" : "Create ticket"}
                disabled={create.isPending}
                onPress={submit}
              />
            </View>
          ) : null}
          <FlatList
            data={cases.data?.rows ?? []}
            keyExtractor={(c) => c.id}
            contentContainerClassName="px-4"
            refreshing={cases.isFetching}
            onRefresh={() => void cases.refetch()}
            ListEmptyComponent={
              <Text className="text-muted-foreground py-6">
                {cases.isLoading ? "Loading…" : "No tickets here."}
              </Text>
            }
            renderItem={({ item }) => (
              <Pressable
                className="border-border gap-1 border-b py-3"
                onPress={() =>
                  router.push(`${PORTAL_PATHS.tickets}/${item.id}` as never)
                }
              >
                <Text className="font-medium">{item.subject}</Text>
                <View className="flex-row items-center gap-2">
                  <StatusPill status={item.status} />
                  <Text className="text-muted-foreground text-xs">
                    {shortCaseNumber(item.case_number)} ·{" "}
                    {timeAgo(item.last_activity_at)}
                  </Text>
                </View>
              </Pressable>
            )}
          />
        </View>
      )}
    </PortalGate>
  );
}

/** One ticket: description, published replies, reply box. */
export function PortalTicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ticket = useCase(id);
  const reply = useAddCaseComment(id);
  const [body, setBody] = useState("");
  const send = () => {
    const parsed = replySchema.safeParse(body);
    if (!parsed.success) return;
    reply.mutate(parsed.data, { onSuccess: () => setBody("") });
  };
  return (
    <PortalGate>
      {() => (
        <KeyboardAvoidingView
          className="bg-background flex-1"
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Stack.Screen
            options={{
              title: ticket.data
                ? shortCaseNumber(ticket.data.case_number)
                : "Ticket",
            }}
          />
          <ScrollView contentContainerClassName="gap-3 p-4">
            {ticket.data ? (
              <>
                <Text className="text-lg font-semibold">
                  {ticket.data.subject}
                </Text>
                <StatusPill status={ticket.data.status} />
                {ticket.data.description ? (
                  <Text className="text-muted-foreground">
                    {ticket.data.description}
                  </Text>
                ) : null}
                {ticket.data.timeline.map((t) => (
                  <View
                    key={t.id}
                    className={`gap-1 rounded-lg border p-3 ${t.author_kind === "staff" ? "border-border bg-muted" : "border-border"}`}
                  >
                    <Text className="text-xs font-semibold">
                      {t.author_kind === "staff"
                        ? `${t.author_name ?? "Support"} · Support`
                        : (t.author_name ?? "You")}{" "}
                      · {timeAgo(t.at)}
                    </Text>
                    <Text>{t.body}</Text>
                  </View>
                ))}
              </>
            ) : (
              <Text className="text-muted-foreground">
                {ticket.isError ? messageOf(ticket.error) : "Loading…"}
              </Text>
            )}
          </ScrollView>
          {ticket.data?.can_reply ? (
            <View className="border-border flex-row items-end gap-2 border-t p-3">
              <Input
                className="flex-1"
                placeholder="Write a reply…"
                value={body}
                onChangeText={setBody}
                multiline
              />
              <Button
                title="Send"
                disabled={!body.trim() || reply.isPending}
                onPress={send}
              />
            </View>
          ) : null}
        </KeyboardAvoidingView>
      )}
    </PortalGate>
  );
}

/** Conversations with the team. */
export function PortalMessagesScreen() {
  const router = useRouter();
  const threads = useThreads();
  const create = useCreateThread();
  const [composing, setComposing] = useState(false);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <PortalGate>
      {(me) => (
        <View className="bg-background flex-1">
          <Stack.Screen options={{ title: "Messages" }} />
          <View className="p-4 pb-2">
            <Button
              title={composing ? "Cancel" : "New message"}
              variant="outline"
              onPress={() => setComposing((c) => !c)}
            />
          </View>
          {composing ? (
            <View className="gap-2 px-4 pb-2">
              <Input
                placeholder="Subject"
                value={subject}
                onChangeText={setSubject}
              />
              <Input
                placeholder="Message"
                value={body}
                onChangeText={setBody}
                multiline
                className="min-h-24"
              />
              {error ? (
                <Text className="text-destructive text-sm">{error}</Text>
              ) : null}
              <Button
                title="Send"
                disabled={create.isPending}
                onPress={() => {
                  const parsed = newThreadSchema.safeParse({ subject, body });
                  if (!parsed.success || !me.client)
                    return setError(
                      parsed.error?.issues[0]?.message ?? "Check the form",
                    );
                  const contactId = me.client.contact_id;
                  if (!contactId) return setError(PREVIEW_READ_ONLY);
                  create.mutate(
                    {
                      contactId,
                      accountId: me.client.accounts[0]?.id ?? null,
                      subject: parsed.data.subject,
                      body: parsed.data.body,
                    },
                    {
                      onSuccess: (t) => {
                        setComposing(false);
                        setSubject("");
                        setBody("");
                        router.push(
                          `${PORTAL_PATHS.messages}/${t.id}` as never,
                        );
                      },
                      onError: (e) => setError(messageOf(e)),
                    },
                  );
                }}
              />
            </View>
          ) : null}
          <FlatList
            data={threads.data ?? []}
            keyExtractor={(t) => t.id}
            contentContainerClassName="px-4"
            refreshing={threads.isFetching}
            onRefresh={() => void threads.refetch()}
            ListEmptyComponent={
              <Text className="text-muted-foreground py-6">
                {threads.isLoading ? "Loading…" : "No conversations yet."}
              </Text>
            }
            renderItem={({ item }) => (
              <Pressable
                className="border-border gap-1 border-b py-3"
                onPress={() =>
                  router.push(`${PORTAL_PATHS.messages}/${item.id}` as never)
                }
              >
                <Text className={item.unread ? "font-semibold" : "font-medium"}>
                  {item.subject}
                </Text>
                <Text
                  className="text-muted-foreground text-xs"
                  numberOfLines={1}
                >
                  {timeAgo(item.last_message_at)} · {item.last_message_preview}
                </Text>
              </Pressable>
            )}
          />
        </View>
      )}
    </PortalGate>
  );
}

/** One conversation. */
export function PortalThreadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const thread = useThread(id);
  const messages = useMessages(id);
  const send = useSendMessage(id);
  const [body, setBody] = useState("");
  return (
    <PortalGate>
      {() => (
        <KeyboardAvoidingView
          className="bg-background flex-1"
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Stack.Screen
            options={{ title: thread.data?.subject ?? "Conversation" }}
          />
          <FlatList
            data={messages.data ?? []}
            keyExtractor={(m) => m.id}
            contentContainerClassName="gap-3 p-4"
            renderItem={({ item }) => (
              <View
                className={`max-w-[85%] gap-1 rounded-lg p-3 ${item.author_kind === "client" ? "bg-primary self-end" : "bg-muted self-start"}`}
              >
                <Text
                  className={
                    item.author_kind === "client"
                      ? "text-primary-foreground"
                      : ""
                  }
                >
                  {item.body}
                </Text>
                <Text
                  className={`text-xs ${item.author_kind === "client" ? "text-primary-foreground" : "text-muted-foreground"}`}
                >
                  {item.author_kind === "staff" ? "Support · " : ""}
                  {timeAgo(item.created_at)}
                </Text>
              </View>
            )}
          />
          <View className="border-border flex-row items-end gap-2 border-t p-3">
            <Input
              className="flex-1"
              placeholder="Write a message…"
              value={body}
              onChangeText={setBody}
              multiline
            />
            <Button
              title="Send"
              disabled={!body.trim() || send.isPending}
              onPress={() => {
                const parsed = messageSchema.safeParse(body);
                if (parsed.success)
                  send.mutate(
                    { body: parsed.data },
                    { onSuccess: () => setBody("") },
                  );
              }}
            />
          </View>
        </KeyboardAvoidingView>
      )}
    </PortalGate>
  );
}
