import { Share } from "react-native";

import type { DocumentKind } from "../parts";

/** The phone's own share sheet, with the document's text. */
export async function shareDocument({
  title,
  kind,
  content,
}: {
  title: string;
  kind: DocumentKind;
  content: string;
}) {
  await Share.share(
    kind === "image"
      ? { title, url: `data:image/png;base64,${content}` }
      : { title, message: content },
    { subject: title, dialogTitle: title },
  ).catch(() => undefined);
}
