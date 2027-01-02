import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { useTheme } from "expo-router";

import { APP_NAME } from "@acme/config";
import { Text } from "@acme/ui-native/text";

import type { DictationState } from "./use-dictation";
import type { Photo } from "./use-photos";
import { Glass } from "./glass";
import { IconButton, ICONS, QUIET } from "./icon";

const BUTTON = 44;
const PAD = 6;
/** One line of text in the field is 44 points; two are well over this. */
const TWO_LINES = 56;

/**
 * The floating message field: one line with its buttons beside it, and a box
 * with the buttons under the text once the text needs a second line.
 */
export function Composer({
  value,
  onChangeText,
  onSend,
  onStop,
  onMore,
  busy,
  photos,
  onRemovePhoto,
  dictation,
  editing,
  onCancelEdit,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
  /** Photos, the model, a new chat. */
  onMore: () => void;
  /** An answer is being written: keep typing, send after it. */
  busy: boolean;
  photos: readonly Photo[];
  onRemovePhoto: (id: string) => void;
  /** Left out when voice input is off. */
  dictation?: { state: DictationState; toggle: () => void };
  editing: boolean;
  onCancelEdit: () => void;
}) {
  const { colors } = useTheme();
  // How long the text was when it first wrapped beside the buttons. Shorter
  // than that it goes back to one line, so the two widths never take turns.
  const [wrappedAt, setWrappedAt] = useState<number | null>(null);
  const boxed =
    photos.length > 0 || (wrappedAt !== null && value.length >= wrappedAt);
  const uploading = photos.some((photo) => photo.url === null);
  const canSend =
    (value.trim().length > 0 || photos.length > 0) && !uploading && !busy;
  const recording = dictation?.state === "recording";
  const right = dictation ? BUTTON * 2 : BUTTON;

  return (
    <Glass style={{ borderRadius: 28, padding: PAD }}>
      {editing ? (
        <View className="flex-row items-center justify-between pl-3">
          <Text className="text-muted-foreground text-[15px]">
            Editing message
          </Text>
          <Pressable
            accessibilityRole="button"
            className="min-h-11 justify-center px-3"
            onPress={onCancelEdit}
          >
            <Text className="text-[15px] font-medium">Cancel</Text>
          </Pressable>
        </View>
      ) : null}
      {photos.length > 0 ? (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8, padding: 6 }}
        >
          {photos.map((photo) => (
            <View key={photo.id}>
              <Image
                source={{ uri: photo.uri }}
                accessibilityLabel="Photo to send"
                accessibilityIgnoresInvertColors
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 14,
                  opacity: photo.url ? 1 : 0.5,
                }}
              />
              {photo.url ? null : (
                <View className="absolute inset-0 items-center justify-center">
                  <ActivityIndicator color={colors.text} />
                </View>
              )}
              <IconButton
                name={ICONS.close}
                label="Remove photo"
                size={12}
                className="bg-background absolute -top-1 -right-1 h-7 w-7"
                onPress={() => onRemovePhoto(photo.id)}
              />
            </View>
          ))}
        </ScrollView>
      ) : null}
      {/* No text-alignment class here: react-native-css 3.0 throws on one in
          release builds. */}
      <TextInput
        className="text-foreground px-1 py-2.5 text-[17px]"
        style={{
          minHeight: BUTTON,
          maxHeight: 160,
          marginLeft: boxed ? 8 : BUTTON,
          marginRight: boxed ? 8 : right,
          marginBottom: boxed ? BUTTON : 0,
        }}
        value={value}
        onChangeText={(text) => {
          if (wrappedAt !== null && text.length < wrappedAt) setWrappedAt(null);
          onChangeText(text);
        }}
        onContentSizeChange={({ nativeEvent }) => {
          if (!boxed && nativeEvent.contentSize.height > TWO_LINES) {
            setWrappedAt(value.length);
          }
        }}
        placeholder={`Message ${APP_NAME}`}
        placeholderTextColor={QUIET}
        accessibilityLabel={`Message ${APP_NAME}`}
        multiline
      />
      <View style={{ position: "absolute", left: PAD, bottom: PAD }}>
        <IconButton
          name={ICONS.add}
          label="Photos and more"
          size={22}
          disabled={editing}
          onPress={onMore}
        />
      </View>
      <View
        className="flex-row"
        style={{ position: "absolute", right: PAD, bottom: PAD }}
      >
        {dictation ? (
          dictation.state === "writing" ? (
            <View className="h-11 w-11 items-center justify-center">
              <ActivityIndicator
                accessibilityLabel="Writing what you said"
                color={colors.text}
              />
            </View>
          ) : (
            <IconButton
              name={recording ? ICONS.stop : ICONS.mic}
              label={recording ? "Stop dictating" : "Dictate"}
              color={recording ? "#FFFFFF" : undefined}
              className={recording ? "bg-destructive" : undefined}
              onPress={dictation.toggle}
            />
          )
        ) : null}
        {busy ? (
          <IconButton
            name={ICONS.stop}
            label="Stop answering"
            size={16}
            color={String(colors.background)}
            className="bg-foreground"
            onPress={onStop}
          />
        ) : (
          <IconButton
            name={ICONS.send}
            label="Send"
            color={String(colors.background)}
            className="bg-foreground"
            disabled={!canSend}
            onPress={onSend}
          />
        )}
      </View>
    </Glass>
  );
}
