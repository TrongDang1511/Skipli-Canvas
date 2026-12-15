import { Router } from 'express';
import { storageController } from '../controllers/storage.controller';
import { authenticate } from '../middlewares/auth.middleware';
import { validateBody } from '../middlewares/validate.middleware';
import { uploadPublicImageSchema } from '../dtos/storage.dto';

const router = Router();

/**
 * @route   GET /api/storage/files
 * @desc    Lấy danh sách các tệp HTML snapshot của người dùng
 * @access  Private
 */
router.get('/files', authenticate, storageController.getFiles);

/**
 * @route   GET /api/storage/grouped
 * @desc    Lấy danh sách các tệp HTML snapshot được gom nhóm theo Session
 * @access  Private
 */
router.get('/grouped', authenticate, storageController.getGroupedFiles);

/**
 * @route   GET /api/storage/files/:id/download
 * @desc    Tải tệp HTML đính kèm về máy
 * @access  Private
 */
router.get('/files/:id/download', authenticate, storageController.downloadFile);

/**
 * @route   DELETE /api/storage/files/:id
 * @desc    Xóa tệp khỏi kho lưu trữ
 * @access  Private
 */
router.delete('/files/:id', authenticate, storageController.deleteFile);

/**
 * @route   POST /api/storage/public-image
 * @desc    Upload ảnh công khai dùng chung (logo, avatar, gallery...) lên MinIO/S3
 * @access  Private
 */
router.post(
  '/public-image',
  authenticate,
  validateBody(uploadPublicImageSchema),
  storageController.uploadPublicImage
);

router.post('/inline-images', authenticate, storageController.inlineHtmlImages);

export default router;
