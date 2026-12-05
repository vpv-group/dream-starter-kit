import { z } from "zod/v4";

export const createItemSchema = z.object({
  title: z.string().min(1).max(200),
});
export type CreateItemInput = z.infer<typeof createItemSchema>;
