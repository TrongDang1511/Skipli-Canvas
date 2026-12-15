import { z } from 'zod';

export interface StorageFileVersionItem {
  id: string;
  fileName: string;
  version: string;
  versionId?: string;
  type?: 'ai' | 'manual';
  s3Key: string;
  sizeBytes: number;
  sizeFormatted: string;
  presignedUrl?: string;
  isActive: boolean;
  createdAt: string;
}

export interface GroupedSessionStorageItem {
  sessionId: string;
  sessionTitle: string;
  activeVersion: string;
  totalFiles: number;
  updatedAt: string;
  files: StorageFileVersionItem[];
}

export const ALLOWED_PUBLIC_IMAGE_FOLDERS = ['logos', 'menus', 'avatars', 'gallery', 'assets'] as const;

export const uploadPublicImageSchema = z.object({
  imageBase64: z
    .string({ message: 'imageBase64 is required' })
    .regex(
      /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i,
      'Invalid image format. Supported: PNG, JPG, WEBP, SVG'
    ),
  folder: z.enum(ALLOWED_PUBLIC_IMAGE_FOLDERS).default('logos'),
  sessionId: z.string().trim().min(1).optional(),
});

export type UploadPublicImageDto = z.infer<typeof uploadPublicImageSchema>;

export const groupedStorageResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(
    z.object({
      sessionId: z.string(),
      sessionTitle: z.string(),
      activeVersion: z.string(),
      totalFiles: z.number(),
      updatedAt: z.string(),
      files: z.array(
        z.object({
          id: z.string(),
          fileName: z.string(),
          version: z.string(),
          versionId: z.string().optional(),
          type: z.enum(['ai', 'manual']).optional(),
          s3Key: z.string(),
          sizeBytes: z.number(),
          sizeFormatted: z.string(),
          presignedUrl: z.string().optional(),
          isActive: z.boolean(),
          createdAt: z.string(),
        })
      ),
    })
  ),
});
