"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";

// KIT ADAPTATION: the app's <Toaster> is @acme/ui's, so toasts must go through
// its sonner instance (a direct "sonner" import can resolve to another copy).
import { toast as sonnerToast } from "@acme/ui/toast";

import { cn } from "../../lib/utils";
import { CheckCircleFillIcon, WarningIcon } from "./icons";

const iconsByType: Record<"success" | "error", ReactNode> = {
  error: <WarningIcon />,
  success: <CheckCircleFillIcon />,
};

export function toast(props: Omit<ToastProps, "id">) {
  return sonnerToast.custom((id) => (
    <Toast description={props.description} id={id} type={props.type} />
  ));
}

function Toast(props: ToastProps) {
  const { id, type, description } = props;

  const descriptionRef = useRef<HTMLDivElement>(null);
  const [multiLine, setMultiLine] = useState(false);

  useEffect(() => {
    const el = descriptionRef.current;
    if (!el) {
      return;
    }

    const update = () => {
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
      const lines = Math.round(el.scrollHeight / lineHeight);
      setMultiLine(lines > 1);
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);

    return () => ro.disconnect();
  }, []);

  return (
    <div className="toast-mobile:w-[356px] flex w-full justify-center">
      <div
        className={cn(
          "toast-mobile:w-fit bg-card border-border/50 flex w-full flex-row gap-3 rounded-lg border p-3 shadow-[var(--shadow-float)]",
          multiLine ? "items-start" : "items-center",
        )}
        data-testid="toast"
        key={id}
      >
        <div
          className={cn(
            "data-[type=error]:text-red-600 data-[type=success]:text-green-600",
            { "pt-1": multiLine },
          )}
          data-type={type}
        >
          {iconsByType[type]}
        </div>
        <div className="text-foreground text-sm" ref={descriptionRef}>
          {description}
        </div>
      </div>
    </div>
  );
}

type ToastProps = {
  id: string | number;
  type: "success" | "error";
  description: string;
};
