"use client";

import { useEffect, useState } from "react";

import { openAdminAssistant } from "@acme/mod-kit/admin";

import { chatConfig } from "./api";
import { Composer } from "./Composer";

import "./assistant.css";

/**
 * The assistant's composer on the admin Home, under the greeting (manifest
 * `admin.assistant.composer`). Sending opens the assistant full width with
 * the message; Recents opens it on past conversations.
 */
export function AssistantComposer() {
  const [transcription, setTranscription] = useState(false);
  useEffect(() => {
    void chatConfig()
      .then((c) => setTranscription(c.transcriptionEnabled))
      .catch(() => undefined);
  }, []);
  return (
    <div className="mod-chat-assistant mod-chat-assistant--home">
      <Composer
        attachments={false}
        onRecents={() =>
          openAdminAssistant({ expanded: true, view: "conversations" })
        }
        onSubmit={(text) =>
          openAdminAssistant({ expanded: true, message: text })
        }
        transcription={transcription}
      />
    </div>
  );
}
