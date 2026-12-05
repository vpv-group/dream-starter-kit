"use client";

/**
 * Kit Settings dialog for Notes AI — model picker only.
 * API keys stay server-side via the Vercel AI Gateway (`AI_GATEWAY_API_KEY` /
 * OIDC); never ask the browser for a key (golden rules #3 / #6).
 * Leave upstream `settings-dialog.tsx` untouched for plate:sync.
 */
import * as React from "react";

import { CopilotPlugin } from "@platejs/ai/react";
import { Check, ChevronsUpDown, Settings, Wand2Icon } from "lucide-react";
import { useEditorRef } from "platejs/react";

import { CHAT_MODELS, DEFAULT_AI_MODEL } from "@acme/config";

import { Button } from "../components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import { cn } from "../lib/utils";
import { aiChatPlugin } from "./notes-ai-kit";

type Model = { label: string; value: string };

const models: Model[] = CHAT_MODELS.map((m) => ({
  label: m.name,
  value: m.id,
}));

const defaultModel =
  models.find((m) => m.value === DEFAULT_AI_MODEL) ?? models[0]!;

export function NotesSettingsDialog() {
  const editor = useEditorRef();
  const [tempModel, setTempModel] = React.useState(defaultModel);
  const [open, setOpen] = React.useState(false);
  const [openModel, setOpenModel] = React.useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const chatOptions = editor.getOptions(aiChatPlugin).chatOptions ?? {};
    editor.setOption(aiChatPlugin, "chatOptions", {
      ...chatOptions,
      body: {
        ...chatOptions.body,
        model: tempModel.value,
      },
    });

    const completeOptions =
      editor.getOptions(CopilotPlugin).completeOptions ?? {};
    editor.setOption(CopilotPlugin, "completeOptions", {
      ...completeOptions,
      body: {
        ...completeOptions.body,
        model: tempModel.value,
      },
    });

    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="default"
          className={cn(
            "group fixed right-4 bottom-4 z-50 size-10 overflow-hidden",
            "rounded-full shadow-md hover:shadow-lg",
          )}
        >
          <Settings className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-xl">AI Settings</DialogTitle>
          <DialogDescription>
            Choose a model from the kit catalog. Requests use the server AI
            Gateway — no browser API keys.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-10" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="bg-muted size-8 rounded-full p-2">
                <Wand2Icon className="text-muted-foreground size-4" />
              </div>
              <h4 className="font-semibold">Model</h4>
            </div>

            <div className="group relative">
              <label
                className="bg-background text-foreground absolute start-1 top-0 z-10 block -translate-y-1/2 px-2 text-xs font-medium"
                htmlFor="select-model"
              >
                Model
              </label>
              <Popover open={openModel} onOpenChange={setOpenModel}>
                <PopoverTrigger id="select-model" asChild>
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full justify-between"
                    aria-expanded={openModel}
                    role="combobox"
                  >
                    <span>{tempModel.label}</span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0">
                  <Command>
                    <CommandInput placeholder="Search model..." />
                    <CommandEmpty>No model found.</CommandEmpty>
                    <CommandList>
                      <CommandGroup>
                        {models.map((m) => (
                          <CommandItem
                            key={m.value}
                            value={m.value}
                            onSelect={() => {
                              setTempModel(m);
                              setOpenModel(false);
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 size-4",
                                tempModel.value === m.value
                                  ? "opacity-100"
                                  : "opacity-0",
                              )}
                            />
                            <span>{m.label}</span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <Button size="lg" className="w-full" type="submit">
            Save changes
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
