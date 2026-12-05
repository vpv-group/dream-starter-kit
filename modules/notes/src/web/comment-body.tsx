"use client";

import type { ReactNode } from "react";

import { cn } from "@acme/ui";

import type { Comment } from "../validators/comment";

type RichNode = {
  type?: string;
  key?: string;
  value?: string;
  text?: string;
  children?: RichNode[];
};

function renderNodes(nodes: RichNode[] | undefined): ReactNode {
  if (!nodes?.length) return null;
  return nodes.map((node, i) => {
    if (typeof node.text === "string") {
      return <span key={i}>{node.text}</span>;
    }
    if (node.type === "mention") {
      return (
        <span
          key={i}
          className="bg-muted inline-block rounded-md px-1 py-0.5 text-sm font-medium"
          data-mention-key={node.key}
        >
          @{node.value ?? "user"}
        </span>
      );
    }
    if (node.type === "p" || !node.type) {
      return (
        <span key={i} className="block">
          {renderNodes(node.children)}
        </span>
      );
    }
    return <span key={i}>{renderNodes(node.children)}</span>;
  });
}

/** Renders comment `content_rich` with mention chips; falls back to `body`. */
export function CommentBody({
  comment,
  className,
}: {
  comment: Pick<Comment, "body" | "content_rich">;
  className?: string;
}) {
  const rich = comment.content_rich as RichNode[] | undefined;
  const hasMention = Array.isArray(rich)
    ? JSON.stringify(rich).includes('"type":"mention"')
    : false;

  if (hasMention && Array.isArray(rich) && rich.length > 0) {
    return (
      <div className={cn("mt-0.5 text-sm whitespace-pre-wrap", className)}>
        {renderNodes(rich)}
      </div>
    );
  }

  return (
    <p className={cn("mt-0.5 text-sm whitespace-pre-wrap", className)}>
      {comment.body?.trim() || "Comment"}
    </p>
  );
}
