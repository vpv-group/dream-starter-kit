/** Target languages for Notes page Translate (Notion-style list). */
export const TRANSLATE_LANGUAGES = [
  { id: "ar", label: "Arabic" },
  { id: "zh-Hans", label: "Chinese (Simplified)" },
  { id: "zh-Hant", label: "Chinese (Traditional)" },
  { id: "da", label: "Danish" },
  { id: "nl", label: "Dutch" },
  { id: "en", label: "English" },
  { id: "fi", label: "Finnish" },
  { id: "fr", label: "French" },
  { id: "de", label: "German" },
  { id: "he", label: "Hebrew" },
  { id: "id", label: "Indonesian" },
  { id: "it", label: "Italian" },
  { id: "ja", label: "Japanese" },
  { id: "ko", label: "Korean" },
  { id: "no", label: "Norwegian" },
  { id: "pt-BR", label: "Portuguese (Brazil)" },
  { id: "pt-PT", label: "Portuguese (Portugal)" },
  { id: "ru", label: "Russian" },
  { id: "es", label: "Spanish" },
  { id: "sv", label: "Swedish" },
  { id: "th", label: "Thai" },
  { id: "vi", label: "Vietnamese" },
] as const;

export type TranslateLanguageId = (typeof TRANSLATE_LANGUAGES)[number]["id"];

export function translateLanguageLabel(id: string): string {
  return TRANSLATE_LANGUAGES.find((l) => l.id === id)?.label ?? id;
}
