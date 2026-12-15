import { ChatMessageAttachments } from './chat.types';

export interface Session {
  id: string;
  userId: string;
  title: string;
  latestHtml: string;
  s3Key?: string;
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
  attachments?: ChatMessageAttachments;
  createdAt: string;
}

export interface SessionDetail {
  session: Session;
  messages: SessionMessage[];
}

