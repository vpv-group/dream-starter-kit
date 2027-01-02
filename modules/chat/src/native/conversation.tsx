import type { ScrollViewInstance } from "react-native";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Appearance,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-screens/experimental";
import { useTheme } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";

import { APP_NAME } from "@acme/config";
import { Text } from "@acme/ui-native/text";

import type { SlashCommand } from "../conversation";
import type { OpenDocument } from "./cards";
import type { MenuContent, MenuItem } from "./menu";
import type { ChatMessage } from "./types";
import type { Photo, SentPhoto } from "./use-photos";
import { slashMatches, startsNewMoment } from "../conversation";
import { useChatConfig } from "../index";
import { messageItems, messageText } from "../parts";
import { API_BASE, useChatApi } from "./api";
import { Composer } from "./composer";
import { copyText } from "./copy";
import { DocumentSheet } from "./document-sheet";
import { EdgeFade, Glass, LIQUID_GLASS } from "./glass";
import { BUTTON, Icon, IconButton, ICONS } from "./icon";
import { Menu } from "./menu";
import { Answer, Mine, Moment, PaywallCard, Typing } from "./messages";
import { useConversation } from "./use-conversation";
import { useDictation } from "./use-dictation";
import { useModels } from "./use-models";
import { usePhotos } from "./use-photos";

/** This close to the end counts as reading the latest message. */
const NEAR_END = 80;
const GAP = 12;

