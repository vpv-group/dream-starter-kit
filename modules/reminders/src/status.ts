/** What a reminder's status means to the person who scheduled it. */
const STATUS_LABELS: Record<string, string> = {
  pending: "Scheduled",
  processing: "Sending",
  sent: "Sent",
  canceled: "Canceled",
  failed: "Failed to send",
};

export function reminderStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}
