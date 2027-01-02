import type { ReactNode } from "react";
import { ActivityIndicator, Image, Pressable, View } from "react-native";
import { useTheme } from "expo-router";

import { Button } from "@acme/ui-native/button";
import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import type { LiveDocument } from "../document-stream";
import type { DocumentKind, MessageItem, Weather } from "../parts";
import type { IconName } from "./icon";
import { columnName, sheetRows } from "../documents";
import { inputLines, readableName } from "../parts";
import { CodeText } from "./code";
import { CopyButton } from "./copy";
import { Icon, IconButton, ICONS } from "./icon";
import { Markdown } from "./markdown";
import { shareDocument } from "./share";
import { useDocument } from "./use-document";

export const KIND_ICON: Record<DocumentKind, IconName> = {
  text: ICONS.doc,
  code: ICONS.code,
  sheet: ICONS.sheet,
  image: ICONS.image,
};

type Item<T extends MessageItem["type"]> = Extract<MessageItem, { type: T }>;

/** What the full-screen document is opened on. */
export interface OpenDocument {
  id: string;
  title: string;
  kind: DocumentKind;
}

function Card({
  icon,
  title,
  actions,
  children,
}: {
  icon: IconName;
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View className="bg-secondary w-full rounded-[20px] p-2">
      <View className="min-h-11 flex-row items-center gap-3 pl-2">
        <Icon name={icon} size={20} />
        <Text className="flex-1 text-[17px] font-semibold" numberOfLines={1}>
          {title}
        </Text>
        {actions}
      </View>
      {children}
    </View>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <Text className="text-destructive px-2 pt-1 pb-2 text-[15px]">{text}</Text>
  );
}

/** The top of a document, small enough to sit in the chat. */
function Preview({ kind, content }: { kind: DocumentKind; content: string }) {
  if (kind === "image") {
    return (
      <Image
        source={{ uri: `data:image/png;base64,${content}` }}
        accessibilityIgnoresInvertColors
        style={{ width: "100%", height: 220 }}
        resizeMode="contain"
      />
    );
  }
  // Only what fits is read, so a long document stays cheap to draw.
  const top = content.slice(0, 1600);
  if (kind === "code") return <CodeText code={top} size={13} />;
  if (kind === "text") return <Markdown text={top} />;
  return (
    <View>
      {sheetRows(top)
        .slice(0, 8)
        .map((row, r) => (
          <View
            key={r}
            className={cn("flex-row", r > 0 && "border-border border-t")}
          >
            {row.slice(0, 4).map((cell, c) => (
              <Text
                key={columnName(c)}
                className={cn(
                  "flex-1 py-1.5 pr-2 text-[13px]",
                  r === 0 && "font-semibold",
                )}
                numberOfLines={1}
              >
                {cell}
              </Text>
            ))}
          </View>
        ))}
    </View>
  );
}

const WORKING = { create: "Writing…", update: "Updating…", edit: "Updating…" };

