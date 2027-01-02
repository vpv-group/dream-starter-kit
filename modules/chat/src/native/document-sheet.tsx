import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-screens/experimental";
import { useTheme } from "expo-router";

import { Button } from "@acme/ui-native/button";
import { cn } from "@acme/ui-native/cn";
import { Text } from "@acme/ui-native/text";

import type { DocumentSuggestion, DocumentVersion } from "../documents";
import type { OpenDocument } from "./cards";
import type { MenuContent } from "./menu";
import type { PythonRun } from "./use-python";
import {
  applySuggestion,
  changesBetween,
  DOCUMENT_REQUESTS,
  editableRows,
  fixErrorPrompt,
  READING_LEVELS,
  readingLevelPrompt,
  sheetRows,
  toCsv,
} from "../documents";
import { problem } from "./api";
import { CodeText } from "./code";
import { CopyButton } from "./copy";
import { IconButton, ICONS } from "./icon";
import { Markdown } from "./markdown";
import { Menu } from "./menu";
import { shareDocument } from "./share";
import { SheetGrid } from "./sheet-grid";
import {
  useDocument,
  useRestoreVersion,
  useSaveDocument,
  useSuggestions,
} from "./use-document";
import { usePython } from "./use-python";

/** A document full screen: read it, edit it, go through its versions. */
export function DocumentSheet({
  document,
  busy,
  onClose,
  onAsk,
}: {
  /** What to open; null keeps the sheet closed. */
  document: OpenDocument | null;
  /** The chat is answering, so it can't be asked for a change now. */
  busy: boolean;
  onClose: () => void;
  /** Ask the chat for a change to this document. */
  onAsk: (prompt: string) => void;
}) {
  // The document stays drawn while the sheet slides away.
  const [last, setLast] = useState(document);
  if (document && document !== last) setLast(document);
  return (
    <Modal
      visible={document !== null}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      {last ? (
        <DocumentView
          key={last.id}
          document={last}
          busy={busy}
          onClose={onClose}
          onAsk={onAsk}
        />
      ) : null}
    </Modal>
  );
}

