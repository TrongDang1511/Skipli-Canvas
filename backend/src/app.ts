import express from 'express';
import { corsMiddleware } from './middlewares/cors.middleware';
import cookieParser from 'cookie-parser';
import routes from './routes';
import { publicSiteController } from './controllers/public-site.controller';
import { errorHandler } from './middlewares/error.middleware';
import { isFirebaseInitialized } from './config/firebase.config';
import { env } from './config/env.config';
import { globalRateLimiter, publicSiteRateLimiter } from './middlewares/rateLimit.middleware';

const app = express();

if (env.trustProxy) {
  app.set('trust proxy', 1);
}

// Global Middlewares
app.use(corsMiddleware);
app.use(cookieParser());
app.use(
  express.json({
    limit: '50mb',
    verify: (req: any, _res, buf: Buffer) => {
      // Chỉ lưu rawBody Buffer cho các route webhook để verify chữ ký mật mã Stripe
      if (req.originalUrl?.startsWith('/api/webhooks')) {
        req.rawBody = buf;
      }
    }
  })
);
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health Check Endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Skipli Canvas Backend is running',
    timestamp: new Date().toISOString(),
    firebaseConnected: isFirebaseInitialized,
    clientIp: req.ip,
    trustProxy: !!env.trustProxy
  });
});

// Public Free Websites (Mở công khai trên Backend Origin, không qua /api auth)
app.get('/site/:slug', publicSiteRateLimiter, publicSiteController.serveFreeSite);

// API Routes
app.use('/api', globalRateLimiter);
app.use('/api', routes);

// 404 JSON Handler for unmatched routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global Error Handling Middleware
app.use(errorHandler);

export default app;
