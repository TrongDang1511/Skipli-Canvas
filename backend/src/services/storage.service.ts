import { randomUUID } from 'crypto';
import { StorageFileMetadata } from '../models/storage.model';
import { s3Service } from './s3.service';
import { sessionRepository } from '../repositories/session.repository';
import {
  ALLOWED_PUBLIC_IMAGE_FOLDERS,
  GroupedSessionStorageItem,
  StorageFileVersionItem,
} from '../dtos/storage.dto';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export class StorageService {
  /**
   * Quét và lấy danh sách file thực tế từ MinIO / S3 (Zero-DB Reading)
   */
  public async getUserStorageFiles(userId: string): Promise<StorageFileMetadata[]> {
    const s3Files = await s3Service.listUserFiles(userId);
    return s3Files;
  }

  /**
   * Lấy danh sách file lưu trữ được phân nhóm logic theo từng Session.
   * Hoạt động 100% trên cơ chế S3 Native Versioning của file index.html duy nhất.
   * Trích xuất chính xác nguồn gốc (AI vs Manual Edit), đánh dấu isActive và ký link Preview.
   */
  public async getGroupedStorageFiles(userId: string): Promise<GroupedSessionStorageItem[]> {
    // 1. Lấy danh sách sessions của user từ Firestore / Memory
    const sessions = await sessionRepository.findSessionsByUserId(userId);
    const result: GroupedSessionStorageItem[] = [];

    for (const session of sessions) {
      const defaultS3Key = session.s3Key || `users/${userId}/sessions/${session.id}/index.html`;
      const messages = await sessionRepository.findMessagesBySessionId(session.id, userId);

      // Xác định activeVersion của session
      let activeVersion = 'v1.1';
      if (session.versionCount > 0) {
        activeVersion = `v1.${session.versionCount}`;
      }

      const files: StorageFileVersionItem[] = [];

      if (s3Service.supportsObjectVersioning()) {
        // 1A. MinIO / S3 Native Versioning (VersionId trên 1 key index.html)
        const s3Versions = await s3Service.listObjectVersions(defaultS3Key);
        if (!s3Versions || s3Versions.length === 0) {
          continue;
        }

        const msgByVersionId = new Map<string, (typeof messages)[0]>();
        for (const msg of messages) {
          if (msg.s3VersionId) {
            msgByVersionId.set(msg.s3VersionId, msg);
          }
        }
        if (session.s3VersionId && msgByVersionId.has(session.s3VersionId)) {
          activeVersion = (msgByVersionId.get(session.s3VersionId)!.version || activeVersion)
            .replace(/\s*\([^)]*\)/g, '')
            .trim();
        }

        for (const v of s3Versions) {
          const msg = msgByVersionId.get(v.versionId);
          const isManual = msg?.sender === 'system' || msg?.eventType === 'manual_edit';
          const type: 'ai' | 'manual' = isManual ? 'manual' : 'ai';
          const rawVersion = msg?.version || (v.isLatest ? activeVersion : 'v1.X');
          const versionLabel = rawVersion.replace(/\s*\([^)]*\)/g, '').trim();
          const isActive = Boolean(session.s3VersionId ? session.s3VersionId === v.versionId : v.isLatest);

          const s3Info = await s3Service.getOrGeneratePresignedViewUrl(defaultS3Key, undefined, undefined, v.versionId);

          files.push({
            id: `${defaultS3Key.replace(/[^a-zA-Z0-9_-]/g, '_')}__${v.versionId}`,
            fileName: 'index.html',
            version: versionLabel,
            versionId: v.versionId,
            type,
            s3Key: defaultS3Key,
            sizeBytes: v.size,
            sizeFormatted: formatBytes(v.size),
            presignedUrl: s3Info.presignedUrl,
            isActive,
            createdAt: v.lastModified || msg?.createdAt || session.updatedAt,
          });
        }
      } else {
        // 1B. DigitalOcean Spaces / Path-based versioning (v1.1.html, v1.2.html...)
        const sessionPrefix = `users/${userId}/sessions/${session.id}/`;
        const objects = await s3Service.listObjectsByPrefix(sessionPrefix);
        const htmlObjects = objects.filter((o) => o.key.endsWith('.html'));
        if (htmlObjects.length === 0) {
          continue;
        }

        const msgByKey = new Map<string, (typeof messages)[0]>();
        const msgByVersion = new Map<string, (typeof messages)[0]>();
        for (const msg of messages) {
          if (msg.s3Key) msgByKey.set(msg.s3Key, msg);
          if (msg.version) {
            msgByVersion.set(msg.version.replace(/\s*\([^)]*\)/g, '').trim(), msg);
          }
        }

        for (const obj of htmlObjects) {
          const rawFileName = obj.key.split('/').pop() || 'index.html';
          const versionFromFile = rawFileName.replace(/\.html$/i, '');
          const msg = msgByKey.get(obj.key) || msgByVersion.get(versionFromFile);
          const isManual = msg?.sender === 'system' || msg?.eventType === 'manual_edit';
          const type: 'ai' | 'manual' = isManual ? 'manual' : 'ai';
          const versionLabel = (msg?.version || (versionFromFile === 'index' ? activeVersion : versionFromFile))
            .replace(/\s*\([^)]*\)/g, '')
            .trim();
          const isActive = session.s3Key ? session.s3Key === obj.key : obj.key === defaultS3Key;
          if (isActive) {
            activeVersion = versionLabel;
          }

          const s3Info = await s3Service.getOrGeneratePresignedViewUrl(obj.key);

          files.push({
            id: `${obj.key.replace(/[^a-zA-Z0-9_-]/g, '_')}__${versionLabel}`,
            fileName: rawFileName,
            version: versionLabel,
            versionId: versionLabel,
            type,
            s3Key: obj.key,
            sizeBytes: obj.size,
            sizeFormatted: formatBytes(obj.size),
            presignedUrl: s3Info.presignedUrl,
            isActive,
            createdAt: obj.lastModified || msg?.createdAt || session.updatedAt,
          });
        }
      }

      // Sắp xếp các files trong session theo thời gian tạo mới nhất lên đầu
      files.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      result.push({
        sessionId: session.id,
        sessionTitle: session.title || 'Untitled Project',
        activeVersion,
        totalFiles: files.length,
        updatedAt: session.updatedAt || (files[0]?.createdAt ?? new Date().toISOString()),
        files,
      });
    }

    // 6. Sắp xếp các Session theo updatedAt giảm dần (Session nào vừa tương tác thì lên đầu)
    return result.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  /**
   * Tạo Presigned Download URL (Hạn 10s) cho file HTML trên S3.
   * Hỗ trợ tải đúng versionId cụ thể nếu người dùng chọn phiên bản trong quá khứ.
   */
  public async getFileForDownload(
    userId: string,
    fileIdOrS3Key: string,
    versionId?: string
  ): Promise<{ downloadUrl: string; fileName: string } | null> {
    let s3Key = fileIdOrS3Key;
    let targetVersionId = versionId;
    let fileName = 'index.html';

    // 1. Phân tích nếu fileId có dạng `${s3Key}__${versionId}` (từ Grouped Storage modal)
    if (fileIdOrS3Key.includes('__')) {
      const parts = fileIdOrS3Key.split('__');
      if (parts.length >= 2) {
        targetVersionId = targetVersionId || parts[parts.length - 1];
        s3Key = parts[0];
      }
    }

    // 2. Kiểm tra nếu fileIdOrS3Key chính là sessionId trực tiếp của user
    const directSession = await sessionRepository.findSessionById(s3Key, userId);
    if (directSession) {
      s3Key = directSession.s3Key || `users/${userId}/sessions/${directSession.id}/index.html`;
      targetVersionId = targetVersionId || directSession.s3VersionId;
      if (directSession.title) {
        const cleanTitle = directSession.title.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_');
        if (cleanTitle) {
          fileName = `${cleanTitle}.html`;
        }
      }
    }

    // 3. Nếu s3Key là dạng id encode (users_..._html), tìm lại session gốc
    if (s3Key.startsWith('users_')) {
      const sessions = await sessionRepository.findSessionsByUserId(userId);
      for (const s of sessions) {
        if (s3Key.includes(s.id)) {
          if (!s3Service.supportsObjectVersioning() && targetVersionId && /^v\d+/i.test(targetVersionId)) {
            s3Key = `users/${userId}/sessions/${s.id}/${targetVersionId}.html`;
            targetVersionId = undefined;
          } else {
            s3Key = s.s3Key || `users/${userId}/sessions/${s.id}/index.html`;
            targetVersionId = targetVersionId || s.s3VersionId;
          }
          if (s.title) {
            const cleanTitle = s.title.trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_');
            if (cleanTitle) {
              fileName = `${cleanTitle}.html`;
            }
          }
          break;
        }
      }
    }

    // 4. Chuẩn hóa định dạng s3Key nếu thiếu tiền tố users/${userId}/
    if (!s3Key.startsWith(`users/${userId}/`)) {
      const cleanParts = s3Key.split('sessions/');
      if (cleanParts.length >= 2) {
        s3Key = `users/${userId}/sessions/${cleanParts[1]}`;
      } else {
        s3Key = `users/${userId}/sessions/${s3Key}/index.html`;
      }
    }

    // 5. Đảm bảo s3Key trỏ đến một file .html hợp lệ (không ghi đè các file v1.X.html)
    if (!s3Key.endsWith('.html')) {
      s3Key = s3Key.replace(/\/+$/, '') + '/index.html';
    }

    // 6. Check if file actually exists in S3 before generating download link
    const fileExists = await s3Service.doesObjectExist(s3Key, targetVersionId);
    if (!fileExists) {
      return null;
    }

    try {
      const downloadUrl = await s3Service.getPresignedDownloadUrl(s3Key, fileName, targetVersionId);
      return { downloadUrl, fileName };
    } catch (err) {
      console.warn(`[StorageService] Lỗi tạo presigned download URL cho key ${s3Key}, versionId: ${targetVersionId}:`, err);
      return null;
    }
  }

  /**
   * Xóa file vật lý khỏi MinIO / S3
   */
  public async deleteStorageFile(userId: string, fileIdOrS3Key: string): Promise<boolean> {
    const cleanIdOrKey = fileIdOrS3Key.includes('__') ? fileIdOrS3Key.split('__')[0] : fileIdOrS3Key;
    const userFiles = await s3Service.listUserFiles(userId);
    const target = userFiles.find(
      (f) => f.id === fileIdOrS3Key || f.id === cleanIdOrKey || f.s3Key === fileIdOrS3Key
    );

    const s3KeyToDelete = target ? target.s3Key : fileIdOrS3Key;

    // Chặn triệt để lỗ hổng IDOR: Bắt buộc s3Key phải bắt đầu bằng prefix của chính user đó
    if (!s3KeyToDelete || !s3KeyToDelete.startsWith(`users/${userId}/`)) {
      return false;
    }

    if (s3KeyToDelete.endsWith('/index.html')) {
      const sessionPrefix = s3KeyToDelete.replace(/\/index\.html$/, '/');
      await s3Service.deleteObjectsByPrefix(sessionPrefix);
      return true;
    }
    const deletedS3 = await s3Service.deleteObject(s3KeyToDelete);
    return deletedS3;
  }

  /**
   * Upload ảnh công khai dùng chung (Logo, Avatar, Gallery...) lên MinIO / S3.
   * Trả về cả url tĩnh (public) lẫn s3Key (relative path để lưu DB).
   */
  public async uploadPublicImage(
    userId: string,
    imageBase64: string,
    folder: (typeof ALLOWED_PUBLIC_IMAGE_FOLDERS)[number] = 'logos',
    sessionId?: string
  ): Promise<{ url: string; s3Key: string }> {
    const match = imageBase64.match(/^data:(image\/(?:png|jpeg|jpg|webp|svg\+xml));base64,(.+)$/i);
    if (!match) {
      throw new Error('INVALID_IMAGE_FORMAT');
    }

    const mimeType = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');

    if (buffer.length > 5 * 1024 * 1024) {
      throw new Error('IMAGE_TOO_LARGE');
    }

    const ext = mimeType.includes('svg')
      ? 'svg'
      : mimeType.includes('png')
      ? 'png'
      : mimeType.includes('webp')
      ? 'webp'
      : 'jpg';

    const s3Key = sessionId
      ? `users/${userId}/sessions/${sessionId}/images/${folder}_${randomUUID()}.${ext}`
      : `public-media/${folder}/${userId}/${randomUUID()}.${ext}`;

    const result = await s3Service.uploadImageBuffer(s3Key, buffer, mimeType);
    return {
      url: result.staticUrl,
      s3Key,
    };
  }
}

export const storageService = new StorageService();



