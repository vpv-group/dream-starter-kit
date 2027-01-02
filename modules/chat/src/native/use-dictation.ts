import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";

import { problem, useChatApi } from "./api";
import { askInSettings } from "./use-photos";

export type DictationState = "idle" | "recording" | "writing";

/** Record a clip, then give its words to `onText` (`POST /transcribe`). */
export function useDictation(onText: (text: string) => void) {
  const api = useChatApi();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<DictationState>("idle");
  // Also covers the moments between two taps, before `state` is drawn.
  const working = useRef(false);

  // Leaving mid-recording: the recorder is released with the screen, and
  // other apps' sound comes back.
  useEffect(
    () => () => {
      void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    },
    [],
  );

  async function start() {
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      if (!permission.canAskAgain) {
        askInSettings("microphone", "dictate a message");
      }
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setState("recording");
  }

  async function finish() {
    setState("writing");
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (!recorder.uri) throw new Error("No recording");
    const { text } = await api.upload<{ text: string }>(
      "/transcribe",
      "audio",
      { uri: recorder.uri, name: "message.m4a", type: "audio/mp4" },
    );
    setState("idle");
    if (text.trim()) onText(text.trim());
  }

  return {
    state,
    async toggle() {
      if (working.current) return;
      working.current = true;
      try {
        await (state === "recording" ? finish() : start());
      } catch (error) {
        setState("idle");
        Alert.alert("That wasn't heard", problem(error));
      } finally {
        working.current = false;
      }
    },
  };
}
