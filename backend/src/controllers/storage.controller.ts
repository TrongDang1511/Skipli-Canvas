import { Request, Response, NextFunction } from 'express';
import axios from 'axios';
import { storageService } from '../services/storage.service';
import { UploadPublicImageDto } from '../dtos/storage.dto';

export class StorageController {
  public getFiles = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    try {
      const files = await storageService.getUserStorageFiles(userId);
      res.status(200).json({
        success: true,
        data: files,
      });
    } catch (error: unknown) {
      next(error);
    }
  };

  public getGroupedFiles = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    try {
      const grouped = await storageService.getGroupedStorageFiles(userId);
      res.status(200).json({
        success: true,
        data: grouped,
      });
    } catch (error: unknown) {
      next(error);
    }
  };

  public downloadFile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const userId = req.user?.id;
    const { id } = req.params;
    const versionId = typeof req.query.versionId === 'string' ? req.query.versionId : undefined;

    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    try {
      const result = await storageService.getFileForDownload(userId, id, versionId);
      if (!result || !result.downloadUrl) {
        res.status(404).json({
          success: false,
          message: 'File not found in storage',
        });
        return;
      }

      // Trả về JSON chứa S3 Presigned Download URL cho Client tải trực tiếp
      res.status(200).json({
        success: true,
        downloadUrl: result.downloadUrl,
        fileName: result.fileName,
      });
    } catch (error: unknown) {
      next(error);
    }
  };

  public deleteFile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const userId = req.user?.id;
    const { id } = req.params;

    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    try {
      const deleted = await storageService.deleteStorageFile(userId, id);
      if (!deleted) {
        res.status(404).json({
          success: false,
          message: 'File not found or unauthorized to delete',
        });
        return;
      }

      res.status(200).json({
        success: true,
        message: 'File deleted successfully from storage',
      });
    } catch (error: unknown) {
      next(error);
    }
  };

  /**
   * Upload ảnh công khai dùng chung (Logo, Avatar, Gallery...) lên MinIO / S3
   */
  public uploadPublicImage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    try {
      const { imageBase64, folder, sessionId } = req.body as UploadPublicImageDto;
      const data = await storageService.uploadPublicImage(userId, imageBase64, folder, sessionId);

      res.status(200).json({
        success: true,
        data,
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'IMAGE_TOO_LARGE') {
        res.status(400).json({ success: false, message: 'Image must be under 5MB' });
        return;
      }
      if (error instanceof Error && error.message === 'INVALID_IMAGE_FORMAT') {
        res.status(400).json({ success: false, message: 'Invalid image format' });
        return;
      }
      next(error);
    }
  };

  /**
   * Chuyển toàn bộ link ảnh (http/https) trong HTML sang Base64 để file Export xem được ở mọi nơi
   */
  public inlineHtmlImages = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { html } = req.body as { html?: string };
      if (!html || typeof html !== 'string') {
        res.status(400).json({ success: false, message: 'html is required' });
        return;
      }

      const imgSrcRegex = /<img\b[^>]*?\bsrc=["'](https?:\/\/[^"']+)["']/gi;
      const rawUrls = new Set<string>();
      let match: RegExpExecArray | null;
      while ((match = imgSrcRegex.exec(html)) !== null) {
        rawUrls.add(match[1]);
      }

      let resultHtml = html;
      await Promise.all(
        Array.from(rawUrls).map(async (rawUrl) => {
          try {
            const cleanUrl = rawUrl.replace(/&amp;/g, '&');
            const imgRes = await axios.get<ArrayBuffer>(cleanUrl, {
              responseType: 'arraybuffer',
              timeout: 8000,
              headers: { 'User-Agent': 'Mozilla/5.0' },
            });
            const contentType = String(imgRes.headers['content-type'] || 'image/jpeg').split(';')[0].trim();
            if (!contentType.startsWith('image/')) return;
            const base64 = Buffer.from(imgRes.data).toString('base64');
            const dataUri = `data:${contentType};base64,${base64}`;
            resultHtml = resultHtml.split(rawUrl).join(dataUri);
          } catch {
            // Giữ nguyên URL gốc nếu ảnh không tải được
          }
        })
      );

      res.status(200).json({
        success: true,
        data: { html: resultHtml },
      });
    } catch (error: unknown) {
      next(error);
    }
  };
}

export const storageController = new StorageController();

