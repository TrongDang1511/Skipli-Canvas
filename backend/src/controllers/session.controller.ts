import { Request, Response, NextFunction } from 'express';
import { sessionService } from '../services/session.service';
import { freeSiteService } from '../services/free-site.service';
import { SlugConflictError } from '../repositories/published-site.repository';
import { CreateSessionDto, UpdateSessionDto, OverwriteCanvasDto, RollbackUserTurnDto, RollbackMilestoneDto, PublishFreeSiteDto } from '../dtos/session.dto';

export class SessionController {
  public getSessions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const sessions = await sessionService.getUserSessions(userId);
      res.status(200).json({
        success: true,
        data: sessions,
      });
    } catch (error) {
      next(error);
    }
  };

  public createSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const { title, initialPrompt } = req.body as CreateSessionDto;
      const session = await sessionService.createSession(userId, title, initialPrompt);

      res.status(201).json({
        success: true,
        data: session,
      });
    } catch (error) {
      next(error);
    }
  };

  public getSessionDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const detail = await sessionService.getSessionDetail(userId, id);
      if (!detail) {
        res.status(404).json({ success: false, message: 'Project session not found' });
        return;
      }

      res.status(200).json({
        success: true,
        data: detail,
      });
    } catch (error) {
      next(error);
    }
  };

  public renameSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { title } = req.body as UpdateSessionDto;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const updated = await sessionService.renameSession(userId, id, title);
      if (!updated) {
        res.status(404).json({ success: false, message: 'Project session not found' });
        return;
      }

      res.status(200).json({
        success: true,
        data: updated,
      });
    } catch (error) {
      next(error);
    }
  };

  public deleteSession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const deleted = await sessionService.deleteSession(userId, id);
      if (!deleted) {
        res.status(404).json({ success: false, message: 'Project session not found' });
        return;
      }

      res.status(200).json({
        success: true,
        message: 'Session deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  };

  public overwriteCanvas = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { cleanHtml } = req.body as OverwriteCanvasDto;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const result = await sessionService.overwriteCanvas(userId, id, cleanHtml);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  public rollbackUserTurn = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { userMessageId, promptText } = req.body as RollbackUserTurnDto;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const result = await sessionService.rollbackToUserTurn(userId, id, userMessageId, promptText);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  public rollbackMilestone = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { milestoneMessageId } = req.body as RollbackMilestoneDto;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const result = await sessionService.rollbackToMilestone(userId, id, milestoneMessageId);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  public deploySession = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const result = await sessionService.deploySessionToBunny(userId, id);
      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  public publishFreeSite = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { slug } = req.body as PublishFreeSiteDto;

      if (!userId) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }

      const requestOrigin = `${req.protocol}://${req.get('host')}`;
      const result = await freeSiteService.publishFreeSite({
        userId,
        sessionId: id,
        requestedSlug: slug,
        requestOrigin,
      });

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      // Trả về HTTP 409 kèm mảng suggestions để Frontend hiện nút bấm gợi ý 1 chạm
      if (error instanceof SlugConflictError) {
        res.status(409).json({
          success: false,
          code: error.code,
          error: error.message,
          suggestions: error.suggestions,
        });
        return;
      }
      next(error);
    }
  };
}

export const sessionController = new SessionController();
