import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  port: parseInt(process.env.PORT || '5000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  goclawUrl: process.env.GOCLAW_URL || '',
  goclawGatewayToken: process.env.GOCLAW_GATEWAY_TOKEN || '',
  goclawAgentId: process.env.GOCLAW_AGENT_ID || '',
  goclawWorkspaceDir: process.env.GOCLAW_WORKSPACE_DIR || '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '',
  firebaseServiceAccountPath: process.env.FIREBASE_SERVICE_ACCOUNT_PATH || '',

  // JWT Configuration
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  // S3 / Object Storage Configuration
  s3Endpoint: process.env.S3_ENDPOINT || '',
  s3Region: process.env.S3_REGION || 'us-east-1',
  s3BucketName: process.env.S3_BUCKET_NAME || 'skipli-canvas-storage',
  s3AccessKeyId: process.env.S3_ACCESS_KEY_ID || '',
  s3SecretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
  s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true' || process.env.S3_FORCE_PATH_STYLE === '1',
  s3ObjectVersioning:
    process.env.S3_OBJECT_VERSIONING !== undefined
      ? process.env.S3_OBJECT_VERSIONING === 'true' || process.env.S3_OBJECT_VERSIONING === '1'
      : process.env.S3_FORCE_PATH_STYLE === 'true' || process.env.S3_FORCE_PATH_STYLE === '1',
  s3PublicAcl:
    process.env.S3_PUBLIC_ACL !== undefined
      ? process.env.S3_PUBLIC_ACL === 'true' || process.env.S3_PUBLIC_ACL === '1'
      : !(process.env.S3_FORCE_PATH_STYLE === 'true' || process.env.S3_FORCE_PATH_STYLE === '1'),

  // Client & Cookie Configuration (Điều khiển 100% qua .env / Heroku Config Vars)
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').trim().replace(/\/+$/, ''),
  cookieName: (process.env.COOKIE_NAME || 'refreshToken').trim(),
  cookieSecure: (() => {
    const sameSite = (process.env.COOKIE_SAME_SITE || 'lax').trim().toLowerCase();
    if (sameSite === 'none') return true;
    return (
      process.env.COOKIE_SECURE === 'true' ||
      process.env.COOKIE_SECURE === '1' ||
      (process.env.NODE_ENV === 'production' &&
        process.env.COOKIE_SECURE !== 'false' &&
        process.env.COOKIE_SECURE !== '0')
    );
  })(),
  cookieSameSite: (() => {
    const raw = (process.env.COOKIE_SAME_SITE || 'lax').trim().toLowerCase();
    return raw === 'none' || raw === 'strict' ? raw : 'lax';
  })() as 'lax' | 'strict' | 'none',
  cookiePath: (process.env.COOKIE_PATH || '/api/auth').trim(),
  cookieMaxAgeMs: parseInt(process.env.COOKIE_MAX_AGE_DAYS || '7', 10) * 24 * 60 * 60 * 1000,

  // Rate Limiter Configuration (Tự bật trustProxy ở Production để đọc đúng IP qua Heroku Router)
  trustProxy:
    process.env.TRUST_PROXY === 'true' ||
    process.env.TRUST_PROXY === '1' ||
    (process.env.NODE_ENV === 'production' &&
      process.env.TRUST_PROXY !== 'false' &&
      process.env.TRUST_PROXY !== '0'),
  rateLimitGlobalWindowMs: parseInt(process.env.RATE_LIMIT_GLOBAL_WINDOW_MS || '900000', 10),
  rateLimitGlobalMax: parseInt(process.env.RATE_LIMIT_GLOBAL_MAX || '300', 10),
  rateLimitAuthWindowMs: parseInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS || '900000', 10),
  rateLimitAuthMax: parseInt(process.env.RATE_LIMIT_AUTH_MAX || '60', 10),
  rateLimitAiWindowMs: parseInt(process.env.RATE_LIMIT_AI_WINDOW_MS || '60000', 10),
  rateLimitAiMax: parseInt(process.env.RATE_LIMIT_AI_MAX || '15', 10),

  // CORS Configuration
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  corsMaxAge: parseInt(process.env.CORS_MAX_AGE || '86400', 10),

  // Email & Password Reset Configuration
  smtpHost: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
  smtpPort: parseInt(process.env.SMTP_PORT || '587', 10),
  smtpSecure: process.env.SMTP_SECURE === 'true' || process.env.SMTP_SECURE === '1',
  smtpUser: process.env.SMTP_USER || '',
  smtpPass: process.env.SMTP_PASS || '',
  emailFrom: process.env.EMAIL_FROM || 'Skipli Canvas <no-reply@skipli.com>',
  passwordResetTokenExpiresIn: process.env.PASSWORD_RESET_TOKEN_EXPIRES_IN || '15m',
  rateLimitForgotPasswordWindowMs: parseInt(process.env.RATE_LIMIT_FORGOT_PASSWORD_WINDOW_MS || '900000', 10),
  rateLimitForgotPasswordMax: parseInt(process.env.RATE_LIMIT_FORGOT_PASSWORD_MAX || '5', 10),

  // Stripe Payment Gateway Configuration
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',

  // SMS / Phone OTP Configuration
  smsProvider: (process.env.SMS_PROVIDER || 'mock') as 'mock' | 'twilio',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER || '',

  // Google Sheets Lead Sync Configuration
  googleServiceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || '',
  googlePrivateKey: (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  googleSheetId: process.env.GOOGLE_SHEET_ID || '',
  googleSheetName: process.env.GOOGLE_SHEET_NAME || 'Leads',

  // Bunny.net One-Click Deploy Configuration (100% qua .env - Zero Hardcoding)
  bunnyStorageZone: (process.env.BUNNY_STORAGE_ZONE || '').trim(),
  bunnyStorageEndpoint: (process.env.BUNNY_STORAGE_ENDPOINT || '').trim().replace(/\/+$/, ''),
  bunnyStoragePassword: (process.env.BUNNY_STORAGE_PASSWORD || '').trim(),
  bunnyCdnBaseUrl: (process.env.BUNNY_CDN_BASE_URL || '').trim().replace(/\/+$/, ''),
  bunnyPullZoneId: (process.env.BUNNY_PULL_ZONE_ID || '').trim(),
  bunnyApiKey: (process.env.BUNNY_API_KEY || '').trim(),
  bunnyApiBaseUrl: (process.env.BUNNY_API_BASE_URL || '').trim().replace(/\/+$/, ''),
  bunnySitesPrefix: (process.env.BUNNY_SITES_PREFIX || '').trim().replace(/^\/+|\/+$/g, ''),
  bunnyDeployMaxBytes: parseInt(process.env.BUNNY_DEPLOY_MAX_BYTES || String(5 * 1024 * 1024), 10) || 5 * 1024 * 1024,

  // Rate Limit riêng cho Deploy (mặc định 10 lần / 1 phút / user)
  rateLimitDeployWindowMs: parseInt(process.env.RATE_LIMIT_DEPLOY_WINDOW_MS || '60000', 10) || 60000,
  rateLimitDeployMax: parseInt(process.env.RATE_LIMIT_DEPLOY_MAX || '10', 10) || 10,

  // Public Free Website Configuration (/site/:slug trên Backend Origin)
  publicSiteBaseUrl: (process.env.PUBLIC_SITE_BASE_URL || '').trim().replace(/\/+$/, ''),
  // Giới hạn HTML lưu Firestore dưới ngưỡng 1 MiB (mặc định 900 KB)
  freeSiteMaxBytes: parseInt(process.env.FREE_SITE_MAX_BYTES || String(900 * 1024), 10) || 900 * 1024,
  // Rate Limit thoáng hơn cho khách vãng lai xem trang công khai /site/:slug (mặc định 300 req / phút / IP)
  rateLimitPublicSiteWindowMs: parseInt(process.env.RATE_LIMIT_PUBLIC_SITE_WINDOW_MS || '60000', 10) || 60000,
  rateLimitPublicSiteMax: parseInt(process.env.RATE_LIMIT_PUBLIC_SITE_MAX || '300', 10) || 300,
};

// Validate critical secrets during startup
function validateCriticalEnv(): void {
  const missingSecrets: string[] = [];
  if (!env.jwtAccessSecret) missingSecrets.push('JWT_ACCESS_SECRET');
  if (!env.jwtRefreshSecret) missingSecrets.push('JWT_REFRESH_SECRET');

  if (missingSecrets.length > 0) {
    console.error(`[Config Fatal] Missing critical environment variables: ${missingSecrets.join(', ')}`);
    if (env.nodeEnv === 'production') {
      console.error('[Config Fatal] Server startup aborted to prevent insecure authentication in production.');
      process.exit(1);
    } else {
      console.warn('[Config Warning] Missing JWT secrets in development. Auth tokens will fail until configured.');
    }
  }

  if (!env.stripeSecretKey && env.nodeEnv === 'production') {
    console.error('[Config Fatal] Missing STRIPE_SECRET_KEY in production.');
    process.exit(1);
  }
}

validateCriticalEnv();
