import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery } from "@tanstack/react-query";

import { useChatApi } from "./api";

export interface ChatModelChoice {
  id: string;
  name: string;
  provider: string;
  description: string;
}

interface ModelsAnswer {
  models: ChatModelChoice[];
  defaultModel: string;
  capabilities: Record<string, { vision: boolean }>;
}

const STORAGE_KEY = "chat-model";

/** The models staff offer, and the one this person picked on this phone. */
export function useModels() {
  const api = useChatApi();
  const { data } = useQuery({
    queryKey: ["chat-models"],
    staleTime: 60 * 60 * 1000,
    queryFn: () => api.get<ModelsAnswer>("/models"),
  });
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        if (current && stored) setPicked((now) => now ?? stored);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  const models = data?.models ?? [];
  // A model staff took off the list falls back to their default.
  const current =
    models.find((m) => m.id === picked) ??
    models.find((m) => m.id === data?.defaultModel) ??
    null;
  return {
    models,
    current,
    canSeePhotos: current
      ? (data?.capabilities[current.id]?.vision ?? false)
      : false,
    pick(id: string) {
      setPicked(id);
      AsyncStorage.setItem(STORAGE_KEY, id).catch(() => undefined);
    },
  };
}