/** iOS: the tab bar is behind the keyboard, so its space isn't needed then. */
function useKeyboardUp() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(
      ios ? "keyboardWillShow" : "keyboardDidShow",
      () => setUp(true),
    );
    const hide = Keyboard.addListener(
      ios ? "keyboardWillHide" : "keyboardDidHide",
      () => setUp(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return up;
}

/**
 * Where the chat scrolls by itself. "end" stays on the newest line; "answer"
 * does too, until the question reaches the top, so the start of a long answer
 * stays in view; "off" leaves someone alone who scrolled up to read.
 */
function useFollow(top: number, questionId: string | undefined) {
  const scroll = useRef<ScrollViewInstance>(null);
  const mode = useRef<"end" | "answer" | "off">("end");
  const size = useRef({ content: 0, view: 0, offset: 0 });
  /** Where each question starts. */
  const questions = useRef(new Map<string, number>());
  const [away, setAway] = useState(false);

  function measure() {
    const { content, view, offset } = size.current;
    setAway(content - view - offset > NEAR_END);
  }
  function follow() {
    const { content, view } = size.current;
    if (mode.current === "off") return;
    const end = Math.max(0, content - view);
    const question = questions.current.get(questionId ?? "") ?? Infinity;
    const y =
      mode.current === "end" ? end : Math.min(end, question - top - GAP);
    scroll.current?.scrollTo({ y: Math.max(0, y), animated: false });
  }

  return {
    away,
    jump() {
      mode.current = "end";
      scroll.current?.scrollToEnd({ animated: true });
    },
    newQuestion() {
      mode.current = "answer";
    },
    onQuestionLayout(id: string, y: number) {
      questions.current.set(id, y);
      if (id === questionId) follow();
    },
    props: {
      ref: scroll,
      onScrollBeginDrag: () => {
        mode.current = "off";
      },
      onScroll: ({
        nativeEvent: e,
      }: {
        nativeEvent: {
          contentOffset: { y: number };
          contentSize: { height: number };
          layoutMeasurement: { height: number };
        };
      }) => {
        size.current.offset = e.contentOffset.y;
        size.current.content = e.contentSize.height;
        size.current.view = e.layoutMeasurement.height;
        const left =
          e.contentSize.height - e.layoutMeasurement.height - e.contentOffset.y;
        if (mode.current === "off" && left < NEAR_END / 4) mode.current = "end";
        measure();
      },
      onContentSizeChange: (_: number, height: number) => {
        size.current.content = height;
        follow();
        measure();
      },
      onLayout: (e: { nativeEvent: { layout: { height: number } } }) => {
        size.current.view = e.nativeEvent.layout.height;
        follow();
      },
    },
  };
}

const SLASH_ICON = {
  new: ICONS.newChat,
  model: ICONS.cpu,
  theme: ICONS.theme,
  delete: ICONS.trash,
} as const;

/**
 * One chat, over the same protocol as the web: answers appear while they are
 * written, documents open full screen, changes wait for Allow, and a member
 * who is out of messages sees the paywall's own words.
 */
export function Conversation({
  chatId,
  isNew,
  source,
  draft,
  setDraft,
  onNewChat,
  onDelete,
}: {
  chatId: string;
  /** Nothing is saved under this id yet; the first message creates it. */
  isNew: boolean;
  /** The module the chat started in, sent along when it is created. */
  source?: string;
  draft: string;
  setDraft: (update: (text: string) => string) => void;
  onNewChat: () => void;
  /** Ask, then delete this chat. */
  onDelete: () => void;
}) {
  const { colors, dark } = useTheme();
  const api = useChatApi();
  const config = useChatConfig(API_BASE);
  const models = useModels();
  const photos = usePhotos();
  const dictation = useDictation((said) =>
    setDraft((now) => (now.trim() ? `${now.trimEnd()} ${said}` : said)),
  );
  const chat = useConversation({
    chatId,
    isNew,
    source,
    modelId: models.current?.id,
    onUnsent: (text: string, sent: readonly Photo[]) => {
      // Unless something new is in the field by now.
      setDraft((now) => now || text);
      photos.restore(sent);
    },
  });
  const headerHeight = useHeaderHeight();
  const keyboardUp = useKeyboardUp();
  const [footer, setFooter] = useState(0);
  const [menu, setMenu] = useState<MenuContent | null>(null);
  const [document, setDocument] = useState<OpenDocument | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  // Glass floats over the messages; a solid header sits above them.
  const top = LIQUID_GLASS ? headerHeight : 0;

  const { messages, busy } = chat;
  const last = messages[messages.length - 1];
  const follow = useFollow(
    top,
    messages.filter((m) => m.role === "user").pop()?.id,
  );
  const empty = messages.length === 0 && !chat.isLoading && !chat.loadFailed;
  const status = config.data?.paywall ?? null;
  // Turned away just now, or already blocked when the screen opened.
  const blocked = chat.paywall ?? (status?.blocked ? status : null);
  const welcome = config.data?.welcome ?? null;
  const drawn = messages.map((message) => ({
    message,
    at: message.metadata?.createdAt,
    items: messageItems(message.parts, busy && message === last),
  }));
  const lastItems = drawn[drawn.length - 1]?.items ?? [];
  const lastItem = lastItems[lastItems.length - 1];
  // Dots until there is something to read, and between two steps.
  const typing =
    busy &&
    (last?.role !== "assistant" ||
      !lastItem ||
      !(
        lastItem.type === "text" ||
        ("working" in lastItem && lastItem.working)
      ));
  const commands = editing ? [] : slashMatches(draft);

  function send(text: string, withPhotos = false) {
    const clean = text.trim();
    const attached = withPhotos
      ? photos.photos.filter((p): p is SentPhoto => p.url !== null)
      : [];
    if ((!clean && attached.length === 0) || busy) return;
    follow.newQuestion();
    chat.send(clean, attached);
  }

  async function submit() {
    if (editing) {
      const text = draft.trim();
      if (!text || busy) return;
      setEditing(null);
      setDraft(() => "");
      follow.newQuestion();
      if (!(await chat.edit(editing, text))) {
        setEditing(editing);
        setDraft((now) => now || text);
      }
      return;
    }
    if (photos.uploading) return;
    send(draft, true);
    setDraft(() => "");
    photos.clear();
  }

  function chooseModel() {
    setMenu({
      title: "Model",
      items: models.models.map((model) => ({
        label: model.name,
        detail: model.description,
        selected: model.id === models.current?.id,
        onPress: () => models.pick(model.id),
      })),
    });
  }

  function openMore() {
    Keyboard.dismiss();
    const noPhotos = !models.canSeePhotos;
    const detail =
      noPhotos && models.current
        ? `${models.current.name} can't look at photos`
        : undefined;
    setMenu({
      items: [
        {
          label: "Take a photo",
          detail,
          icon: ICONS.camera,
          disabled: noPhotos,
          onPress: () => void photos.take(),
        },
        {
          label: "Choose photos",
          detail,
          icon: ICONS.image,
          disabled: noPhotos,
          onPress: () => void photos.choose(),
        },
        ...(models.models.length > 1
          ? [
              {
                label: "Model",
                detail: models.current?.name,
                icon: ICONS.cpu,
                onPress: chooseModel,
              },
            ]
          : []),
        ...(empty
          ? []
          : [{ label: "New chat", icon: ICONS.newChat, onPress: onNewChat }]),
      ],
    });
  }

  function openActions(message: ChatMessage) {
    const text = messageText(message.parts);
    const items: MenuItem[] = [
      { label: "Copy", icon: ICONS.copy, onPress: () => void copyText(text) },
    ];
    if (message.role === "user") {
      items.push({
        label: "Edit",
        detail: "Everything after it is written again",
        icon: ICONS.edit,
        disabled: busy,
        onPress: () => {
          setEditing(message);
          setDraft(() => text);
        },
      });
    } else if (!(busy && message === last)) {
      const mine = chat.votes.find((v) => v.messageId === message.id);
      items.push(
        {
          label: "Good answer",
          icon: ICONS.thumbUp,
          selected: mine?.isUpvoted === true,
          onPress: () => chat.vote(message.id, true),
        },
        {
          label: "Bad answer",
          icon: ICONS.thumbDown,
          selected: mine?.isUpvoted === false,
          onPress: () => chat.vote(message.id, false),
        },
      );
    }
    setMenu({ items });
  }

  function runCommand(name: SlashCommand["name"]) {
    setDraft(() => "");
    if (name === "new") onNewChat();
    else if (name === "model") {
      Keyboard.dismiss();
      chooseModel();
    } else if (name === "theme") {
      Appearance.setColorScheme(dark ? "light" : "dark");
    } else if (!empty) onDelete();
  }

  return (
    <KeyboardAvoidingView
      className="bg-background flex-1"
      behavior="padding"
      keyboardVerticalOffset={LIQUID_GLASS ? 0 : headerHeight}
    >
      <View className="flex-1">
        {/* The tab bar and header adjust the first scroll view they find down
            the first children. This one makes its own room, so an empty view
            comes first. */}
        <View collapsable={false} />
        <ScrollView
          {...follow.props}
          className="flex-1"
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustsScrollIndicatorInsets={false}
          scrollIndicatorInsets={{ top, bottom: footer }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: top + GAP,
            paddingBottom: footer + GAP,
            gap: GAP,
          }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={32}
        >
          {chat.isLoading ? <ActivityIndicator color={colors.text} /> : null}
          {empty && welcome !== null ? (
            <View className="gap-3 py-10">
              <Text className="text-center text-2xl font-semibold">
                {welcome.title}
              </Text>
              {welcome.text ? (
                <Text className="text-muted-foreground text-center text-[17px]">
                  {welcome.text}
                </Text>
              ) : null}
              {blocked
                ? null
                : welcome.suggestions.map((s) => (
                    <Pressable
                      key={s}
                      accessibilityRole="button"
                      className="bg-secondary rounded-[20px] px-5 py-4"
                      onPress={() => send(s)}
                    >
                      <Text className="text-[17px]">{s}</Text>
                    </Pressable>
                  ))}
            </View>
          ) : null}
          {drawn.map(({ message, at, items }, i) => (
            <Fragment key={message.id}>
              {at && startsNewMoment(drawn[i - 1]?.at, at) ? (
                <Moment at={at} />
              ) : null}
              {message.role === "user" ? (
                <View
                  onLayout={(e) =>
                    follow.onQuestionLayout(message.id, e.nativeEvent.layout.y)
                  }
                >
                  <Mine items={items} onActions={() => openActions(message)} />
                </View>
              ) : items.length > 0 ? (
                <Answer
                  items={items}
                  live={message === last ? chat.live : null}
                  canAnswer={message === last && !busy}
                  onAnswer={(id, approved) => chat.answer(id, approved)}
                  onOpen={setDocument}
                  onActions={() => openActions(message)}
                />
              ) : null}
            </Fragment>
          ))}
          {typing ? <Typing status={chat.waiting} /> : null}
          {!busy && last?.role === "assistant" ? (
            <Text className="text-muted-foreground px-1 text-[13px]">
              {APP_NAME} is AI and can make mistakes.
            </Text>
          ) : null}
          {chat.loadFailed ? (
            <Pressable accessibilityRole="button" onPress={chat.reload}>
              <Text className="text-destructive py-2 text-[15px]">
                This chat couldn't load. Tap to try again.
              </Text>
            </Pressable>
          ) : null}
          {chat.notice ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLiveRegion="polite"
              onPress={chat.dismissNotice}
            >
              <Text className="text-destructive py-2 text-[15px]">
                {chat.notice} Tap to dismiss.
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>

        {LIQUID_GLASS ? <EdgeFade edge="top" height={headerHeight} /> : null}
        <EdgeFade edge="bottom" height={footer} />

        {/* Measured out here: SafeAreaView keeps clear of the tab bar with a
            margin, which its own height leaves out. */}
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
          onLayout={(e) => setFooter(e.nativeEvent.layout.height)}
        >
          <SafeAreaView
            // Android's tab screens already keep clear of the tab bar; "system"
            // adds the gesture bar on screens without one.
            insetType="system"
            edges={{ bottom: Platform.OS === "android" || !keyboardUp }}
            style={{ flex: 0 }}
          >
            <View className="gap-2 px-4 pt-2 pb-2">
              {follow.away ? (
                <View
                  pointerEvents="box-none"
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: -BUTTON_ROOM,
                    alignItems: "center",
                  }}
                >
                  <Glass style={{ borderRadius: BUTTON / 2 }}>
                    <IconButton
                      name={ICONS.down}
                      label="Go to the latest message"
                      size={18}
                      onPress={() => follow.jump()}
                    />
                  </Glass>
                </View>
              ) : null}
              {blocked ? (
                <PaywallCard
                  notice={blocked}
                  siteUrl={API_BASE}
                  onFollow={() => {
                    void api
                      .send("POST", "/paywall/click", { source: "composer" })
                      .catch(() => undefined);
                  }}
                />
              ) : (
                <>
                  {commands.length > 0 ? (
                    <View className="border-border bg-card rounded-[24px] border p-1.5">
                      {commands.map(({ name, description }) => (
                        <Pressable
                          key={name}
                          accessibilityRole="button"
                          className="min-h-12 flex-row items-center gap-3 px-3"
                          onPress={() => runCommand(name)}
                        >
                          <Icon name={SLASH_ICON[name]} size={18} />
                          <Text className="text-[17px]">/{name}</Text>
                          <Text
                            className="text-muted-foreground flex-1 text-[15px]"
                            numberOfLines={1}
                          >
                            {description}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  {status && !status.isPremium && status.remaining !== null ? (
                    <Text className="text-muted-foreground text-center text-[13px]">
                      {status.remaining} free{" "}
                      {status.remaining === 1 ? "message" : "messages"} left
                      {status.periodLabel ? ` ${status.periodLabel}` : ""}
                    </Text>
                  ) : null}
                  <Composer
                    value={draft}
                    onChangeText={(text) => setDraft(() => text)}
                    onSend={() => void submit()}
                    onStop={chat.stop}
                    onMore={openMore}
                    busy={busy}
                    photos={photos.photos}
                    onRemovePhoto={photos.remove}
                    dictation={
                      config.data?.transcriptionEnabled
                        ? {
                            state: dictation.state,
                            toggle: () => void dictation.toggle(),
                          }
                        : undefined
                    }
                    editing={editing !== null}
                    onCancelEdit={() => {
                      setEditing(null);
                      setDraft(() => "");
                    }}
                  />
                </>
              )}
            </View>
          </SafeAreaView>
        </View>
      </View>
      <Menu menu={menu} onClose={() => setMenu(null)} />
      <DocumentSheet
        document={document}
        busy={busy || blocked !== null}
        onClose={() => setDocument(null)}
        onAsk={send}
      />
    </KeyboardAvoidingView>
  );
}

/** The jump button floats this far above the message field. */
const BUTTON_ROOM = 52;
