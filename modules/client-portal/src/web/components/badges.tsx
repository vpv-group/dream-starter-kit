"use client";

import { ArrowDown, ArrowUp, Minus } from "lucide-react";

import { Badge } from "@acme/ui/badge";

import type { StatusView } from "../../types";
import { ToneBadge } from "./primitives";

/** A ticket's client-facing status (label + tone from the portal settings). */
export function TicketStatusBadge({ status }: { status: StatusView }) {
  return (
    <ToneBadge tone={status.tone} dot>
      {status.label}
    </ToneBadge>
  );
}

const PRIORITY: Record<string, { icon: typeof ArrowUp; tone: string }> = {
  High: { icon: ArrowUp, tone: "destructive" },
  Medium: { icon: Minus, tone: "warning" },
  Low: { icon: ArrowDown, tone: "neutral" },
};

/** Ported from one-portal's PriorityBadge; values are the CRM's picklist. */
export function PriorityBadge({
  priority,
  showIcon = true,
}: {
  priority: string | null | undefined;
  showIcon?: boolean;
}) {
  if (!priority) return null;
  const p = PRIORITY[priority];
  if (!p) return <Badge variant="outline">{priority}</Badge>;
  const Icon = p.icon;
  return (
    <ToneBadge tone={p.tone}>
      {showIcon ? <Icon /> : null}
      {priority}
    </ToneBadge>
  );
}

export function LabelBadges({
  labels,
  options,
}: {
  labels: string[];
  options?: { value: string; label: string; tone: string }[];
}) {
  if (!labels.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {labels.map((l) => {
        const o = options?.find((x) => x.value === l);
        return (
          <ToneBadge key={l} tone={o?.tone ?? "neutral"}>
            {o?.label ?? l}
          </ToneBadge>
        );
      })}
    </span>
  );
}
