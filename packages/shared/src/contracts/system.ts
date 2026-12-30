import { z } from "zod";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  runtime: z.string(),
  timestamp: z.iso.datetime(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const helloQuerySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name cannot be empty")
    .max(50, "Name must be 50 characters or fewer")
    .optional(),
});
export type HelloQuery = z.infer<typeof helloQuerySchema>;

export const helloResponseSchema = z.object({
  message: z.string(),
  name: z.string(),
  timestamp: z.iso.datetime(),
});
export type HelloResponse = z.infer<typeof helloResponseSchema>;

export const validationErrorResponseSchema = z.object({
  error: z.string(),
  issues: z.array(
    z.object({
      slot: z.string(),
      issues: z.array(
        z.object({
          message: z.string(),
          path: z.string().optional(),
        }),
      ),
    }),
  ),
});
export type ValidationErrorResponse = z.infer<
  typeof validationErrorResponseSchema
>;
