// Permissions AI Chat asks for on iOS and Android (docs/NATIVE.md): photos
// and the camera for attachments, the microphone for dictation. Change the
// wording by passing a plugin again in apps/expo/app.config.ts.
const interop = (plugin) => plugin.default ?? plugin;
const withImagePicker = interop(require("expo-image-picker/app.plugin"));
const withAudio = interop(require("expo-audio/app.plugin"));

const MICROPHONE = "Dictate messages instead of typing them.";

module.exports = (config) =>
  withAudio(
    withImagePicker(config, {
      photosPermission: "Attach photos to your messages.",
      cameraPermission: "Take photos to attach to your messages.",
      // `false` would take the microphone away from dictation as well.
      microphonePermission: MICROPHONE,
    }),
    {
      microphonePermission: MICROPHONE,
      // Recording stops when the app is left; nothing plays in the background.
      enableBackgroundPlayback: false,
      enableBackgroundRecording: false,
    },
  );
