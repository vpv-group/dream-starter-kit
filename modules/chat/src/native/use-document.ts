import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { DocumentSuggestion, DocumentVersion } from "../documents";
import type { DocumentKind } from "../parts";
import { restoreTime } from "../documents";
import { useChatApi } from "./api";

/** Every document query starts with this, so a finished turn refreshes all. */
export const documentsKey = ["chat-document"] as const;

/** A document's versions, oldest first (`GET /document`). */
export function useDocument(id: string | null) {
  const api = useChatApi();
  return useQuery({
    queryKey: [...documentsKey, id],
    enabled: id !== null,
    queryFn: () =>
      api.get<DocumentVersion[]>(
        `/document?id=${encodeURIComponent(id ?? "")}`,
      ),
  });
}

export function useSuggestions(id: string, enabled: boolean) {
  const api = useChatApi();
  return useQuery({
    queryKey: [...documentsKey, id, "suggestions"],
    enabled,
    queryFn: () =>
      api.get<DocumentSuggestion[]>(
        `/suggestions?documentId=${encodeURIComponent(id)}`,
      ),
  });
}

/** Save an edit into the newest version, as the web's editor does. */
export function useSaveDocument(id: string) {
  const api = useChatApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (next: {
      title: string;
      kind: DocumentKind;
      content: string;
    }) =>
      api.send("POST", `/document?id=${encodeURIComponent(id)}`, {
        ...next,
        isManualEdit: true,
      }),
    onSuccess: (_, { content }) => {
      const key = [...documentsKey, id];
      queryClient.setQueryData<DocumentVersion[]>(key, (now) =>
        now?.map((v, i) => (i === now.length - 1 ? { ...v, content } : v)),
      );
      return queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** Go back to a version; the ones after it are deleted. */
export function useRestoreVersion(id: string) {
  const api = useChatApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (version: DocumentVersion) =>
      api.send(
        "DELETE",
        `/document?id=${encodeURIComponent(id)}&timestamp=${encodeURIComponent(
          restoreTime(version),
        )}`,
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: [...documentsKey, id] }),
  });
}