function DocumentView({
  document: { id, title, kind },
  busy,
  onClose,
  onAsk,
}: {
  document: OpenDocument;
  busy: boolean;
  onClose: () => void;
  onAsk: (prompt: string) => void;
}) {
  const { colors } = useTheme();
  const query = useDocument(id);
  const save = useSaveDocument(id);
  const restore = useRestoreVersion(id);
  const python = usePython();
  const versions = query.data ?? [];
  /** The version on screen; null follows the newest. */
  const [picked, setPicked] = useState<number | null>(null);
  const [changes, setChanges] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [cells, setCells] = useState<string[][] | null>(null);
  const [menu, setMenu] = useState<MenuContent | null>(null);

  const last = versions.length - 1;
  const index = Math.min(picked ?? last, last);
  const version = versions[index];
  const content = version?.content ?? "";
  const isLatest = index === last;
  const editing = draft !== null || cells !== null;
  const edited = cells ? toCsv(cells) : draft;
  const changed =
    edited !== null &&
    (cells ? edited !== toCsv(sheetRows(content)) : edited !== content);

  function stopEditing() {
    setDraft(null);
    setCells(null);
  }
  function leaveEditing(then: () => void) {
    if (!changed) {
      then();
      return;
    }
    Alert.alert("Leave without saving?", "Your changes will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Leave", style: "destructive", onPress: then },
    ]);
  }
  function startEditing() {
    setChanges(false);
    if (kind === "sheet") setCells(editableRows(content));
    else setDraft(content);
  }
  function saveEdit(next: string, done: () => void) {
    save.mutate(
      { title: version?.title ?? title, kind, content: next },
      {
        onSuccess: done,
        onError: (error) =>
          Alert.alert("Your changes weren't saved", problem(error)),
      },
    );
  }
  function go(to: number) {
    setPicked(to >= last ? null : Math.max(0, to));
  }
  function ask(prompt: string) {
    onClose();
    onAsk(prompt);
  }
  function confirmRestore(to: DocumentVersion) {
    Alert.alert(
      "Go back to this version?",
      "The versions after it will be deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          style: "destructive",
          onPress: () =>
            restore.mutate(to, {
              onSuccess: () => {
                setPicked(null);
                setChanges(false);
              },
              onError: (error) =>
                Alert.alert("That version wasn't restored", problem(error)),
            }),
        },
      ],
    );
  }
  function openRequests() {
    const requests = DOCUMENT_REQUESTS[kind].map(({ label, prompt }) => ({
      label,
      disabled: busy,
      onPress: () => ask(prompt),
    }));
    setMenu({
      title: busy
        ? "Wait for the answer being written, then ask for a change"
        : "Ask for a change",
      items:
        kind === "text"
          ? [
              ...requests,
              {
                label: "Change the reading level",
                disabled: busy,
                onPress: () =>
                  setMenu({
                    title: "Reading level",
                    items: READING_LEVELS.map((level) => ({
                      label: level,
                      onPress: () => ask(readingLevelPrompt(level)),
                    })),
                  }),
              },
            ]
          : requests,
    });
  }

  return (
    <SafeAreaView
      insetType="system"
      edges={{ top: true, bottom: true }}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View className="flex-row items-center gap-2 px-3 py-1">
          {editing ? (
            <Pressable
              accessibilityRole="button"
              className="min-h-11 justify-center px-2"
              onPress={() => leaveEditing(stopEditing)}
            >
              <Text className="text-[17px]">Cancel</Text>
            </Pressable>
          ) : (
            <IconButton name={ICONS.close} label="Close" onPress={onClose} />
          )}
          <Text
            accessibilityRole="header"
            className="flex-1 text-center text-[17px] font-semibold"
            numberOfLines={1}
          >
            {version?.title ?? title}
          </Text>
          {editing ? (
            save.isPending ? (
              <View className="h-[44px] w-14 items-center justify-center">
                <ActivityIndicator color={colors.text} />
              </View>
            ) : (
              <IconButton
                name={ICONS.check}
                label="Save"
                disabled={!changed}
                color={String(colors.background)}
                className="bg-foreground"
                onPress={() => saveEdit(edited ?? "", stopEditing)}
              />
            )
          ) : DOCUMENT_REQUESTS[kind].length > 0 && isLatest && version ? (
            <IconButton
              name={ICONS.sparkle}
              label="Ask for a change"
              onPress={openRequests}
            />
          ) : (
            <View className="w-[44px]" />
          )}
        </View>

        <View className="flex-1">
          {!version ? (
            <View className="flex-1 items-center justify-center p-8">
              {query.isPending ? (
                <ActivityIndicator color={colors.text} />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void query.refetch()}
                >
                  <Text className="text-center text-[17px]">
                    This document couldn't load. Tap to try again.
                  </Text>
                </Pressable>
              )}
            </View>
          ) : cells ? (
            <SheetGrid rows={cells} onChange={setCells} />
          ) : draft !== null ? (
            <TextInput
              className={cn(
                "text-foreground flex-1 px-5 py-4 text-[17px]",
                kind === "code" && "font-mono text-[15px]",
              )}
              style={{ textAlignVertical: "top" }}
              value={draft}
              onChangeText={setDraft}
              multiline
              autoFocus
              autoCapitalize={kind === "code" ? "none" : "sentences"}
              autoCorrect={kind !== "code"}
              spellCheck={kind !== "code"}
              smartInsertDelete={kind !== "code"}
              accessibilityLabel={title}
            />
          ) : changes && index > 0 ? (
            <Changes
              before={versions[index - 1]?.content ?? ""}
              after={content}
              mono={kind !== "text"}
            />
          ) : kind === "sheet" ? (
            <SheetGrid rows={sheetRows(content)} />
          ) : (
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ padding: 20, gap: 20 }}
            >
              {kind === "image" ? (
                <Image
                  source={{ uri: `data:image/png;base64,${content}` }}
                  accessibilityLabel={title}
                  accessibilityIgnoresInvertColors
                  style={{ width: "100%", aspectRatio: 1 }}
                  resizeMode="contain"
                />
              ) : kind === "code" ? (
                <>
                  <ScrollView horizontal>
                    <CodeText code={content} language="python" />
                  </ScrollView>
                  {python.run ? (
                    <Output
                      run={python.run}
                      onClear={python.clear}
                      onFix={
                        isLatest && !busy
                          ? (output) => ask(fixErrorPrompt(id, output))
                          : undefined
                      }
                    />
                  ) : null}
                </>
              ) : (
                <>
                  {isLatest ? (
                    <Suggestions
                      id={id}
                      content={content}
                      saving={save.isPending}
                      onApply={(next) => saveEdit(next, () => undefined)}
                    />
                  ) : null}
                  <Markdown text={content} />
                </>
              )}
            </ScrollView>
          )}
          {python.runner}
        </View>

        {version && !editing ? (
          <View className="border-border border-t px-3 py-1">
            {isLatest ? null : (
              <View className="flex-row gap-2 py-2">
                <Button
                  title="Restore"
                  className="flex-1 rounded-full"
                  disabled={restore.isPending}
                  onPress={() => confirmRestore(version)}
                />
                <Button
                  title="Latest"
                  variant="outline"
                  className="flex-1 rounded-full"
                  onPress={() => {
                    setPicked(null);
                    setChanges(false);
                  }}
                />
              </View>
            )}
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center">
                <IconButton
                  name={ICONS.previous}
                  label="Previous version"
                  disabled={index === 0}
                  onPress={() => go(index - 1)}
                />
                <Text className="text-muted-foreground text-[13px]">
                  {index + 1} of {versions.length}
                </Text>
                <IconButton
                  name={ICONS.next}
                  label="Next version"
                  disabled={isLatest}
                  onPress={() => go(index + 1)}
                />
                {kind === "image" ? null : (
                  <IconButton
                    name={ICONS.diff}
                    label={changes ? "Hide changes" : "Show changes"}
                    disabled={index === 0}
                    className={changes ? "bg-secondary" : undefined}
                    onPress={() => setChanges(!changes)}
                  />
                )}
              </View>
              <View className="flex-row items-center">
                {kind === "code" ? (
                  <IconButton
                    name={python.busy ? ICONS.stop : ICONS.play}
                    label={python.busy ? "Stop" : "Run"}
                    onPress={() =>
                      python.busy ? python.clear() : python.start(content)
                    }
                  />
                ) : null}
                {kind === "image" ? null : <CopyButton text={content} />}
                <IconButton
                  name={ICONS.share}
                  label="Share"
                  onPress={() => void shareDocument({ title, kind, content })}
                />
                {kind === "image" || !isLatest ? null : (
                  <IconButton
                    name={ICONS.edit}
                    label="Edit"
                    disabled={busy}
                    onPress={startEditing}
                  />
                )}
              </View>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <Menu menu={menu} onClose={() => setMenu(null)} />
    </SafeAreaView>
  );
}