/** A document the assistant made or changed; tap it to open it full screen. */
export function DocumentCard({
  item,
  live,
  onOpen,
}: {
  item: Item<"document">;
  /** The document being written now, when it is this one. */
  live: LiveDocument | null;
  onOpen: (document: OpenDocument) => void;
}) {
  const { colors } = useTheme();
  const versions = useDocument(item.error ? null : item.id);
  const latest = versions.data?.[versions.data.length - 1];
  const title =
    [item.title, live?.title, latest?.title].find(Boolean) ??
    "Untitled document";
  const kind = item.kind ?? live?.kind ?? latest?.kind ?? "text";

  if (item.error) {
    return (
      <Card icon={ICONS.warning} title={title}>
        <Problem text={item.error} />
      </Card>
    );
  }
  // While it is written, what has arrived; after that, what was saved.
  const content =
    (item.working ? live?.content : undefined) ??
    latest?.content ??
    live?.content ??
    "";
  const id = item.id;
  const ready = !item.working && id !== null;
  return (
    <Card
      icon={KIND_ICON[kind]}
      title={title}
      actions={
        item.working ? (
          <View className="h-[44px] w-[44px] items-center justify-center">
            <ActivityIndicator
              accessibilityLabel={WORKING[item.action]}
              color={colors.text}
            />
          </View>
        ) : (
          <>
            {kind === "image" ? null : (
              <CopyButton text={content} label={`Copy ${title}`} />
            )}
            <IconButton
              name={ICONS.share}
              label={`Share ${title}`}
              size={18}
              disabled={!content}
              onPress={() => void shareDocument({ title, kind, content })}
            />
          </>
        )
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${title}`}
        disabled={!ready}
        className="bg-background overflow-hidden rounded-[14px] p-4"
        style={{ maxHeight: 280, minHeight: 72 }}
        onPress={() => {
          if (id) onOpen({ id, title, kind });
        }}
      >
        {/* The preview is a picture of the document: links in it are for the
            full-screen view. */}
        <View pointerEvents="none">
          {content ? (
            <Preview kind={kind} content={content} />
          ) : (
            <Text className="text-muted-foreground text-[15px]">
              {item.working
                ? WORKING[item.action]
                : versions.isError
                  ? "This document couldn't load."
                  : versions.isPending
                    ? "Loading…"
                    : "This document is empty."}
            </Text>
          )}
        </View>
      </Pressable>
    </Card>
  );
}

/** "Added suggestions": opens the document they are in. */
export function SuggestionsCard({
  item,
  onOpen,
}: {
  item: Item<"suggestions">;
  onOpen: (document: OpenDocument) => void;
}) {
  const { colors } = useTheme();
  const { id, kind, title } = item;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={item.working || id === null || item.error !== null}
      className="w-full"
      onPress={() => {
        if (id) onOpen({ id, title, kind: kind ?? "text" });
      }}
    >
      <Card
        icon={ICONS.sparkle}
        title={
          item.working
            ? "Adding suggestions…"
            : item.error
              ? "Suggestions"
              : `Suggestions for ${title || "your document"}`
        }
        actions={
          <View className="h-[44px] w-[44px] items-center justify-center">
            {item.working ? (
              <ActivityIndicator color={colors.text} />
            ) : item.error ? null : (
              <Icon name={ICONS.next} size={16} />
            )}
          </View>
        }
      >
        {item.error ? <Problem text={item.error} /> : null}
      </Card>
    </Pressable>
  );
}

/** A change another module's tool wants to make: nothing happens before Allow. */
export function ApprovalCard({
  item,
  canAnswer,
  onAnswer,
}: {
  item: Item<"approval">;
  /** False once the chat has moved on, or while an answer is on its way. */
  canAnswer: boolean;
  onAnswer: (approvalId: string, approved: boolean) => void;
}) {
  const { colors } = useTheme();
  const lines = inputLines(item.input);
  return (
    <Card icon={ICONS.sparkle} title={readableName(item.name)}>
      {lines.length > 0 ? (
        <View className="bg-background gap-3 rounded-[14px] p-4">
          {lines.map(({ label, value }) => (
            <View key={label}>
              <Text className="text-muted-foreground text-[13px]">{label}</Text>
              <Text className="text-[17px]">{value}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {item.state === "ask" && canAnswer ? (
        <View className="flex-row gap-2 pt-2">
          <Button
            title="Decline"
            variant="outline"
            className="flex-1 rounded-full"
            onPress={() => onAnswer(item.approvalId, false)}
          />
          <Button
            title="Allow"
            className="flex-1 rounded-full"
            onPress={() => onAnswer(item.approvalId, true)}
          />
        </View>
      ) : (
        <View className="min-h-11 flex-row items-center gap-2 px-2">
          {item.state === "running" ? (
            <ActivityIndicator color={colors.text} />
          ) : item.state === "done" ? (
            <Icon name={ICONS.check} size={16} />
          ) : null}
          <Text
            className={cn(
              "text-muted-foreground flex-1 text-[15px]",
              item.state === "failed" && "text-destructive",
            )}
          >
            {item.state === "done"
              ? "You allowed this."
              : item.state === "running"
                ? "Working on it…"
                : item.state === "declined"
                  ? "You declined this change."
                  : item.state === "failed"
                    ? item.error
                    : "You didn't answer this, so nothing changed."}
          </Text>
        </View>
      )}
    </Card>
  );
}

/** The time of an Open-Meteo moment, which is already the place's own. */
function hourOf(iso: string): string {
  const hour = Number(iso.slice(11, 13));
  return `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
}

export function WeatherCard({ weather }: { weather: Weather }) {
  const unit = weather.current_units.temperature_2m;
  const degrees = (n: number) => `${Math.round(n)}${unit}`;
  const today = weather.hourly.temperature_2m.slice(0, 24);
  const now = weather.current.time;
  const isDay =
    now >= (weather.daily.sunrise[0] ?? "") &&
    now < (weather.daily.sunset[0] ?? "");
  const from = Math.max(
    0,
    weather.hourly.time.findIndex((t) => t.slice(0, 13) >= now.slice(0, 13)),
  );
  const next = weather.hourly.time.slice(from, from + 6);
  return (
    <Card
      icon={
        isDay
          ? { ios: "sun.max", android: "sunny" }
          : { ios: "moon", android: "bedtime" }
      }
      title={weather.cityName ?? "Weather"}
    >
      <View className="bg-background gap-4 rounded-[14px] p-4">
        <View className="flex-row items-end justify-between">
          <Text className="text-[40px] leading-[48px] font-semibold">
            {degrees(weather.current.temperature_2m)}
          </Text>
          <Text className="text-muted-foreground pb-2 text-[15px]">
            High {degrees(Math.max(...today))} · Low{" "}
            {degrees(Math.min(...today))}
          </Text>
        </View>
        <View className="flex-row justify-between">
          {next.map((time, i) => (
            <View key={time} className="items-center gap-1">
              <Text className="text-muted-foreground text-[13px]">
                {i === 0 ? "Now" : hourOf(time)}
              </Text>
              <Text className="text-[15px] font-medium">
                {Math.round(weather.hourly.temperature_2m[from + i] ?? 0)}°
              </Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
}
