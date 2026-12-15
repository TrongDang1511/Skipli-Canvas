import { randomUUID } from 'crypto';
import { Session, SessionMessage, SessionMessageAttachments } from '../models/session.model';
import { sessionRepository } from '../repositories/session.repository';
import { publishedSiteRepository } from '../repositories/published-site.repository';
import { userRepository } from '../repositories/user.repository';
import { s3Service } from './s3.service';
import { bunnyService } from './bunny.service';

export class SessionService {
  private createHttpError(message: string, status: number): Error {
    return Object.assign(new Error(message), { status });
  }
  public async getUserSessions(userId: string): Promise<Session[]> {
    return sessionRepository.findSessionsByUserId(userId);
  }

  public async getSessionDetail(userId: string, sessionId: string): Promise<{ session: Session; messages: SessionMessage[] } | null> {
    const session = await sessionRepository.findSessionById(sessionId, userId);
    if (!session) return null;

    // Tự động kiểm tra và làm mới Presigned URL nếu hết hạn 4 tiếng
    if (session.s3Key) {
      try {
        const s3Info = await s3Service.getOrGeneratePresignedViewUrl(
          session.s3Key,
          session.presignedUrl,
          session.presignedExpiresAt
        );
        if (s3Info.presignedUrl && s3Info.presignedUrl !== session.presignedUrl) {
          session.presignedUrl = s3Info.presignedUrl;
          session.presignedExpiresAt = s3Info.presignedExpiresAt;
          await sessionRepository.updateSession(session.id, userId, {
            presignedUrl: session.presignedUrl,
            presignedExpiresAt: session.presignedExpiresAt,
          });
        }
      } catch (s3Err) {
        console.warn('[SessionService] Refresh presignedUrl error:', s3Err);
      }
    }

    const messages = await sessionRepository.findMessagesBySessionId(sessionId, userId);
    return { session, messages };
  }

  public async getSessionContext(
    userId: string,
    sessionId: string
  ): Promise<{
    session: Session | null;
    latestHtml: string;
    codeUrl?: string;
    history: { role: 'user' | 'assistant'; content: string }[];
  }> {
    if (!sessionId || !sessionId.trim()) {
      return { session: null, latestHtml: '', history: [] };
    }

    const session = await sessionRepository.findSessionById(sessionId.trim(), userId);
    if (!session) {
      return { session: null, latestHtml: '', history: [] };
    }

    // Tự động kiểm tra và làm mới Presigned URL nếu hết hạn
    if (session.s3Key) {
      try {
        const s3Info = await s3Service.getOrGeneratePresignedViewUrl(
          session.s3Key,
          session.presignedUrl,
          session.presignedExpiresAt
        );
        if (s3Info.presignedUrl && s3Info.presignedUrl !== session.presignedUrl) {
          session.presignedUrl = s3Info.presignedUrl;
          session.presignedExpiresAt = s3Info.presignedExpiresAt;
          await sessionRepository.updateSession(session.id, userId, {
            presignedUrl: session.presignedUrl,
            presignedExpiresAt: session.presignedExpiresAt,
          });
        }
      } catch (s3Err) {
        console.warn('[SessionService] getSessionContext refresh S3 error:', s3Err);
      }
    }

    let latestHtml = session.latestHtml || '';
    let codeUrl: string | undefined;

    if (session.s3Key) {
      try {
        // Sinh Presigned URL dạng text/plain để AI gọi web_fetch đọc raw code on-demand
        codeUrl = await s3Service.getPresignedRawCodeUrl(session.s3Key, session.s3VersionId);
      } catch (codeUrlErr) {
        console.warn('[SessionService] Error generating rawCodeUrl:', codeUrlErr);
      }
    }

    const messages = await sessionRepository.findMessagesBySessionId(sessionId.trim(), userId);

    // Lấy tối đa 10 tin nhắn gần nhất để AI hiểu trọn vẹn context và lịch sử trò chuyện
    const recentMessages = messages.slice(-10);
    const history = recentMessages.map((msg) => {
      if (msg.sender === 'system') {
        return {
          role: 'user' as const,
          content: `[System Notice: User saved manual edits on the canvas]`,
        };
      }
      return {
        role: (msg.sender === 'ai' ? 'assistant' : 'user') as 'user' | 'assistant',
        content: msg.text || '',
      };
    });

    return {
      session,
      latestHtml,
      codeUrl,
      history,
    };
  }

