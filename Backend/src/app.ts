import cors from 'cors';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';

import { config } from './config.js';
import { logger } from './logger.js';
import { errorHandler, notFound, OriginNotAllowedError } from './middleware/errors.js';
import { adminAccountsRouter } from './routes/admin-accounts.js';
import { adminKnowledgeRouter } from './routes/admin-knowledge.js';
import { adminRegistryRouter } from './routes/admin-registry.js';
import { aiRouter } from './routes/ai.js';
import { healthRouter } from './routes/health.js';
import { invitationsRouter, invitationWorkerRouter } from './routes/invitations.js';
import { notificationsRouter } from './routes/notifications.js';
import { queueRouter } from './routes/queue.js';

export const app = express();

// Vercel overwrites X-Forwarded-For at its ingress. Local servers trust only the socket.
if (process.env.VERCEL === '1') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || config.allowedOrigins.includes(origin)) callback(null, true);
    else callback(new OriginNotAllowedError());
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['authorization', 'content-type'],
}));
app.use(express.json({ limit: '1mb' }));
app.use((_req, res, next) => {
  res.setTimeout(config.REQUEST_TIMEOUT_MS, () => {
    if (!res.headersSent) {
      res.status(504).json({ error: 'The request timed out.' });
    }
  });
  next();
});
app.use(pinoHttp({
  logger,
  // Route and status only: no query strings, bodies, cookies or credentials.
  serializers: {
    req: req => ({ id: req.id, method: req.method, path: String(req.url ?? '').split('?')[0] }),
    res: res => ({ statusCode: res.statusCode }),
  },
  customProps: req => ({ requestId: req.id }),
}));
// Coarse flood guard per network address. Students on campus Wi-Fi share an
// address, so cost-bearing routes add per-person limits shared across instances.
app.use(rateLimit({
  windowMs: 60_000,
  limit: 600,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}));

app.use('/api/health', healthRouter);
app.use('/api/ai', aiRouter);
app.use('/api/queue', queueRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/admin/accounts', adminAccountsRouter);
app.use('/api/admin/knowledge', adminKnowledgeRouter);
app.use('/api/admin/registry', adminRegistryRouter);
app.use('/api/invitations', invitationsRouter);
app.use('/api/internal/deliveries', invitationWorkerRouter);
app.use(notFound);
app.use(errorHandler);

export default app;
