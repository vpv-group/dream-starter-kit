import { useRef, useState } from "react";
import { Alert, Linking } from "react-native";
import { randomUUID } from "expo-crypto";
import * as ImagePicker from "expo-image-picker";

import { problem, useChatApi } from "./api";

/** A photo in the message being written. `url` is set once it is uploaded. */
export interface Photo {
  id: string;
  uri: string;
  name: string;
  contentType: string;
  url: string | null;
}

export type SentPhoto = Photo & { url: string };

const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  // Under the upload's 5 MB, and the host's own limit on a request.
  quality: 0.5,
  // HEIC photos arrive as JPEG, which the server takes.
  preferredAssetRepresentationMode:
    ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

export function usePhotos() {
  const api = useChatApi();
  const [photos, setPhotos] = useState<Photo[]>([]);
  // Uploads finish later, maybe after their photo was taken off again.
  const wanted = useRef(new Set<string>());

  function remove(id: string) {
    wanted.current.delete(id);
    setPhotos((now) => now.filter((p) => p.id !== id));
  }

  async function add(asset: ImagePicker.ImagePickerAsset) {
    const contentType =
      asset.mimeType === "image/png" ? "image/png" : "image/jpeg";
    const photo: Photo = {
      id: randomUUID(),
      uri: asset.uri,
      name: contentType === "image/png" ? "photo.png" : "photo.jpg",
      contentType,
      url: null,
    };
    wanted.current.add(photo.id);
    setPhotos((now) => [...now, photo]);
    try {
      const { url } = await api.upload<{ url: string }>(
        "/files/upload",
        "file",
        { uri: photo.uri, name: photo.name, type: contentType },
      );
      setPhotos((now) =>
        now.map((p) => (p.id === photo.id ? { ...p, url } : p)),
      );
    } catch (error) {
      if (!wanted.current.has(photo.id)) return;
      remove(photo.id);
      Alert.alert("That photo wasn't added", problem(error));
    }
  }

  return {
    photos,
    uploading: photos.some((p) => p.url === null),
    remove,
    clear() {
      wanted.current.clear();
      setPhotos([]);
    },
    /** Give photos back to the field after a message that wasn't sent. */
    restore(sent: readonly Photo[]) {
      for (const photo of sent) wanted.current.add(photo.id);
      setPhotos((now) => (now.length > 0 ? now : [...sent]));
    },
    async choose() {
      try {
        const result = await ImagePicker.launchImageLibraryAsync({
          ...OPTIONS,
          allowsMultipleSelection: true,
        });
        if (!result.canceled) await Promise.all(result.assets.map(add));
      } catch {
        Alert.alert("Your photos couldn't open", "Please try again.");
      }
    },
    async take() {
      try {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          askInSettings("camera", "take a photo");
          return;
        }
        const result = await ImagePicker.launchCameraAsync(OPTIONS);
        if (!result.canceled) await Promise.all(result.assets.map(add));
      } catch {
        Alert.alert("The camera couldn't open", "Please try again.");
      }
    },
  };
}

/** The person said no before, so only Settings can change it. */
export function askInSettings(what: string, why: string) {
  Alert.alert(
    `Allow the ${what}`,
    `To ${why} here, turn on the ${what} for this app in Settings.`,
    [
      { text: "Not now", style: "cancel" },
      { text: "Open Settings", onPress: () => void Linking.openSettings() },
    ],
  );
}