  public async createSession(userId: string, title?: string, initialPrompt?: string): Promise<Session> {
    const id = randomUUID();
    const now = new Date().toISOString();

    let sessionTitle = title?.trim();
    if (!sessionTitle && initialPrompt) {
      const words = initialPrompt.trim().split(/\s+/);
      sessionTitle = words.slice(0, 6).join(' ');
      if (words.length > 6) sessionTitle += '...';
    }
    if (!sessionTitle) {
      sessionTitle = `New Project (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;
    }

    const newSession: Session = {
      id,
      userId,
      title: sessionTitle,
      latestHtml: '',
      versionCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    return sessionRepository.createSession(newSession);
  }

  public async renameSession(userId: string, sessionId: string, newTitle: string): Promise<Session | null> {
    return sessionRepository.updateSession(sessionId, userId, { title: newTitle.trim() });
  }

  public async deleteSession(userId: string, sessionId: string): Promise<boolean> {
    const existingSession = await sessionRepository.findSessionById(sessionId, userId);
    const deleted = await sessionRepository.deleteSession(sessionId, userId);
    if (deleted) {
      // Dọn dẹp S3/MinIO chạy nền để không làm chậm thao tác xóa trên Dashboard
      setImmediate(() => {
        const sessionPrefix = `users/${userId}/sessions/${sessionId}/`;
        s3Service.deleteObjectsByPrefix(sessionPrefix).catch((s3Err) => {
          console.warn('[SessionService] Delete S3 session prefix error:', s3Err);
        });

        if (existingSession?.logoS3Key && existingSession.logoS3Key.trim()) {
          s3Service.deleteObjectsByPrefix(existingSession.logoS3Key.trim()).catch((logoErr) => {
            console.warn('[SessionService] Delete S3 logo key error:', logoErr);
          });
        }

        if (Array.isArray(existingSession?.menuS3Keys) && existingSession.menuS3Keys.length > 0) {
          for (const menuKey of existingSession.menuS3Keys) {
            if (menuKey && menuKey.trim()) {
              s3Service.deleteObjectsByPrefix(menuKey.trim()).catch((menuErr) => {
                console.warn('[SessionService] Delete S3 menu key error:', menuErr);
              });
            }
          }
        }

        if (existingSession?.publishedSlug && existingSession.publishedSlug.trim()) {
          bunnyService.deleteSite(existingSession.publishedSlug.trim()).catch((bunnyErr) => {
            console.warn('[SessionService] Delete Bunny site error:', bunnyErr);
          });
        }

        if (existingSession?.freeSiteSlug && existingSession.freeSiteSlug.trim()) {
          publishedSiteRepository.deleteBySlug(existingSession.freeSiteSlug.trim()).catch((freeErr) => {
            console.warn('[SessionService] Delete Free public site error:', freeErr);
          });
        }
      });
    }
    return deleted;
  }

  public async saveChatTurn(
    userId: string,
    sessionId: string,
    prompt: string,
    fullAiResponse: string,
    extractedHtml?: string,
    logoS3Key?: string,
    menuS3Key?: string,
    turnAttachments?: SessionMessageAttachments
  ): Promise<{ session: Session; userMsg: SessionMessage; aiMsg: SessionMessage }> {
    let session: Session | null = null;
    if (sessionId && typeof sessionId === 'string' && sessionId.trim()) {
      session = await sessionRepository.findSessionById(sessionId.trim(), userId);
    }

    if (!session) {
      session = await this.createSession(userId, undefined, prompt);
    }

    const now = new Date().toISOString();
    // hasNewHtml CHỈ true khi thực sự có mã HTML mới khác biệt với bản hiện tại
    let currentHtml = session.latestHtml || '';
    if (!currentHtml && session.s3Key) {
      try {
        currentHtml = await s3Service.getHtmlContent(session.s3Key, session.s3VersionId);
      } catch (err) {
        console.warn('[SessionService] Could not fetch currentHtml from S3:', err);
      }
    }

    const isDifferentHtml = Boolean(
      extractedHtml &&
      extractedHtml.trim() &&
      extractedHtml.trim() !== currentHtml.trim()
    );
    const hasNewHtml = isDifferentHtml;
    const nextVersionCount = hasNewHtml ? session.versionCount + 1 : session.versionCount;
    const versionStr = `v1.${nextVersionCount > 0 ? nextVersionCount : 1}`;

    // Upload mã nguồn HTML lên MinIO/S3 trên 1 file duy nhất index.html và tạo Presigned URL xem Live
    let s3Key: string | undefined;
    let s3VersionId: string | undefined;
    let presignedUrl: string | undefined;
    let presignedExpiresAt: number | undefined;

    if (hasNewHtml && extractedHtml) {
      s3Key = s3Service.buildHtmlVersionKey(userId, session.id, versionStr);
      const fileName = s3Key.split('/').pop() || 'index.html';
      try {
        const uploadResult = await s3Service.uploadHtml(s3Key, extractedHtml, {
          sessionId: session.id,
          sessionTitle: session.title,
          version: versionStr,
          userId,
          fileName,
        });
        s3VersionId = uploadResult.versionId;

        // BƯỚC 1: Kiểm tra trước xem đã có Presigned URL hợp lệ chưa
        const s3Info = await s3Service.getOrGeneratePresignedViewUrl(s3Key);
        presignedUrl = s3Info.presignedUrl;
        presignedExpiresAt = s3Info.presignedExpiresAt;

        // BƯỚC 2: Nếu chưa có link hoặc link rỗng, tự động retry tối đa 2 lần
        let retryCount = 0;
        const maxRetries = 2;
        while ((!presignedUrl || !presignedUrl.trim()) && retryCount < maxRetries) {
          retryCount++;
          console.warn(`[SessionService] Presigned URL bị thiếu, đang thử lại lần ${retryCount}/${maxRetries}...`);
          await new Promise((resolve) => setTimeout(resolve, 500 * retryCount));
          try {
            const retryInfo = await s3Service.getOrGeneratePresignedViewUrl(s3Key);
            presignedUrl = retryInfo.presignedUrl;
            presignedExpiresAt = retryInfo.presignedExpiresAt;
          } catch (retryErr) {
            console.warn(`[SessionService] Lần retry ${retryCount} thất bại:`, retryErr);
          }
        }
      } catch (s3Err) {
        console.warn('[SessionService] S3 Upload / Presigned URL error:', s3Err);
      }

      // BƯỚC 3: Nếu sau các lần thử mà VẪN KHÔNG CÓ link presignedUrl hợp lệ
      // ném lỗi S3_DELIVERY_FAILED để kích hoạt hoàn tiền 100% trong Chat Pipeline
      if (!presignedUrl || !presignedUrl.trim()) {
        throw new Error('S3_DELIVERY_FAILED: Storage delivery failed to produce valid Presigned URL');
      }
    }

    const hasTurnAttachments = Boolean(turnAttachments?.logoUrl || turnAttachments?.menuUrl);
    const userMsg: SessionMessage = {
      id: randomUUID(),
      sessionId: session.id,
      userId,
      sender: 'user',
      text: prompt,
      ...(hasTurnAttachments ? { attachments: turnAttachments } : {}),
      createdAt: now,
    };

    const aiMsg: SessionMessage = {
      id: randomUUID(),
      sessionId: session.id,
      userId,
      sender: 'ai',
      text: fullAiResponse,
      extractedHtml: s3Key ? '' : (extractedHtml || ''),
      version: versionStr,
      s3Key,
      s3VersionId,
      createdAt: now,
    };

    await sessionRepository.createMessage(userMsg);
    await sessionRepository.createMessage(aiMsg);

    const sessionUpdates: Partial<Session> = {
      updatedAt: now,
    };

    if (hasNewHtml) {
      sessionUpdates.versionCount = nextVersionCount;
    }

    if (s3Key) {
      sessionUpdates.s3Key = s3Key;
      sessionUpdates.s3VersionId = s3VersionId;
      sessionUpdates.latestHtml = '';
    } else if (extractedHtml) {
      sessionUpdates.latestHtml = extractedHtml;
    }

    if (presignedUrl) {
      sessionUpdates.presignedUrl = presignedUrl;
    }
    if (presignedExpiresAt) {
      sessionUpdates.presignedExpiresAt = presignedExpiresAt;
    }
    if (logoS3Key && logoS3Key.trim()) {
      sessionUpdates.logoS3Key = logoS3Key.trim();
    }
    if (menuS3Key && menuS3Key.trim()) {
      const existingMenuKeys = Array.isArray(session.menuS3Keys) ? session.menuS3Keys : [];
      sessionUpdates.menuS3Keys = Array.from(new Set([...existingMenuKeys, menuS3Key.trim()]));
    }

    const updatedSession = await sessionRepository.updateSession(session.id, userId, sessionUpdates);

    return {
      session: updatedSession || session,
      userMsg,
      aiMsg,
    };
  }

  /**
   * Giai đoạn 5: Ghi đè HTML chỉnh sửa tay lên MinIO S3.
   * Tự động quét và bóc tách các ảnh người dùng tải từ máy tính (Base64 Data URI),
   * upload lên thư mục MinIO "users/{userId}/sessions/{sessionId}/images/{fileName}",
   * thay thế src ảnh trong HTML bằng Presigned URL mới và ghi đè HTML lên MinIO S3.
   */
  public async overwriteCanvas(
    userId: string,
    sessionId: string,
    cleanHtml: string
  ): Promise<{
    success: boolean;
    sessionId: string;
    presignedUrl: string;
    cleanHtml: string;
    updatedAt: string;
    milestoneMessage?: SessionMessage;
  }> {
    const session = await sessionRepository.findSessionById(sessionId, userId);
    if (!session) {
      throw new Error('Project session not found');
    }

    // Mỗi lần lưu sửa tay sẽ là 1 version mới độc lập (ví dụ: v1.1 -> v1.2), không kèm hậu tố '(Sửa tay)'
    const nextVersionCount = (session.versionCount || 1) + 1;
    const versionStr = `v1.${nextVersionCount}`;
    const s3Key = s3Service.buildHtmlVersionKey(userId, session.id, versionStr);
    const targetFileName = s3Key.split('/').pop() || 'index.html';

    // 1. Quét tìm và bóc tách các ảnh Base64 Data URI được upload từ máy tính
    let processedHtml = cleanHtml;
    const base64Regex = /data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)/g;
    const matches = Array.from(cleanHtml.matchAll(base64Regex));

    if (matches.length > 0) {
      for (let i = 0; i < matches.length; i++) {
        const match = matches[i];
        const fullDataUri = match[0];
        const rawMime = match[1].toLowerCase();
        let ext = 'png';
        if (rawMime.includes('svg')) ext = 'svg';
        else if (rawMime.includes('jpeg') || rawMime.includes('jpg')) ext = 'jpg';
        else if (rawMime.includes('webp')) ext = 'webp';
        else if (rawMime.includes('gif')) ext = 'gif';

        const base64Content = match[2];
        const imageBuffer = Buffer.from(base64Content, 'base64');
        const imageFileName = `img_${Date.now()}_${i + 1}.${ext}`;
        const imageS3Key = `users/${userId}/sessions/${session.id}/images/${imageFileName}`;

        try {
          // Upload ảnh lên thư mục images/ trên MinIO và nhận Static URL vĩnh viễn
          const s3ImageInfo = await s3Service.uploadImageBuffer(
            imageS3Key,
            imageBuffer,
            `image/${ext === 'svg' ? 'svg+xml' : ext}`
          );

          // Thay thế toàn bộ Data URI bằng Public Static URL của ảnh trên MinIO (không có chữ ký tạm thời)
          if (s3ImageInfo.staticUrl) {
            processedHtml = processedHtml.split(fullDataUri).join(s3ImageInfo.staticUrl);
          }
        } catch (imgErr) {
          console.error(`[SessionService] Lỗi khi upload ảnh ${imageFileName} lên MinIO:`, imgErr);
        }
      }
    }

    // 2. Phương án 1: Lọc bỏ thẻ <style> khổng lồ do Tailwind CDN runtime sinh ra nếu có (chống tràn 60K ký tự)
    processedHtml = processedHtml
      .replace(/<style\b[^>]*>[\s\S]*?(?:tailwindcss|--tw-border-spacing-x|--tw-pan-x)[\s\S]*?<\/style>/gi, '')
      .replace(/\s*data-skipli-mode="[^"]*"/gi, '')
      .replace(/\s*skipli-visual-edit-active/gi, '')
      .replace(/\s*skipli-preview-active/gi, '');

    // Ghi đè file HTML hoàn chỉnh lên MinIO S3 với cơ chế tự động thử lại 3 lần (Auto-Retry)
    let uploadRes = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        uploadRes = await s3Service.uploadHtml(s3Key, processedHtml, {
          sessionId: session.id,
          sessionTitle: session.title,
          version: versionStr,
          userId,
          fileName: targetFileName,
        });
        break;
      } catch (err) {
        console.warn(`[SessionService] S3 upload attempt ${attempt}/3 failed for session ${session.id}:`, err);
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 500));
        }
      }
    }

    if (!uploadRes) {
      const storageError = new Error(
        'Dịch vụ lưu trữ (S3) đang gián đoạn kết nối. Dữ liệu chỉnh sửa vẫn được giữ nguyên trên Canvas, vui lòng bấm Lưu lại sau ít giây.'
      );
      (storageError as any).status = 503;
      throw storageError;
    }

    const s3VersionId = uploadRes.versionId;

    // 3. Tái ký Presigned URL mới cho file HTML
    const s3Info = await s3Service.getOrGeneratePresignedViewUrl(s3Key);
    const now = new Date().toISOString();

    // 4. Tạo Tin nhắn mốc hệ thống vào Firestore
    const milestoneMessage: SessionMessage = {
      id: randomUUID(),
      sessionId: session.id,
      userId,
      sender: 'system',
      eventType: 'manual_edit',
      text: 'You saved manual edits on the canvas',
      version: versionStr,
      s3Key,
      s3VersionId,
      createdAt: now,
    };
    await sessionRepository.createMessage(milestoneMessage);

    // 5. Cập nhật Firestore Session (Cập nhật versionCount mới)
    await sessionRepository.updateSession(session.id, userId, {
      s3Key,
      s3VersionId,
      latestHtml: '',
      presignedUrl: s3Info.presignedUrl,
      presignedExpiresAt: s3Info.presignedExpiresAt,
      versionCount: nextVersionCount,
      updatedAt: now,
    });

    // 6. Tự động dọn dẹp các ảnh cũ đã bị thay thế hoặc xóa bỏ khỏi HTML trên MinIO
    try {
      await s3Service.cleanupUnreferencedSessionImages(userId, session.id, processedHtml);
    } catch (cleanupErr) {
      console.warn('[SessionService] Cleanup unreferenced images error:', cleanupErr);
    }

    return {
      success: true,
      sessionId: session.id,
      presignedUrl: s3Info.presignedUrl,
      cleanHtml: processedHtml,
      updatedAt: now,
      milestoneMessage,
    };
  }

  /**
   * Quản lý phiên bản: Khôi phục về trước một lượt chat của User (Rollback / Rewind).
   * - Xác định phiên bản đích là lượt AI liền kề trước đó (hoặc trạng thái rỗng nếu ở turn 1).
   * - Dọn dẹp sạch sẽ các tệp HTML (v1.X.html) của các version bị hủy trên MinIO S3.
   * - Xóa các lượt chat sau bước này trong Firestore.
   * - Cập nhật Session và trả về presignedUrl mới cùng promptText cũ để Frontend prefill vào ô input.
   */
  public async rollbackToUserTurn(
    userId: string,
    sessionId: string,
    userMessageId: string,
    promptTextFallback?: string
  ): Promise<{
    success: boolean;
    sessionId: string;
    restoredVersion: string;
    presignedUrl: string;
    restoredPresignedUrl: string;
    restoredHtml: string;
    promptText: string;
    deletedMessagesCount: number;
    deletedFilesCount: number;
  }> {
    const session = await sessionRepository.findSessionById(sessionId, userId);
    if (!session) {
      throw new Error('Project session not found');
    }

    const messages = await sessionRepository.findMessagesBySessionId(sessionId, userId);
    let targetIndex = messages.findIndex((m) => m.id === userMessageId);

    // Fallback 1: Nếu không tìm thấy theo ID, tìm theo promptTextFallback
    if (targetIndex === -1 && promptTextFallback && promptTextFallback.trim()) {
      const cleanPrompt = promptTextFallback.trim();
      targetIndex = messages.findIndex(
        (m) => m.sender === 'user' && m.text && m.text.trim() === cleanPrompt
      );
    }

    if (targetIndex === -1) {
      throw new Error('Target message for rollback not found');
    }

    const targetUserMessage = messages[targetIndex];
    if (targetUserMessage.sender !== 'user') {
      throw new Error('Rollback is only supported from user messages');
    }

    const promptText = targetUserMessage.text || '';
    const keepMessages = messages.slice(0, targetIndex);
    const deleteMessages = messages.slice(targetIndex);

    // 1. Xác định Target Version cần khôi phục (Tìm ngược trong keepMessages xem có message nào có s3Key hoặc s3VersionId)
    const lastCodeMsg = [...keepMessages].reverse().find((m) => Boolean(m.s3Key || m.s3VersionId));
    let restoredVersion = 'v1.0';
    let restoredVersionNumber = 0;
    let restoredVersionId: string | undefined = undefined;
    const defaultS3Key = session.s3Key || `users/${userId}/sessions/${session.id}/index.html`;
    let restoredS3Key = '';
    let restoredPresignedUrl = '';
    let restoredPresignedExpiresAt: number | undefined = undefined;
    let restoredHtml = '';

    if (lastCodeMsg && (lastCodeMsg.s3Key || lastCodeMsg.s3VersionId)) {
      restoredVersion = lastCodeMsg.version || 'v1.1';
      restoredVersionId = lastCodeMsg.s3VersionId;
      restoredS3Key = lastCodeMsg.s3Key || defaultS3Key;
      const parsedNum = parseInt(restoredVersion.replace(/^v1\./, '').replace(/[^0-9]/g, ''), 10);
      restoredVersionNumber = isNaN(parsedNum) ? 1 : parsedNum;

      try {
        const s3Info = await s3Service.getOrGeneratePresignedViewUrl(restoredS3Key, undefined, undefined, restoredVersionId);
        restoredPresignedUrl = s3Info.presignedUrl;
        restoredPresignedExpiresAt = s3Info.presignedExpiresAt;
        restoredHtml = await s3Service.getHtmlContent(restoredS3Key, restoredVersionId);
      } catch (s3Err) {
        console.warn('[SessionService] Lỗi khi nạp lại phiên bản đích từ S3:', s3Err);
      }
    }

    // 2. Dọn dẹp các phiên bản của các lượt bị hủy trên S3/DO Spaces (Garbage Collection)
    let deletedFilesCount = 0;
    for (const msg of deleteMessages) {
      if (msg.s3Key && msg.s3Key !== restoredS3Key) {
        try {
          await s3Service.deleteObject(msg.s3Key);
          deletedFilesCount++;
        } catch (delErr) {
          console.warn(`[SessionService] Lỗi khi xóa file ${msg.s3Key}:`, delErr);
        }
      } else if (msg.s3VersionId && msg.s3VersionId !== restoredVersionId) {
        try {
          await s3Service.deleteObjectVersion(defaultS3Key, msg.s3VersionId);
          deletedFilesCount++;
        } catch (delErr) {
          console.warn(`[SessionService] Lỗi khi xóa version ${msg.s3VersionId} trên MinIO:`, delErr);
        }
      }
    }

    // 3. Xóa các message phía sau trong Firestore / Memory
    const messageIdsToDelete = deleteMessages.map((m) => m.id);
    await sessionRepository.deleteMessagesByIds(session.id, userId, messageIdsToDelete);

    // 4. Cập nhật Session
    const now = new Date().toISOString();
    await sessionRepository.updateSession(session.id, userId, {
      s3Key: restoredS3Key,
      s3VersionId: restoredVersionId || '',
      latestHtml: '',
      presignedUrl: restoredPresignedUrl,
      presignedExpiresAt: restoredPresignedExpiresAt,
      versionCount: restoredVersionNumber,
      updatedAt: now,
    });

    // Tự động dọn dẹp các ảnh mồ côi thuộc các version bị rollback trên MinIO
    try {
      await s3Service.cleanupUnreferencedSessionImages(userId, session.id, restoredHtml);
    } catch (cleanupErr) {
      console.warn('[SessionService] Cleanup unreferenced images on user turn rollback error:', cleanupErr);
    }

    return {
      success: true,
      sessionId: session.id,
      restoredVersion,
      presignedUrl: restoredPresignedUrl,
      restoredPresignedUrl,
      restoredHtml,
      promptText,
      deletedMessagesCount: deleteMessages.length,
      deletedFilesCount,
    };
  }

  /**
   * Quản lý phiên bản: Khôi phục về mốc Chỉnh sửa thủ công (Cách B).
   * - Giữ lại thẻ mốc sửa tay này trong Firestore.
   * - Xóa toàn bộ các lượt chat AI/User phát sinh sau mốc này.
   * - Xóa các S3 VersionIds phát sinh sau mốc này.
   * - Khôi phục Canvas về đúng s3VersionId của mốc sửa tay này.
   */
  public async rollbackToMilestone(
    userId: string,
    sessionId: string,
    milestoneMessageId: string
  ): Promise<{
    success: boolean;
    sessionId: string;
    restoredVersion: string;
    presignedUrl: string;
    restoredPresignedUrl: string;
    restoredHtml: string;
    deletedMessagesCount: number;
    deletedFilesCount: number;
  }> {
    const session = await sessionRepository.findSessionById(sessionId, userId);
    if (!session) {
      throw new Error('Project session not found');
    }

    const messages = await sessionRepository.findMessagesBySessionId(sessionId, userId);
    const targetIndex = messages.findIndex((m) => m.id === milestoneMessageId);

    if (targetIndex === -1) {
      throw new Error('Manual edit milestone not found');
    }

    const targetMilestone = messages[targetIndex];
    if (targetMilestone.sender !== 'system' || targetMilestone.eventType !== 'manual_edit') {
      throw new Error('Rollback is only supported for manual edit milestones');
    }

    if (!targetMilestone.s3Key && !targetMilestone.s3VersionId) {
      throw new Error('Milestone does not contain a valid version snapshot');
    }

    // 1. Phân chia message: GIỮ LẠI cả mốc sửa tay này (từ đầu đến targetIndex)
    const deleteMessages = messages.slice(targetIndex + 1);

    // 2. Dọn dẹp các version phát sinh sau mốc này
    let deletedFilesCount = 0;
    const defaultS3Key = session.s3Key || `users/${userId}/sessions/${session.id}/index.html`;
    const restoredS3Key = targetMilestone.s3Key || defaultS3Key;
    const restoredVersionId = targetMilestone.s3VersionId;

    for (const msg of deleteMessages) {
      if (msg.s3Key && msg.s3Key !== restoredS3Key) {
        try {
          await s3Service.deleteObject(msg.s3Key);
          deletedFilesCount++;
        } catch (delErr) {
          console.warn(`[SessionService] Lỗi khi xóa file ${msg.s3Key} sau mốc sửa tay:`, delErr);
        }
      } else if (msg.s3VersionId && msg.s3VersionId !== restoredVersionId) {
        try {
          await s3Service.deleteObjectVersion(defaultS3Key, msg.s3VersionId);
          deletedFilesCount++;
        } catch (delErr) {
          console.warn(`[SessionService] Lỗi khi xóa version ${msg.s3VersionId} sau mốc sửa tay:`, delErr);
        }
      }
    }

    // 3. Khôi phục Canvas về đúng s3Key / s3VersionId của mốc sửa tay này
    const restoredVersion = targetMilestone.version || 'v1.X (Manual Edit)';
    let restoredPresignedUrl = '';
    let restoredPresignedExpiresAt: number | undefined = undefined;
    let restoredHtml = '';

    try {
      const s3Info = await s3Service.getOrGeneratePresignedViewUrl(restoredS3Key, undefined, undefined, restoredVersionId);
      restoredPresignedUrl = s3Info.presignedUrl;
      restoredPresignedExpiresAt = s3Info.presignedExpiresAt;
      restoredHtml = await s3Service.getHtmlContent(restoredS3Key, restoredVersionId);
    } catch (s3Err) {
      console.warn('[SessionService] Lỗi khi nạp lại mã HTML của mốc sửa tay:', s3Err);
    }

    // 4. Xóa các message phía sau trong Firestore
    if (deleteMessages.length > 0) {
      const messageIdsToDelete = deleteMessages.map((m) => m.id);
      await sessionRepository.deleteMessagesByIds(session.id, userId, messageIdsToDelete);
    }

    // 5. Cập nhật Session
    const parsedNum = parseInt(restoredVersion.replace(/^v1\./, '').replace(/[^0-9]/g, ''), 10);
    const restoredVersionNumber = isNaN(parsedNum) ? (session.versionCount || 1) : parsedNum;

    const now = new Date().toISOString();
    await sessionRepository.updateSession(session.id, userId, {
      s3Key: restoredS3Key,
      s3VersionId: restoredVersionId || '',
      latestHtml: '',
      presignedUrl: restoredPresignedUrl,
      presignedExpiresAt: restoredPresignedExpiresAt,
      versionCount: restoredVersionNumber,
      updatedAt: now,
    });

    // Tự động dọn dẹp các ảnh mồ côi thuộc các mốc bị rollback trên MinIO
    try {
      await s3Service.cleanupUnreferencedSessionImages(userId, session.id, restoredHtml);
    } catch (cleanupErr) {
      console.warn('[SessionService] Cleanup unreferenced images on milestone rollback error:', cleanupErr);
    }

    return {
      success: true,
      sessionId: session.id,
      restoredVersion,
      presignedUrl: restoredPresignedUrl,
      restoredPresignedUrl,
      restoredHtml,
      deletedMessagesCount: deleteMessages.length,
      deletedFilesCount,
    };
  }

  /**
   * One-Click Deploy website của session lên Bunny Storage + xóa CDN Cache nếu Re-deploy.
   */
  public async deploySessionToBunny(
    userId: string,
    sessionId: string
  ): Promise<{
    publishedUrl: string;
    publishedSlug: string;
    publishedVersion: string;
    lastPublishedAt: string;
    isUpdate: boolean;
    purgeSucceeded: boolean;
  }> {
    // 1. Bảo mật lớp Backend: Bắt buộc User đã nộp Lead mới được Publish công khai
    const user = await userRepository.findById(userId);
    if (!user || user.hasSubmittedLead !== true) {
      throw this.createHttpError(
        'LEAD_REQUIRED: Please complete verification before publishing your website.',
        403
      );
    }

    // 2. Lấy session và kiểm tra quyền sở hữu
    const session = await sessionRepository.findSessionById(sessionId, userId);
    if (!session) {
      throw this.createHttpError('Project session not found', 404);
    }

    // 3. Kéo HTML mới nhất vào RAM từ DO Spaces / S3 (hoặc fallback latestHtml nếu S3 lỗi/chưa có key)
    let htmlContent = '';
    if (session.s3Key) {
      try {
        htmlContent = await s3Service.getHtmlContent(session.s3Key, session.s3VersionId);
      } catch (s3Err) {
        console.warn('[SessionService] Failed to read HTML from S3, falling back to latestHtml:', s3Err);
      }
    }
    if (!htmlContent && session.latestHtml) {
      htmlContent = session.latestHtml;
    }

    // 4. Kiểm định HTML hợp lệ, dưới ngưỡng byte cấu hình và không dính URL localhost
    const check = bunnyService.validateDeployableHtml(htmlContent);
    if (!check.valid) {
      throw this.createHttpError(check.reason || 'INVALID_DEPLOY_HTML', 400);
    }

    // 5. Giữ nguyên slug cũ nếu là Re-deploy; sinh mới nếu là lần đầu
    const isUpdate = Boolean(session.publishedSlug);
    const slug = session.publishedSlug || bunnyService.buildPublishedSlug(session.title, session.id);
    const currentVersion = `v1.${session.versionCount > 0 ? session.versionCount : 1}`;

    // 6. Upload lên Bunny Storage
    const publishedUrl = await bunnyService.deployHtml(slug, htmlContent);

    // 7. Nếu là Re-deploy, xóa cache CDN toàn cầu để bản mới có hiệu lực ngay lập tức
    let purgeSucceeded = true;
    if (isUpdate) {
      purgeSucceeded = await bunnyService.purgeSiteCache(slug);
    }

    // 8. Lưu metadata deploy vào Firestore
    const lastPublishedAt = new Date().toISOString();
    await sessionRepository.updateSession(session.id, userId, {
      publishedUrl,
      publishedSlug: slug,
      publishedVersion: currentVersion,
      lastPublishedAt,
    });

    return {
      publishedUrl,
      publishedSlug: slug,
      publishedVersion: currentVersion,
      lastPublishedAt,
      isUpdate,
      purgeSucceeded,
    };
  }
}

export const sessionService = new SessionService();


