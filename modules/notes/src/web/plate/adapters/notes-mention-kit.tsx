"use client";

/**
 * Kit-owned MentionKit: real workspace people instead of Plate demo names.
 * `pnpm plate:sync` never overwrites this file.
 */
import * as React from "react";

import type { TComboboxInputElement, TMentionElement } from "platejs";
import type { PlateElementProps } from "platejs/react";

import { getMentionOnSelectItem } from "@platejs/mention";
import { MentionInputPlugin, MentionPlugin } from "@platejs/mention/react";
import { IS_APPLE, KEYS } from "platejs";
import {
  PlateElement,
  useFocused,
  useReadOnly,
  useSelected,
} from "platejs/react";

import { cn } from "../lib/utils";
import { useMounted } from "../hooks/use-mounted";
import { inlineSuggestionVariants } from "../lib/suggestion";
import {
  InlineCombobox,
  InlineComboboxContent,
  InlineComboboxEmpty,
  InlineComboboxGroup,
  InlineComboboxInput,
  InlineComboboxItem,
} from "../components/ui/inline-combobox";
import { useNotesMentionables } from "./notes-mentionables";

export function NotesMentionElement(
  props: PlateElementProps<TMentionElement> & { prefix?: string },
) {
  const { element, prefix = "@" } = props;
  const selected = useSelected();
  const focused = useFocused();
  const mounted = useMounted();
  const readOnly = useReadOnly();

  return (
    <PlateElement
      {...props}
      className={cn(
        "bg-muted inline-block rounded-md px-1.5 py-0.5 align-baseline text-sm font-medium",
        inlineSuggestionVariants(),
        !readOnly && "cursor-pointer",
        selected && focused && "ring-ring ring-2",
        element.children[0]?.[KEYS.bold] === true && "font-bold",
        element.children[0]?.[KEYS.italic] === true && "italic",
        element.children[0]?.[KEYS.underline] === true && "underline",
      )}
      attributes={{
        ...props.attributes,
        contentEditable: false,
        "data-slate-value": element.value,
        "data-mention-key": element.key,
        draggable: true,
      }}
    >
      {mounted && IS_APPLE ? (
        <>
          {props.children}
          {prefix}
          {element.value}
        </>
      ) : (
        <>
          {prefix}
          {element.value}
          {props.children}
        </>
      )}
    </PlateElement>
  );
}

const onSelectItem = getMentionOnSelectItem();

export function NotesMentionInputElement(
  props: PlateElementProps<TComboboxInputElement>,
) {
  const { editor, element } = props;
  const [search, setSearch] = React.useState("");
  const mentionables = useNotesMentionables();

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mentionables;
    return mentionables.filter((item) => item.text.toLowerCase().includes(q));
  }, [mentionables, search]);

  return (
    <PlateElement {...props} as="span">
      <InlineCombobox
        value={search}
        element={element}
        setValue={setSearch}
        showTrigger={false}
        trigger="@"
      >
        <span className="bg-muted ring-ring inline-block rounded-md px-1.5 py-0.5 align-baseline text-sm focus-within:ring-2">
          <InlineComboboxInput />
        </span>

        <InlineComboboxContent className="my-1.5">
          <InlineComboboxEmpty>
            {mentionables.length === 0 ? "No people to mention" : "No results"}
          </InlineComboboxEmpty>

          <InlineComboboxGroup>
            {filtered.map((item) => (
              <InlineComboboxItem
                key={item.key}
                value={item.text}
                keywords={item.kind ? [item.kind] : undefined}
                onClick={() => onSelectItem(editor, item, search)}
              >
                <span className="flex w-full items-center justify-between gap-3">
                  <span>{item.text}</span>
                  {item.kind ? (
                    <span className="text-muted-foreground text-xs capitalize">
                      {item.kind}
                    </span>
                  ) : null}
                </span>
              </InlineComboboxItem>
            ))}
          </InlineComboboxGroup>
        </InlineComboboxContent>
      </InlineCombobox>

      {props.children}
    </PlateElement>
  );
}

export const NotesMentionKit = [
  MentionPlugin.configure({
    options: {
      triggerPreviousCharPattern: /^$|^[\s"']$/,
    },
  }).withComponent(NotesMentionElement),
  MentionInputPlugin.withComponent(NotesMentionInputElement),
];
