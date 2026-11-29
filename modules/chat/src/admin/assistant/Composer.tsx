"use client";

import type { KeyboardEvent } from "react";
import { useEffect, useRef, useState } from "react";

import { transcribe, uploadImage } from "./api";
import {
  AssistantMark,
  CloseIcon,
  HistoryIcon,
  MicIcon,
  PlusIcon,
  SendIcon,
  SpinnerIcon,
  StopIcon,
} from "./icons";

export interface Attachment {
  url: string;
  contentType: string;
  name: string;
}

/**
 * The message box (the panel's and Home's): a growing text area, then a
 * row with attach, voice and send. Enter sends; Shift+Enter is a new line.
 */
export function Composer({
  attachments = true,
  autoFocus = false,
  busy = false,
  onRecents,
  onStop,
  onSubmit,
  placeholder = "Ask anything…",
  transcription = false,
}: {
  /** Show the attach button (the panel; Home sends text only). */
  attachments?: boolean;
  autoFocus?: boolean;
  /** A reply is streaming: Send becomes Stop. */
  busy?: boolean;
  /** Home's composer shows a Recents button too. */
  onRecents?: () => void;
  onStop?: () => void;
  onSubmit: (text: string, files: Attachment[]) => void;
  placeholder?: string;
  transcription?: boolean;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    if (autoFocus) area.current?.focus();
  }, [autoFocus]);

  // Grow with the text, up to a third of the screen.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, window.innerHeight / 3)}px`;
  }, [text]);

  const canSend = (text.trim().length > 0 || files.length > 0) && !uploading;

  const send = () => {
    if (!canSend || busy) return;
    onSubmit(text.trim(), files);
    setText("");
    setFiles([]);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const attach = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    setError(null);
    try {
      const added = await Promise.all([...list].map((f) => uploadImage(f)));
      setFiles((prev) => [...prev, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const toggleVoice = async () => {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setUploading(true);
        transcribe(new Blob(chunks, { type: rec.mimeType }))
          .then((said) =>
            setText((prev) => (prev ? `${prev} ${said}` : said).trim()),
          )
          .catch((err: unknown) =>
            setError(err instanceof Error ? err.message : "Couldn't hear that"),
          )
          .finally(() => setUploading(false));
      };
      recorder.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setError("Microphone access was blocked.");
    }
  };

  return (
    <form
      className="mod-chat-assistant__composer"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      {files.length > 0 ? (
        <ul className="mod-chat-assistant__files">
          {files.map((f) => (
            <li key={f.url}>
              <span>{f.name}</span>
              <button
                aria-label={`Remove ${f.name}`}
                className="mod-chat-assistant__icon-btn mod-chat-assistant__icon-btn--small"
                onClick={() =>
                  setFiles((prev) => prev.filter((x) => x.url !== f.url))
                }
                type="button"
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <textarea
        aria-label="Message"
        className="mod-chat-assistant__input"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        ref={area}
        rows={2}
        value={text}
      />
      {error ? (
        <p className="mod-chat-assistant__composer-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mod-chat-assistant__composer-row">
        <span className="mod-chat-assistant__composer-mark">
          <AssistantMark size={18} />
        </span>
        <span className="mod-chat-assistant__composer-actions">
          {onRecents ? (
            <>
              <button
                className="mod-chat-assistant__text-btn"
                onClick={onRecents}
                type="button"
              >
                <HistoryIcon /> Recents
              </button>
              <span
                aria-hidden="true"
                className="mod-chat-assistant__divider"
              />
            </>
          ) : null}
          {attachments ? (
            <>
              <button
                aria-label="Attach an image"
                className="mod-chat-assistant__icon-btn"
                disabled={uploading}
                onClick={() => fileInput.current?.click()}
                title="Attach an image"
                type="button"
              >
                <PlusIcon />
              </button>
              <input
                accept="image/jpeg,image/png"
                hidden
                multiple
                onChange={(e) => void attach(e.target.files)}
                ref={fileInput}
                type="file"
              />
            </>
          ) : null}
          {transcription ? (
            <button
              aria-label={recording ? "Stop recording" : "Speak"}
              aria-pressed={recording}
              className="mod-chat-assistant__icon-btn"
              onClick={() => void toggleVoice()}
              title={recording ? "Stop recording" : "Speak"}
              type="button"
            >
              {recording ? <StopIcon /> : <MicIcon />}
            </button>
          ) : null}
          {busy ? (
            <button
              aria-label="Stop"
              className="mod-chat-assistant__send"
              onClick={onStop}
              title="Stop"
              type="button"
            >
              <StopIcon />
            </button>
          ) : (
            <button
              aria-label="Send"
              className="mod-chat-assistant__send"
              disabled={!canSend}
              title="Send"
              type="submit"
            >
              {uploading ? <SpinnerIcon /> : <SendIcon />}
            </button>
          )}
        </span>
      </div>
    </form>
  );
}
