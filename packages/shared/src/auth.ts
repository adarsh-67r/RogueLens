import { z } from "zod";
import { OperatorRole } from "./enums";

export const LoginBody = z.object({
  email: z.email(),
  password: z.string().min(1).max(200),
});

export const OperatorView = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  role: OperatorRole,
});
export type OperatorView = z.infer<typeof OperatorView>;

export const MeResponse = z.object({ operator: OperatorView });
