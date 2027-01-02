import { useEffect, useState } from "react";
import * as Clipboard from "expo-clipboard";

import { IconButton, ICONS } from "./icon";

export const copyText = (text: string) => Clipboard.setStringAsync(text);

/** Copies, then shows a checkmark for a moment. */
export function CopyButton({
  text,
  label = "Copy",
  size = 18,
}: {
  text: string;
  label?: string;
  size?: number;
}) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <IconButton
      name={copied ? ICONS.check : ICONS.copy}
      label={copied ? "Copied" : label}
      size={size}
      disabled={!text}
      onPress={() => {
        void copyText(text)
          .then(() => setCopied(true))
          .catch(() => undefined);
      }}
    />
  );
}
