"use client";

import { useFormFields } from "@payloadcms/ui";

import "./notifications.css";

/**
 * Push Notifications → side panel **Preview** (a UI field): the message as
 * it shows on a phone's lock screen, updated as you type. Phones shorten
 * long text, so the preview does too.
 */
export function NotificationPreview({ appName }: { appName: string }) {
  const title = useFormFields(([f]) => f.title?.value);
  const body = useFormFields(([f]) => f.body?.value);
  const heading = typeof title === "string" && title.trim() ? title : "Title";
  const text = typeof body === "string" ? body : "";

  return (
    <div className="kit-push-preview field-type">
      <div className="kit-push-preview__label">Preview</div>
      <div className="kit-push-preview__phone" aria-label="Lock screen preview">
        <div className="kit-push-preview__card">
          <div className="kit-push-preview__meta">
            <span className="kit-push-preview__icon" aria-hidden />
            <span>{appName}</span>
            <span className="kit-push-preview__time">now</span>
          </div>
          <div className="kit-push-preview__title">{heading}</div>
          {text ? <div className="kit-push-preview__body">{text}</div> : null}
        </div>
      </div>
    </div>
  );
}
