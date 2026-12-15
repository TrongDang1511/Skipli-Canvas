import { z } from 'zod';

export const chatRequestSchema = z.object({
  prompt: z
    .string({ message: 'Prompt must be a string' })
    .min(1, 'Prompt cannot be empty')
    .max(20000, 'Prompt cannot exceed 20000 characters'),
  sessionId: z.string().optional(),
  projectId: z.string().optional(),
  logoS3Key: z
    .string()
    .regex(/^(?:public-media|users)\/[a-z0-9\-_/.]+$/i, 'Invalid logoS3Key path')
    .optional(),
  menuS3Key: z
    .string()
    .regex(/^(?:public-media|users)\/[a-z0-9\-_/.]+$/i, 'Invalid menuS3Key path')
    .optional(),
  menuImageBase64: z
    .string()
    .regex(/^data:image\/(png|jpeg|jpg|webp);base64,/i, 'Invalid menu image format')
    .max(10 * 1024 * 1024, 'Menu image payload too large')
    .optional(),
});

export type ChatRequestDto = z.infer<typeof chatRequestSchema>;

