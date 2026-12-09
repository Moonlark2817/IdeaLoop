import express from 'express';
import { resolve } from 'node:path';
import type { Kysely } from 'kysely';
import type { Database } from './db/types.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { createCommentRoutes } from './routes/commentRoutes.js';
import { createEngagementRoutes, createSavedProjectRoutes } from './routes/engagementRoutes.js';
import { createProjectRoutes } from './routes/projectRoutes.js';
import { createLearningRequestRoutes } from './routes/learningRequestRoutes.js';
import { createErrorHandler, notFound } from './middleware/errorHandler.js';
import { createSkillRoutes } from './routes/skillRoutes.js';
import { createEngagementRoutes, createSavedProjectRoutes } from './routes/engagementRoutes.js';

interface AppOptions {
  uploadRoot?: string;
  checkDatabase: () => Promise<void>;
  production?: boolean;
  users?: {
    db: Kysely<Database>;
    jwtSecret: string;
  };
}

export function createApp({
  checkDatabase,
  uploadRoot = resolve(process.cwd(), 'uploads'),
  production = false,
  users,
}: AppOptions) {
  const app = express();

  app.set('trust proxy', 1);

  app.disable('x-powered-by');

  app.use(express.json({ limit: '1mb' }));

  app.use(
    '/uploads',
    express.static(uploadRoot, {
      dotfiles: 'deny',
      index: false,
      fallthrough: true,
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/health/ready', async (_req, res) => {
    try {
      await checkDatabase();

      res.json({
        status: 'ok',
        database: 'connected',
      });
    } catch {
      res.status(503).json({
        status: 'unavailable',
        database: 'disconnected',
      });
    }
  });

  if (users) {
    const routes = createUserRoutes(users.db, users.jwtSecret);

    app.use('/api/users', routes.users);
    app.use('/api/auth', routes.auth);
    app.use('/api/skills', createSkillRoutes(users.db));

    app.use(
      '/api/projects/:projectId/comments',
      createCommentRoutes(users.db, users.jwtSecret)
    );

    app.use(
      '/api/projects/:projectId/engagement',
      createEngagementRoutes(users.db, users.jwtSecret)
    );
    app.use('/api/saved-projects', createSavedProjectRoutes(users.db, users.jwtSecret));

    app.use(
      '/api/projects',
      createProjectRoutes(users.db, users.jwtSecret, uploadRoot)
    );

    app.use(
      '/api/learning-requests',
      createLearningRequestRoutes(users.db, users.jwtSecret)
    );

    app.use(
      '/api/projects/:projectId/engagement',
      createEngagementRoutes(users.db, users.jwtSecret)
    );

    app.use(
      '/api/saved-projects',
      createSavedProjectRoutes(users.db, users.jwtSecret)
    );
  }

  if (production) {
    const clientBuild = resolve(process.cwd(), 'client', 'dist');

    app.use(express.static(clientBuild));

    app.get(/^(?!\/api\/).*/, (req, res, next) => {
      const acceptHeader = req.get('accept') || '';

      if (!acceptHeader.includes('text/html')) {
        return next();
      }

      res.sendFile(resolve(clientBuild, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(createErrorHandler(production));

  return app;
}
