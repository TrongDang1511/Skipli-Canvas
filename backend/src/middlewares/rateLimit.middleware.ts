import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';
import { env } from '../config/env.config';

function createLimiter(
  windowMs: number,
  max: number,
  message: string,
  skipFn?: (req: Request) => boolean,
  keyGeneratorFn?: (req: Request) => string
) {
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: skipFn,
    ...(keyGeneratorFn
      ? {
          keyGenerator: keyGeneratorFn,
          validate: { keyGeneratorIpFallback: false },
        }
      : {}),
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        error: message,
      });
    },
  });
}

export const globalRateLimiter = createLimiter(
  env.rateLimitGlobalWindowMs,
  env.rateLimitGlobalMax,
  'Too many requests from this IP address. Please try again later.',
  (req: Request) => req.path === '/health' || process.env.NODE_ENV === 'test'
);

export const authRateLimiter = createLimiter(
  env.rateLimitAuthWindowMs,
  env.rateLimitAuthMax,
  'Too many authentication attempts. Please try again after 15 minutes.',
  () => process.env.NODE_ENV === 'test'
);

export const aiRateLimiter = createLimiter(
  env.rateLimitAiWindowMs,
  env.rateLimitAiMax,
  'AI generation rate limit exceeded. Please wait a moment before trying again.'
);

export const forgotPasswordRateLimiter = createLimiter(
  env.rateLimitForgotPasswordWindowMs,
  env.rateLimitForgotPasswordMax,
  'Too many password reset requests from this IP. Please try again after 15 minutes.'
);

export const deployRateLimiter = createLimiter(
  env.rateLimitDeployWindowMs,
  env.rateLimitDeployMax,
  'Too many deploy requests. Please wait a minute before publishing again.',
  () => process.env.NODE_ENV === 'test',
  (req: Request) => req.user?.id || req.ip || 'anonymous'
);

export const publicSiteRateLimiter = createLimiter(
  env.rateLimitPublicSiteWindowMs,
  env.rateLimitPublicSiteMax,
  'Too many requests to this public website. Please try again in a moment.',
  () => process.env.NODE_ENV === 'test'
);

