"use client";

import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useForm } from "react-hook-form";

import { Button } from "@acme/ui/button";
import { Card, CardHeader, CardTitle } from "@acme/ui/card";
import { Input } from "@acme/ui/input";
import { Label } from "@acme/ui/label";
import { toast } from "@acme/ui/toast";

import type { CreateReminderInput } from "../index";
import {
  createReminderSchema,
  reminderStatusLabel,
  useCancelReminder,
  useCreateReminder,
  useDeleteReminder,
  useReminders,
} from "../index";

export function RemindersPage() {
  const reminders = useReminders();
  const createReminder = useCreateReminder();
  const cancelReminder = useCancelReminder();
  const deleteReminder = useDeleteReminder();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateReminderInput>({
    resolver: standardSchemaResolver(createReminderSchema),
    defaultValues: { dueAt: "", channel: "push", title: "", body: "" },
  });

  async function onCreate(values: CreateReminderInput) {
    try {
      // datetime-local → ISO
      await createReminder.mutateAsync({
        ...values,
        dueAt: new Date(values.dueAt).toISOString(),
      });
      reset();
      toast.success("Reminder scheduled");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not schedule");
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 p-6">
      <form
        onSubmit={(e) => void handleSubmit(onCreate)(e)}
        className="flex flex-col gap-3"
      >
        <div className="grid gap-2">
          <Label htmlFor="dueAt">When</Label>
          <Input id="dueAt" type="datetime-local" {...register("dueAt")} />
          {errors.dueAt && (
            <p className="text-destructive text-sm">{errors.dueAt.message}</p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="title">What for? (optional)</Label>
          <Input id="title" maxLength={120} {...register("title")} />
          {errors.title && (
            <p className="text-destructive text-sm">{errors.title.message}</p>
          )}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="body">Note (optional)</Label>
          <Input id="body" maxLength={500} {...register("body")} />
          {errors.body && (
            <p className="text-destructive text-sm">{errors.body.message}</p>
          )}
        </div>
        <Button type="submit" disabled={createReminder.isPending}>
          {createReminder.isPending ? "Scheduling…" : "Schedule reminder"}
        </Button>
      </form>

      {reminders.isLoading ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : reminders.data && reminders.data.length > 0 ? (
        <ul className="grid gap-2">
          {reminders.data.map((r) => (
            <li key={r.id}>
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <CardTitle className="text-sm font-normal">
                    {r.title && (
                      <span className="font-medium">{r.title} · </span>
                    )}
                    {new Date(r.due_at).toLocaleString()} ·{" "}
                    <span
                      className={
                        r.status === "failed"
                          ? "text-destructive"
                          : "text-muted-foreground"
                      }
                    >
                      {reminderStatusLabel(r.status)}
                    </span>
                  </CardTitle>
                  <div className="flex gap-1">
                    {r.status === "pending" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void cancelReminder.mutateAsync(r.id)}
                      >
                        Cancel
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void deleteReminder.mutateAsync(r.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No reminders scheduled.</p>
      )}
    </div>
  );
}
