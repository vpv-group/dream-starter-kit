import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useTheme } from "expo-router";

import { APP_NAME } from "@acme/config";
import { Text } from "@acme/ui-native/text";

import type { DictationState } from "./use-dictation";
import type { Photo } from "./use-photos";
import { Glass } from "./glass";
import { BUTTON, IconButton, ICONS, QUIET } from "./icon";

const PAD = 6;
/** Above and below the words. Equal, so a single line sits in the middle. */
const TEXT_PAD = 8;
/** Where the words start in the box, in line with the photos and the plus. */
const TEXT_LEFT = 12;
/** One line of 17-point text, before the phone's own text size. */
const LINE = 21;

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
  const { fontScale } = useWindowDimensions();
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
          contentContainerStyle={{
            gap: 8,
            paddingTop: PAD,
            paddingHorizontal: TEXT_LEFT,
          }}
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
                box={24}
                className="bg-background absolute top-1 right-1"
                onPress={() => onRemovePhoto(photo.id)}
              />
            </View>
          ))}
        </ScrollView>
      ) : null}
      {/* The field is as tall as its words and this view centers it, because
          iOS starts the words of a multiline field at its top. */}
      <View
        style={{
          minHeight: boxed ? undefined : BUTTON,
          justifyContent: "center",
          marginLeft: boxed ? TEXT_LEFT : BUTTON + 4,
          marginRight: boxed ? TEXT_LEFT : right + 4,
          marginBottom: boxed ? BUTTON : 0,
        }}
      >
        {/* No text-alignment class here: react-native-css 3.0 throws on one
            in release builds. */}
        <TextInput
          className="text-foreground text-[17px]"
          // Top and bottom by name: React Native gives a multiline field on iOS
          // a top padding of 5 that `py-*` doesn't replace.
          style={{
            maxHeight: 160,
            paddingTop: TEXT_PAD,
            paddingBottom: TEXT_PAD,
            paddingHorizontal: 0,
          }}
          value={value}
          onChangeText={(text) => {
            if (wrappedAt !== null && text.length < wrappedAt)
              setWrappedAt(null);
            onChangeText(text);
          }}
          onContentSizeChange={({ nativeEvent }) => {
            const oneAndAHalf = TEXT_PAD * 2 + LINE * fontScale * 1.5;
            if (!boxed && nativeEvent.contentSize.height > oneAndAHalf) {
              setWrappedAt(value.length);
            }
          }}
          placeholder={`Ask ${APP_NAME}`}
          placeholderTextColor={QUIET}
          accessibilityLabel={`Ask ${APP_NAME}`}
          multiline
        />
      </View>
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
            <View className="h-[44px] w-[44px] items-center justify-center">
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
