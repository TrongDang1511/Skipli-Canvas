export interface Session {
  id: string;
  userId: string;
  title: string;
  latestHtml: string;
  s3Key?: string;
  s3VersionId?: string;
  logoS3Key?: string;
  menuS3Keys?: string[];
  presignedUrl?: string;
  presignedExpiresAt?: number;
  versionCount: number;
  // Thông tin One-Click Deploy (Bunny.net)
  publishedUrl?: string;
  publishedSlug?: string;
  publishedVersion?: string;
  lastPublishedAt?: string;
  // Thông tin Free Public Site (lưu DB, hiển thị tại /site/:slug)
  freeSiteUrl?: string;
  freeSiteSlug?: string;
  freeSiteVersion?: string;
  lastFreePublishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SessionMessageAttachments {
  logoUrl?: string;
  menuUrl?: string;
}

export interface SessionMessage {
  id: string;
  sessionId: string;
  userId: string;
  sender: 'user' | 'ai' | 'system';
  eventType?: 'manual_edit' | 'prompt_rollback';
  text: string;
  thinkingContent?: string;
  extractedHtml?: string;
  version?: string;
  s3Key?: string;
  s3VersionId?: string;
  attachments?: SessionMessageAttachments;
  createdAt: string;
}
