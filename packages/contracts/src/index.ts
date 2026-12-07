import { z } from "zod";

const label = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .refine((value) => [...value].every((character) => character.charCodeAt(0) >= 32));
const id = z.string().min(1).max(100);
const port = z.number().int().min(1).max(65535);
const pid = z.number().int().min(2);
const threadId = z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
const url = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((value) => {
    try {
      const parsed = new URL(value);
      return !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  });
const serverIds = z.array(id).max(300);

export const registerSchema = z.object({
  pid,
  port,
  project: label.optional(),
  name: label.optional(),
  group: label.optional(),
  cwd: z.string().max(4096).optional(),
  url: url.optional(),
  web: z.boolean().optional(),
  threadId: threadId.optional(),
  chatName: label.optional(),
});
export const createGroupSchema = z.object({
  name: label,
  serverIds: serverIds.optional(),
  primaryId: id.nullable().optional(),
});
export const updateGroupSchema = createGroupSchema.partial();
export const stopSchema = z.object({ ids: serverIds.min(1) });
export const serverSchema = z.object({
  id,
  project: z.string(),
  name: z.string(),
  port,
  cwd: z.string(),
  url: url.nullable(),
  pid: pid.optional(),
  startedAt: z.string().optional(),
  web: z.boolean(),
  status: z.enum(["running", "stopped"]),
  groupId: id.nullable(),
  threadId: threadId.nullable(),
  chatName: z.string().nullable(),
});
export const groupSchema = z.object({ id, name: label, primaryId: id.nullable() });
export const stateSchema = z.object({
  servers: z.array(serverSchema),
  groups: z.array(groupSchema),
});
export const stopResultSchema = z.object({ id, stopped: z.boolean(), message: z.string() });
export const stopResponseSchema = z.object({ results: z.array(stopResultSchema) });
export const registrationResultSchema = z.object({ id });
export type Server = z.infer<typeof serverSchema>;
export type Group = z.infer<typeof groupSchema>;
export type State = z.infer<typeof stateSchema>;
export type StopResult = z.infer<typeof stopResultSchema>;
