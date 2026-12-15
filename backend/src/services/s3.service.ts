import {
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  GetBucketVersioningCommand,
  PutBucketVersioningCommand,
  ListObjectVersionsCommand,
  PutBucketPolicyCommand,
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  CORSRule,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Client } from '../config/s3.config';
import { env } from '../config/env.config';

export interface S3CustomMetadata {
  sessionId?: string;
  sessionTitle?: string;
  version?: string;
  userId?: string;
  fileName?: string;
  [key: string]: string | undefined;
}

export interface S3UserFileItem {
  id: string;
  s3Key: string;
  userId: string;
  sessionId: string;
  sessionTitle: string;
  fileName: string;
  version: string;
  sizeBytes: number;
  presignedUrl: string;
  presignedExpiresAt: number;
  createdAt: string;
}

export class S3Service {
  private bucketName: string = env.s3BucketName;

  /**
   * Điều khiển bởi env.s3ObjectVersioning (mặc định true với path-style MinIO, false với virtual-hosted DO Spaces/R2).
   * Khi false, mỗi version HTML được lưu thành một file riêng (v1.1.html, v1.2.html...).
   */
  public supportsObjectVersioning(): boolean {
    return env.s3ObjectVersioning;
  }

  public buildHtmlVersionKey(userId: string, sessionId: string, versionStr: string): string {
    if (this.supportsObjectVersioning()) {
      return `users/${userId}/sessions/${sessionId}/index.html`;
    }
    const safeVersion = (versionStr || 'v1.1').replace(/[^a-zA-Z0-9._-]/g, '_');
    return `users/${userId}/sessions/${sessionId}/${safeVersion}.html`;
  }

  public async listObjectsByPrefix(prefix: string): Promise<Array<{ key: string; size: number; lastModified?: string }>> {
    try {
      const items: Array<{ key: string; size: number; lastModified?: string }> = [];
      let continuationToken: string | undefined;
      do {
        const res = await s3Client.send(
          new ListObjectsV2Command({
            Bucket: this.bucketName,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          })
        );
        for (const obj of res.Contents || []) {
          if (obj.Key) {
            items.push({
              key: obj.Key,
              size: obj.Size || 0,
              lastModified: obj.LastModified ? obj.LastModified.toISOString() : undefined,
            });
          }
        }
        continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
      } while (continuationToken);
      return items;
    } catch (error) {
      console.error(`[S3Service] Error listing objects for prefix ${prefix}:`, error);
      return [];
    }
  }

  /**
   * Tự động kiểm tra và kích hoạt S3 Bucket Versioning nếu chưa được bật
   */
  public async ensureBucketVersioningEnabled(): Promise<boolean> {
    if (!this.supportsObjectVersioning()) {
      console.log(`[S3Service] Object Versioning disabled (${this.bucketName}): lưu theo file version riêng.`);
      return false;
    }
    try {
      const checkCmd = new GetBucketVersioningCommand({ Bucket: this.bucketName });
      const res = await s3Client.send(checkCmd);
      if (res.Status !== 'Enabled') {
        const enableCmd = new PutBucketVersioningCommand({
          Bucket: this.bucketName,
          VersioningConfiguration: { Status: 'Enabled' },
        });
        await s3Client.send(enableCmd);
        console.log(`[S3Service] Đã kích hoạt Native Versioning cho Bucket: ${this.bucketName}`);
      } else {
        console.log(`[S3Service] Bucket ${this.bucketName} đã kích hoạt Native Versioning sẵn sàng.`);
      }
      return true;
    } catch (err) {
      console.warn('[S3Service] Kiểm tra Bucket Versioning:', err);
      return false;
    }
  }

  /**
   * Tự động kiểm tra và cấu hình chính sách Anonymous Read (Chỉ đọc công khai)
   * cho riêng thư mục images/ của các session và thư mục public-media/ trên MinIO,
   * trong khi bảo vệ tuyệt đối 100% các file mã nguồn index.html là Private.
   */
  public async ensurePublicBucketPolicyEnabled(): Promise<boolean> {
    if (env.s3PublicAcl) {
      console.log(`[S3Service] Public ACL enabled (${this.bucketName}): dùng ACL 'public-read' theo từng ảnh thay vì PutBucketPolicy.`);
      return true;
    }
    try {
      const policy = {
        Version: '2012-10-17',
        Statement: [
          {
            Sid: 'AllowPublicReadImagesOnly',
            Effect: 'Allow',
            Principal: '*',
            Action: ['s3:GetObject'],
            Resource: [
              `arn:aws:s3:::${this.bucketName}/users/*/sessions/*/images/*`,
              `arn:aws:s3:::${this.bucketName}/public-media/*`,
            ],
          },
        ],
      };

      await s3Client.send(
        new PutBucketPolicyCommand({
          Bucket: this.bucketName,
          Policy: JSON.stringify(policy),
        })
      );
      console.log(`[S3Service] Đã kích hoạt Public Policy cho thư mục images/ và public-media/ trên Bucket: ${this.bucketName}`);
      return true;
    } catch (err) {
      console.warn('[S3Service] Kiểm tra Bucket Policy:', err);
      return false;
    }
  }

