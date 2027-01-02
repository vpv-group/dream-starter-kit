// Permissions AI Chat asks for on iOS and Android (docs/NATIVE.md): photos
// and the camera for attachments, the microphone for dictation. An app that already
// writes these texts in apps/expo/app.config.ts (`ios.infoPlist`) keeps its own.
const interop = (plugin) => plugin.default ?? plugin;
const withImagePicker = interop(require("expo-image-picker/app.plugin"));
const withAudio = interop(require("expo-audio/app.plugin"));

module.exports = (config) => {
  const own = config.ios?.infoPlist ?? {};
  const photos =
    own.NSPhotoLibraryUsageDescription ?? "Attach photos to your messages.";
  const camera =
    own.NSCameraUsageDescription ?? "Take photos to attach to your messages.";
  const microphone =
    own.NSMicrophoneUsageDescription ??
    "Dictate messages instead of typing them.";
  return withAudio(
    withImagePicker(config, {
      photosPermission: photos,
      cameraPermission: camera,
      // `false` would take the microphone away from dictation as well.
      microphonePermission: microphone,
    }),
    {
      microphonePermission: microphone,
      // Recording stops when the app is left; nothing plays in the background.
      enableBackgroundPlayback: false,
      enableBackgroundRecording: false,
    },
  );
};
