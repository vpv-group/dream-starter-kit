"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Paperclip, X } from "lucide-react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@acme/ui/sheet";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";

import type { PortalMe } from "../../types";
import { fileSize, shortCaseNumber } from "../../format";
import {
  messageOf,
  useCreateCase,
  useUploadAttachment,
} from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import { attachmentProblem, newTicketSchema } from "../../validators/portal";

const NONE = "__none__";

/**
 * "New ticket" (ported from one-portal's create-ticket drawer, without the
 * HubSpot form branch). Creates a CRM case through the portal; attachments
 * upload after the ticket exists.
 */
export function NewTicketSheet({
  me,
  open,
  onOpenChange,
}: {
  me: PortalMe;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const create = useCreateCase();
  const upload = useUploadAttachment();
  const fileInput = useRef<HTMLInputElement>(null);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState("");
  const [priority, setPriority] = useState("");
  const [labels, setLabels] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const busy = create.isPending || upload.isPending;

  const submit = async () => {
    const parsed = newTicketSchema.safeParse({
      subject,
      description,
      type,
      priority,
      labels,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues)
        next[String(issue.path[0])] = issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    try {
      const res = await create.mutateAsync({
        subject: parsed.data.subject,
        description: parsed.data.description,
        type: parsed.data.type,
        priority: parsed.data.priority,
        labels: parsed.data.labels,
      });
      for (const file of files) {
        await upload
          .mutateAsync({ ownerType: "case", ownerId: res.id, file })
          .catch((e: unknown) => toast.error(`${file.name}: ${messageOf(e)}`));
      }
      toast.success(`Ticket ${shortCaseNumber(res.case_number)} created.`);
      // Go straight to the ticket: the page change closes the sheet. Closing
      // it first cleared the form on screen and navigated twice.
      router.push(`${PORTAL_PATHS.tickets}/${res.id}`);
    } catch (e) {
      toast.error(messageOf(e));
    }
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>New ticket</SheetTitle>
          <SheetDescription>
            Tell us what you need. We&apos;ll reply here
            {me.features.reply_by_email ? " and by email" : ""}.
          </SheetDescription>
        </SheetHeader>
        <form
          id="new-ticket"
          className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ticket-subject">Subject</Label>
            <Input
              id="ticket-subject"
              autoFocus
              maxLength={255}
              value={subject}
              aria-invalid={errors.subject ? true : undefined}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="A short summary"
            />
            {errors.subject ? (
              <p className="text-destructive text-xs">{errors.subject}</p>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ticket-type">Type</Label>
              <Select
                value={type || NONE}
                onValueChange={(v) => setType(v === NONE ? "" : v)}
              >
                <SelectTrigger id="ticket-type" className="w-full">
                  <SelectValue placeholder="Choose…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    <span className="text-muted-foreground">Not sure</span>
                  </SelectItem>
                  {me.types.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ticket-priority">Priority</Label>
              <Select
                value={priority || NONE}
                onValueChange={(v) => setPriority(v === NONE ? "" : v)}
              >
                <SelectTrigger id="ticket-priority" className="w-full">
                  <SelectValue placeholder="Choose…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>
                    <span className="text-muted-foreground">Normal</span>
                  </SelectItem>
                  {me.priorities.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {me.labels.length ? (
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">Labels</legend>
              <ToggleGroup
                type="multiple"
                variant="outline"
                size="sm"
                spacing={1.5}
                className="flex-wrap"
                value={labels}
                onValueChange={setLabels}
              >
                {me.labels.map((l) => (
                  <ToggleGroupItem
                    key={l.value}
                    value={l.value}
                    className="rounded-full px-3"
                  >
                    {l.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </fieldset>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="ticket-description">Description</Label>
            <Textarea
              id="ticket-description"
              rows={7}
              value={description}
              aria-invalid={errors.description ? true : undefined}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What happened, what you expected, steps to reproduce…"
            />
            {errors.description ? (
              <p className="text-destructive text-xs">{errors.description}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ticket-files">Attachments</Label>
            <input
              ref={fileInput}
              id="ticket-files"
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                e.target.value = "";
                setFiles((cur) =>
                  [
                    ...cur,
                    ...picked.filter((f) => {
                      const problem = attachmentProblem(f);
                      if (problem) toast.error(`${f.name}: ${problem}`);
                      return !problem;
                    }),
                  ].slice(0, 10),
                );
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex"
              disabled={files.length >= 10}
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip />
              {files.length ? "Add more files" : "Choose files"}
            </Button>
            {files.length ? (
              <ul className="flex flex-wrap gap-2">
                {files.map((f, i) => (
                  <li
                    key={`${f.name}-${i}`}
                    className="bg-muted flex items-center gap-1.5 rounded-md px-2 py-1 text-xs"
                  >
                    <Paperclip className="size-3" />
                    <span className="max-w-40 truncate">{f.name}</span>
                    <span className="text-muted-foreground">
                      {fileSize(f.size)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      className="-my-1 -mr-1"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </form>
        <SheetFooter className="flex-row justify-end gap-2 border-t">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" form="new-ticket" disabled={busy}>
            {busy ? "Creating…" : "Create ticket"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
