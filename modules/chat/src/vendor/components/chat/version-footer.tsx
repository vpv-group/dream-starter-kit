"use client";

import type { Dispatch, SetStateAction } from "react";
import { useCallback, useState } from "react";
import { isAfter } from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon, DiffIcon } from "lucide-react";
import { motion } from "motion/react";
import { useSWRConfig } from "swr";

import type { Document } from "../../lib/db/schema";
import { useArtifact } from "../../hooks/use-artifact";
import { API_BASE } from "../../lib/constants";
import { cn, getDocumentTimestampByIndex } from "../../lib/utils";
import { LoaderIcon } from "./icons";

type VersionFooterProps = {
  handleVersionChange: (type: "next" | "prev" | "toggle" | "latest") => void;
  documents: Document[] | undefined;
  currentVersionIndex: number;
  mode: "edit" | "diff";
  setMode: Dispatch<SetStateAction<"edit" | "diff">>;
};

export const VersionFooter = ({
  handleVersionChange,
  documents,
  currentVersionIndex,
  mode,
  setMode,
}: VersionFooterProps) => {
  const { artifact } = useArtifact();

  const { mutate } = useSWRConfig();
  const [isMutating, setIsMutating] = useState(false);

  const isFirst = currentVersionIndex === 0;
  const isLast = documents
    ? currentVersionIndex === documents.length - 1
    : true;
  const handlePrevious = useCallback(() => {
    handleVersionChange("prev");
  }, [handleVersionChange]);

  const handleNext = useCallback(() => {
    handleVersionChange("next");
  }, [handleVersionChange]);

  const handleToggleMode = useCallback(() => {
    setMode(mode === "diff" ? "edit" : "diff");
  }, [mode, setMode]);

  const handleRestore = useCallback(async () => {
    if (!documents) {
      return;
    }

    setIsMutating(true);

    try {
      await mutate(
        `${API_BASE}/document?id=${artifact.documentId}`,
        await fetch(
          `${API_BASE}/document?id=${artifact.documentId}&timestamp=${getDocumentTimestampByIndex(
            documents,
            currentVersionIndex,
          )}`,
          {
            method: "DELETE",
          },
        ),
        {
          optimisticData: documents
            ? [
                ...documents.filter((document) =>
                  isAfter(
                    new Date(document.createdAt),
                    new Date(
                      getDocumentTimestampByIndex(
                        documents,
                        currentVersionIndex,
                      ),
                    ),
                  ),
                ),
              ]
            : [],
        },
      );
    } finally {
      setIsMutating(false);
    }
  }, [artifact.documentId, currentVersionIndex, documents, mutate]);

  const handleLatest = useCallback(() => {
    setMode("edit");
    handleVersionChange("latest");
  }, [handleVersionChange, setMode]);

  if (!documents) {
    return null;
  }

  return (
    <motion.div
      animate={{ opacity: 1 }}
      className="border-border/50 bg-background z-50 flex w-full shrink-0 items-center justify-between gap-3 border-t px-4 py-3"
      exit={{ opacity: 0, transition: { duration: 0 } }}
      initial={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <button
            className="text-muted-foreground hover:bg-muted hover:text-foreground flex size-7 items-center justify-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
            disabled={isFirst}
            onClick={handlePrevious}
            type="button"
          >
            <ChevronLeftIcon className="size-4" />
          </button>
          <span className="text-muted-foreground min-w-[4rem] text-center text-xs tabular-nums">
            {currentVersionIndex + 1} of {documents.length}
          </span>
          <button
            className="text-muted-foreground hover:bg-muted hover:text-foreground flex size-7 items-center justify-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30"
            disabled={isLast}
            onClick={handleNext}
            type="button"
          >
            <ChevronRightIcon className="size-4" />
          </button>
        </div>

        <button
          className={cn(
            "text-muted-foreground hover:bg-muted hover:text-foreground flex size-7 items-center justify-center rounded-md transition-colors",
            mode === "diff" && "bg-muted text-foreground",
          )}
          onClick={handleToggleMode}
          title="Show changes"
          type="button"
        >
          <DiffIcon className="size-4" />
        </button>
      </div>

      <div className="flex flex-row gap-2">
        <button
          className="bg-foreground text-background inline-flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-150 hover:opacity-90 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
          disabled={isMutating}
          onClick={handleRestore}
          type="button"
        >
          Restore
          {isMutating ? (
            <div className="animate-spin">
              <LoaderIcon size={14} />
            </div>
          ) : null}
        </button>
        <button
          className="border-border hover:bg-muted inline-flex items-center justify-center rounded-lg border px-3 py-1.5 text-sm font-medium transition-all duration-150 active:scale-[0.98]"
          onClick={handleLatest}
          type="button"
        >
          Latest
        </button>
      </div>
    </motion.div>
  );
};