  /**
   * Tự động kiểm tra và bổ sung rule CORS (GET, HEAD) cho các origin frontend trên env.corsAllowedOrigins
   * chỉ trên duy nhất bucket cấu hình trong .env (giữ nguyên toàn bộ rule CORS có sẵn của team).
   */
  public async ensureBucketCorsEnabled(): Promise<boolean> {
    if (env.s3ForcePathStyle) {
      // MinIO local tự mở CORS ở môi trường dev và nhiều phiên bản MinIO không hỗ trợ PutBucketCors qua S3 API
      return true;
    }

    const desiredOrigins = env.corsAllowedOrigins;
    if (!desiredOrigins || desiredOrigins.length === 0) {
      return true;
    }

    let existingRules: CORSRule[] = [];
    try {
      const res = await s3Client.send(
        new GetBucketCorsCommand({
          Bucket: this.bucketName,
        })
      );
      existingRules = res.CORSRules || [];
    } catch (err: unknown) {
      const errName = err && typeof err === 'object' && 'name' in err ? String((err as { name: string }).name) : '';
      const statusCode =
        err && typeof err === 'object' && '$metadata' in err
          ? Number((err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode)
          : 0;
      if (errName !== 'NoSuchCORSConfiguration' && statusCode !== 404) {
        console.warn('[S3Service] Không thể đọc cấu hình CORS hiện tại:', err);
        return false;
      }
    }

    const missingOrigins = desiredOrigins.filter((origin) => {
      return !existingRules.some((rule) => {
        const origins = rule.AllowedOrigins || [];
        const methods = (rule.AllowedMethods || []).map((m) => m.toUpperCase());
        const headers = rule.AllowedHeaders || [];
        const matchesOrigin = origins.includes('*') || origins.includes(origin);
        const matchesMethod = methods.includes('GET');
        const matchesHeaders = headers.includes('*') || headers.length === 0;
        return matchesOrigin && matchesMethod && matchesHeaders;
      });
    });

    if (missingOrigins.length === 0) {
      console.log(`[S3Service] Bucket ${this.bucketName} đã có CORS hợp lệ cho ${desiredOrigins.join(', ')}.`);
      return true;
    }

    try {
      const updatedRules: CORSRule[] = [
        ...existingRules,
        {
          AllowedOrigins: missingOrigins,
          AllowedMethods: ['GET', 'HEAD'],
          AllowedHeaders: ['*'],
          ExposeHeaders: ['ETag'],
          MaxAgeSeconds: 3600,
        },
      ];

      await s3Client.send(
        new PutBucketCorsCommand({
          Bucket: this.bucketName,
          CORSConfiguration: {
            CORSRules: updatedRules,
          },
        })
      );
      console.log(
        `[S3Service] Đã bổ sung CORS (GET, HEAD) trên Bucket ${this.bucketName} cho: ${missingOrigins.join(', ')}`
      );
      return true;
    } catch (err) {
      console.warn(`[S3Service] Không thể tự động cập nhật CORS cho Bucket ${this.bucketName}:`, err);
      return false;
    }
  }

  /**
   * Upload file HTML lên MinIO/S3 kèm S3 Custom Metadata (x-amz-meta-*),
   * trả về VersionId tự sinh từ S3 khi ghi đè thành công.
   */
  public async uploadHtml(
    s3Key: string,
    htmlContent: string,
    metadata?: S3CustomMetadata
  ): Promise<{ versionId?: string }> {
    try {
      // Mã hóa an toàn các giá trị metadata thành ASCII hợp lệ cho S3 HTTP Header
      const s3Metadata: Record<string, string> = {};
      if (metadata) {
        for (const [key, value] of Object.entries(metadata)) {
          if (value !== undefined && value !== null) {
            s3Metadata[key.toLowerCase()] = encodeURIComponent(String(value));
          }
        }
      }

      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        Body: Buffer.from(htmlContent, 'utf-8'),
        ContentType: 'text/html; charset=utf-8',
        CacheControl: 'max-age=3600, private',
        Metadata: Object.keys(s3Metadata).length > 0 ? s3Metadata : undefined,
      });
      const response = await s3Client.send(command);
      return { versionId: response.VersionId };
    } catch (error) {
      console.error(`[S3Service] Error uploading HTML to key: ${s3Key}`, error);
      throw error;
    }
  }

  /**
   * Sinh đường dẫn Public Static URL vĩnh viễn cho tệp hình ảnh lưu trên MinIO/S3,
   * hoàn toàn không kèm query parameters hay chữ ký HMAC tạm thời.
   */
  public getPublicStaticUrl(s3Key: string): string {
    const endpoint = (env.s3Endpoint || '').trim().replace(/\/+$/, '');
    const cleanKey = s3Key.replace(/^\/+/, '');
    if (!endpoint) {
      return `https://${this.bucketName}.s3.${env.s3Region}.amazonaws.com/${cleanKey}`;
    }
    if (!env.s3ForcePathStyle) {
      const parsed = new URL(endpoint);
      return `${parsed.protocol}//${this.bucketName}.${parsed.host}/${cleanKey}`;
    }
    return `${endpoint}/${this.bucketName}/${cleanKey}`;
  }

  /**
   * Upload tệp hình ảnh dạng Buffer (được bóc tách từ Base64) lên thư mục images của MinIO/S3
   * và sinh ngay Public Static URL vĩnh viễn (0ms, không bao giờ hết hạn) cho ảnh.
   */
  public async uploadImageBuffer(
    s3Key: string,
    buffer: Buffer,
    contentType: string = 'image/png'
  ): Promise<{ staticUrl: string }> {
    try {
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        Body: buffer,
        ContentType: contentType,
        CacheControl: 'max-age=31536000, public',
        ...(env.s3PublicAcl ? { ACL: 'public-read' } : {}),
      });
      await s3Client.send(command);

      return {
        staticUrl: this.getPublicStaticUrl(s3Key),
      };
    } catch (error) {
      console.error(`[S3Service] Error uploading image to key: ${s3Key}`, error);
      throw error;
    }
  }

  /**
   * Lấy S3 Custom Metadata gắn kèm file qua HeadObjectCommand (0 bytes download payload)
   */
  public async getObjectMetadata(s3Key: string): Promise<S3CustomMetadata | null> {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
      });
      const response = await s3Client.send(command);
      if (!response.Metadata) return {};

      const decoded: S3CustomMetadata = {};
      for (const [key, value] of Object.entries(response.Metadata)) {
        try {
          decoded[key] = decodeURIComponent(value);
        } catch {
          decoded[key] = value;
        }
      }
      return decoded;
    } catch (error) {
      console.warn(`[S3Service] HeadObject error for key ${s3Key}:`, error);
      return null;
    }
  }

  /**
   * Quét và lấy toàn bộ danh sách file HTML thực tế của user trên S3 (Zero-DB Reading)
   */
  /**
   * Check if an object exists in S3 bucket (HeadObject 0-byte check)
   */
  public async doesObjectExist(s3Key: string, versionId?: string): Promise<boolean> {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        VersionId: this.supportsObjectVersioning() ? versionId : undefined,
      });
      await s3Client.send(command);
      return true;
    } catch {
      return false;
    }
  }

    public async listUserFiles(userId: string): Promise<S3UserFileItem[]> {
    const userPrefix = `users/${userId}/`;
    try {
      const command = new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: userPrefix,
      });

      const response = await s3Client.send(command);
      const contents = response.Contents || [];
      const htmlFiles = contents.filter((item) => item.Key && item.Key.endsWith('.html'));

      const fileItems = await Promise.all(
        htmlFiles.map(async (item) => {
          const s3Key = item.Key!;
          const meta = (await this.getObjectMetadata(s3Key)) || {};

          // Ký Presigned View URL (Hạn 4 tiếng)
          const s3Info = await this.getOrGeneratePresignedViewUrl(s3Key);

          // Phân tích fallback từ s3Key: users/<userId>/sessions/<sessionId>/<version>.html
          const parts = s3Key.split('/');
          const sessionFromPath = parts.length >= 4 ? parts[3] : '';
          const rawFileName = parts[parts.length - 1] || 'website.html';
          const versionFromPath = rawFileName.replace('.html', '');

          const createdAt = item.LastModified ? item.LastModified.toISOString() : new Date().toISOString();

          return {
            id: s3Key.replace(/[^a-zA-Z0-9_-]/g, '_'),
            s3Key,
            userId,
            sessionId: meta.sessionid || sessionFromPath,
            sessionTitle: meta.sessiontitle || 'Phiên làm việc',
            fileName: meta.filename || rawFileName,
            version: meta.version || versionFromPath,
            sizeBytes: item.Size || 0,
            presignedUrl: s3Info.presignedUrl,
            presignedExpiresAt: s3Info.presignedExpiresAt,
            createdAt,
          };
        })
      );

      // Sắp xếp giảm dần theo thời gian tạo mới nhất
      return fileItems.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch (error) {
      console.error(`[S3Service] Error listing user files for userId ${userId}:`, error);
      return [];
    }
  }

  /**
   * Lấy hoặc tạo mới Presigned URL xem Live Preview (Hạn 4 tiếng = 14400s).
   * - Hỗ trợ versionId: Nếu truyền versionId, sẽ ký link xem đúng phiên bản đó.
   * - Tái sử dụng link cũ từ Database nếu chưa hết hạn để chống spam F5 và tối ưu 0ms.
   */
  public async getOrGeneratePresignedViewUrl(
    s3Key: string,
    cachedUrl?: string,
    cachedExpiresAt?: number,
    versionId?: string
  ): Promise<{ presignedUrl: string; presignedExpiresAt: number }> {
    const now = Date.now();
    const safetyBufferMs = 5 * 60 * 1000; // 5 phút trừ hao an toàn

    // 1. Kiểm tra cache còn hạn VÀ khớp với S3_ENDPOINT + S3_BUCKET_NAME trong .env hiện tại
    const activeEndpoint = (env.s3Endpoint || '').trim().replace(/\/+$/, '');
    let isCacheMatchingEndpoint = true;
    try {
      const expectedHost = activeEndpoint
        ? new URL(activeEndpoint).host
        : `${this.bucketName}.s3.${env.s3Region}.amazonaws.com`;
      isCacheMatchingEndpoint = Boolean(
        cachedUrl &&
        cachedUrl.includes(expectedHost) &&
        cachedUrl.includes(this.bucketName)
      );
    } catch {
      isCacheMatchingEndpoint = true;
    }

    if (!versionId && isCacheMatchingEndpoint && cachedUrl && cachedExpiresAt && cachedExpiresAt - now > safetyBufferMs) {
      return {
        presignedUrl: cachedUrl,
        presignedExpiresAt: cachedExpiresAt,
      };
    }

    const effectiveVersionId = this.supportsObjectVersioning() ? (versionId || undefined) : undefined;

    // 2. Ký link mới có thời hạn 4 tiếng (14400 giây)
    const expiresInSeconds = 14400;
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        VersionId: effectiveVersionId,
      });

      const presignedUrl = await getSignedUrl(s3Client, command, {
        expiresIn: expiresInSeconds,
      });

      const presignedExpiresAt = now + expiresInSeconds * 1000;

      return {
        presignedUrl,
        presignedExpiresAt,
      };
    } catch (error) {
      console.error(`[S3Service] Error generating presigned view URL for key: ${s3Key}, versionId: ${versionId}`, error);
      return {
        presignedUrl: '',
        presignedExpiresAt: 0,
      };
    }
  }

  /**
   * Sinh Presigned URL để AI Agent bên thứ 3 fetch mã nguồn dạng text/plain thô,
   * đảm bảo 100% không bị dịch sang Markdown khi tải bằng tool web_fetch.
   */
  public async getPresignedRawCodeUrl(s3Key: string, versionId?: string): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        VersionId: this.supportsObjectVersioning() ? (versionId || undefined) : undefined,
        ResponseContentType: 'text/plain; charset=utf-8',
      });

      const signedUrl = await getSignedUrl(s3Client, command, {
        expiresIn: 3600, // Hạn dùng 1 giờ
      });

      return signedUrl;
    } catch (error) {
      console.error(`[S3Service] Error generating presigned raw code URL for key: ${s3Key}:`, error);
      return '';
    }
  }

  /**
   * Đọc file nhị phân (ảnh Logo/Menu...) trực tiếp từ S3/MinIO/DO Spaces qua s3Client.
   */
  public async getObjectBuffer(s3Key: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    try {
      const res = await s3Client.send(
        new GetObjectCommand({
          Bucket: this.bucketName,
          Key: s3Key,
        })
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return {
        buffer: Buffer.from(bytes),
        contentType: (res.ContentType || 'image/png').split(';')[0].trim().toLowerCase(),
      };
    } catch (error) {
      console.warn(`[S3Service] Error reading object buffer for key ${s3Key}:`, (error as Error).message);
      return null;
    }
  }

  /**
   * Đọc toàn bộ nội dung text của file HTML từ MinIO/S3 (Dùng làm context cho AI ở Turn 2+).
   * Hỗ trợ truyền versionId để đọc đúng nội dung của phiên bản cụ thể.
   */
  public async getHtmlContent(s3Key: string, versionId?: string): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        VersionId: this.supportsObjectVersioning() ? (versionId || undefined) : undefined,
      });
      const response = await s3Client.send(command);
      if (!response.Body) return '';
      return await response.Body.transformToString('utf-8');
    } catch (error) {
      console.error(`[S3Service] Error reading HTML content for key: ${s3Key}, versionId: ${versionId}`, error);
      return '';
    }
  }

  /**
   * Ký Presigned URL trực tiếp để tải file về máy (Đính kèm header Content-Disposition: attachment).
   * Hỗ trợ tải đúng versionId cụ thể nếu có.
   */
  public async getPresignedDownloadUrl(s3Key: string, fileName: string, versionId?: string): Promise<string> {
    const sanitizedFileName = (fileName || 'skipli_canvas_website.html').replace(/"/g, '');
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        VersionId: this.supportsObjectVersioning() ? (versionId || undefined) : undefined,
        ResponseContentDisposition: `attachment; filename="${sanitizedFileName}"`,
      });

      return await getSignedUrl(s3Client, command, {
        expiresIn: 10, // Link tải có hiệu lực trong 10 giây
      });
    } catch (error) {
      console.error(`[S3Service] Error generating presigned download URL for key: ${s3Key}, versionId: ${versionId}`, error);
      throw error;
    }
  }

  /**
   * Xóa vĩnh viễn một Version cụ thể của file trên MinIO / S3 (Dùng khi Rollback).
   */
  public async deleteObjectVersion(s3Key: string, versionId: string): Promise<boolean> {
    if (!this.supportsObjectVersioning()) {
      return true;
    }
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
        VersionId: versionId,
      });
      await s3Client.send(command);
      return true;
    } catch (error) {
      console.error(`[S3Service] Error deleting object version for key: ${s3Key}, versionId: ${versionId}`, error);
      return false;
    }
  }

  /**
   * Liệt kê toàn bộ các version của một S3 Key (Sắp xếp từ mới nhất đến cũ nhất).
   */
  public async listObjectVersions(s3Key: string): Promise<Array<{
    versionId: string;
    isLatest: boolean;
    size: number;
    lastModified?: string;
  }>> {
    if (!this.supportsObjectVersioning()) {
      return [];
    }
    try {
      const command = new ListObjectVersionsCommand({
        Bucket: this.bucketName,
        Prefix: s3Key,
      });
      const response = await s3Client.send(command);
      const versions = response.Versions || [];
      return versions
        .filter((v) => v.Key === s3Key && v.VersionId)
        .map((v) => ({
          versionId: v.VersionId!,
          isLatest: Boolean(v.IsLatest),
          size: v.Size || 0,
          lastModified: v.LastModified ? v.LastModified.toISOString() : undefined,
        }));
    } catch (error) {
      console.error(`[S3Service] Error listing object versions for key: ${s3Key}`, error);
      return [];
    }
  }

  /**
   * Xóa file khỏi MinIO / S3 (Hoặc xóa Latest Marker)
   */
  public async deleteObject(s3Key: string): Promise<boolean> {
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: s3Key,
      });
      await s3Client.send(command);
      return true;
    } catch (error) {
      console.error(`[S3Service] Error deleting object at key: ${s3Key}`, error);
      return false;
    }
  }

  /**
   * Xóa toàn bộ objects (bao gồm toàn bộ versions và delete markers) theo tiền tố prefix.
   * Dùng khi xóa 1 Session hoặc dọn dẹp sạch sẽ toàn bộ thư mục con trên MinIO.
   */
  public async deleteObjectsByPrefix(prefix: string): Promise<number> {
    if (!this.supportsObjectVersioning()) {
      return this.deleteObjectsByPrefixStandard(prefix);
    }
    try {
      let totalDeleted = 0;
      let isTruncated = true;
      let nextKeyMarker: string | undefined;
      let nextVersionIdMarker: string | undefined;

      while (isTruncated) {
        const listCmd = new ListObjectVersionsCommand({
          Bucket: this.bucketName,
          Prefix: prefix,
          KeyMarker: nextKeyMarker,
          VersionIdMarker: nextVersionIdMarker,
        });

        const res = await s3Client.send(listCmd);
        const objectsToDelete: { Key: string; VersionId?: string }[] = [];

        if (res.Versions && res.Versions.length > 0) {
          for (const v of res.Versions) {
            if (v.Key) {
              objectsToDelete.push({ Key: v.Key, VersionId: v.VersionId });
            }
          }
        }

        if (res.DeleteMarkers && res.DeleteMarkers.length > 0) {
          for (const d of res.DeleteMarkers) {
            if (d.Key) {
              objectsToDelete.push({ Key: d.Key, VersionId: d.VersionId });
            }
          }
        }

        if (objectsToDelete.length > 0) {
          const deleteCmd = new DeleteObjectsCommand({
            Bucket: this.bucketName,
            Delete: {
              Objects: objectsToDelete,
              Quiet: true,
            },
          });
          await s3Client.send(deleteCmd);
          totalDeleted += objectsToDelete.length;
        }

        isTruncated = Boolean(res.IsTruncated);
        nextKeyMarker = res.NextKeyMarker;
        nextVersionIdMarker = res.NextVersionIdMarker;
      }

      return totalDeleted;
    } catch (error) {
      console.warn(`[S3Service] ListObjectVersions failed for prefix ${prefix}, falling back to ListObjectsV2:`, error);
      return this.deleteObjectsByPrefixStandard(prefix);
    }
  }

  private async deleteObjectsByPrefixStandard(prefix: string): Promise<number> {
    try {
      let totalDeleted = 0;
      let continuationToken: string | undefined;
      do {
        const listCmd = new ListObjectsV2Command({
          Bucket: this.bucketName,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        });
        const res = await s3Client.send(listCmd);
        const objectsToDelete = (res.Contents || [])
          .filter((item): item is { Key: string } => Boolean(item.Key))
          .map((item) => ({ Key: item.Key }));

        if (objectsToDelete.length > 0) {
          await s3Client.send(
            new DeleteObjectsCommand({
              Bucket: this.bucketName,
              Delete: { Objects: objectsToDelete, Quiet: true },
            })
          );
          totalDeleted += objectsToDelete.length;
        }
        continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
      } while (continuationToken);
      return totalDeleted;
    } catch (error) {
      console.error(`[S3Service] Error deleting objects by prefix ${prefix}:`, error);
      return 0;
    }
  }

  /**
   * Tự động quét và dọn dẹp các tệp ảnh mồ côi trong thư mục images/ của session trên MinIO
   * (khi người dùng thay thế ảnh bằng ảnh khác khi edit manually, hoặc rollback về phiên bản trước).
   */
  public async cleanupUnreferencedSessionImages(
    userId: string,
    sessionId: string,
    activeHtml: string
  ): Promise<string[]> {
    const prefix = `users/${userId}/sessions/${sessionId}/images/`;
    const deletedKeys: string[] = [];

    try {
      const listCmd = new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: prefix,
      });

      const res = await s3Client.send(listCmd);
      if (!res.Contents || res.Contents.length === 0) {
        return [];
      }

      for (const item of res.Contents) {
        if (!item.Key) continue;
        const fileName = item.Key.split('/').pop() || '';
        // Nếu tên file ảnh không còn xuất hiện trong chuỗi HTML hiện tại
        if (fileName && !activeHtml.includes(fileName)) {
          await this.deleteObjectsByPrefix(item.Key);
          deletedKeys.push(item.Key);
          console.log(`[S3Service] Đã dọn dẹp ảnh bị thay thế/hủy bỏ trên MinIO: ${item.Key}`);
        }
      }

      return deletedKeys;
    } catch (error) {
      console.error(`[S3Service] Error cleaning up unreferenced images for session ${sessionId}:`, error);
      return [];
    }
  }
}

export const s3Service = new S3Service();