/** One version against the one before it. */
function Changes({
  before,
  after,
  mono,
}: {
  before: string;
  after: string;
  mono: boolean;
}) {
  const { dark } = useTheme();
  const added = dark ? "#1E5B3A" : "#CDEFD9";
  const removed = dark ? "#6B2530" : "#F9D4D9";
  return (
    <ScrollView className="flex-1" contentContainerStyle={{ padding: 20 }}>
      <Text
        className={mono ? "font-mono text-[15px]" : "text-[17px] leading-6"}
      >
        {changesBetween(before, after).map((change, i) =>
          change.type === "same" ? (
            change.text
          ) : (
            <Text
              key={i}
              className={cn(change.type === "removed" && "line-through")}
              style={{
                backgroundColor: change.type === "added" ? added : removed,
              }}
            >
              {change.text}
            </Text>
          ),
        )}
      </Text>
    </ScrollView>
  );
}

/** The writing suggestions whose sentence is still in the text. */
function Suggestions({
  id,
  content,
  saving,
  onApply,
}: {
  id: string;
  content: string;
  saving: boolean;
  onApply: (content: string) => void;
}) {
  const { data } = useSuggestions(id, true);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);
  const open = (data ?? []).flatMap((s: DocumentSuggestion) => {
    if (s.isResolved || dismissed.includes(s.id)) return [];
    const next = applySuggestion(content, s);
    return next === null ? [] : [{ ...s, next }];
  });
  return open.map((s) => (
    <View key={s.id} className="bg-secondary gap-3 rounded-[20px] p-4">
      {s.description ? (
        <Text className="text-[15px] leading-5">{s.description}</Text>
      ) : null}
      <Text className="text-muted-foreground text-[15px] leading-5 line-through">
        {s.originalText}
      </Text>
      <Text className="text-[15px] leading-5">{s.suggestedText}</Text>
      <View className="flex-row gap-2">
        <Button
          title="Dismiss"
          variant="outline"
          className="flex-1 rounded-full"
          onPress={() => setDismissed([...dismissed, s.id])}
        />
        <Button
          title="Apply"
          className="flex-1 rounded-full"
          disabled={saving}
          onPress={() => onApply(s.next)}
        />
      </View>
    </View>
  ));
}

const RUN_LABEL: Record<PythonRun["status"], string> = {
  loading: "Getting Python ready…",
  running: "Running…",
  done: "Output",
  failed: "This code stopped with an error",
};

/** What the code printed and drew. */
function Output({
  run,
  onClear,
  onFix,
}: {
  run: PythonRun;
  onClear: () => void;
  onFix?: (output: string) => void;
}) {
  const text = run.outputs
    .filter((o) => o.type === "text")
    .map((o) => o.value)
    .join("\n");
  return (
    <View className="bg-secondary gap-2 rounded-[20px] p-4">
      <View className="flex-row items-center justify-between">
        <Text className="flex-1 text-[15px] font-semibold">
          {RUN_LABEL[run.status]}
        </Text>
        <IconButton
          name={ICONS.close}
          label="Clear output"
          size={16}
          onPress={onClear}
        />
      </View>
      {run.outputs.map((output, i) =>
        output.type === "image" ? (
          <Image
            key={i}
            source={{ uri: output.value }}
            accessibilityLabel="Chart drawn by the code"
            accessibilityIgnoresInvertColors
            style={{ width: "100%", aspectRatio: 4 / 3 }}
            resizeMode="contain"
          />
        ) : (
          <Text key={i} selectable className="font-mono text-[13px]">
            {output.value}
          </Text>
        ),
      )}
      {run.status === "done" && run.outputs.length === 0 ? (
        <Text className="text-muted-foreground text-[15px]">
          It ran without printing anything.
        </Text>
      ) : null}
      {run.status === "failed" && onFix ? (
        <Button
          title="Fix error"
          variant="outline"
          className="rounded-full"
          onPress={() => onFix(text)}
        />
      ) : null}
    </View>
  );
}
