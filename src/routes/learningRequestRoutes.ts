import { Router } from 'express';
import type { Kysely } from 'kysely';
import type { Database } from '../db/types.js';
import { createLearningRequestController } from '../controllers/learningRequestController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

export function createLearningRequestRoutes(
  db: Kysely<Database>,
  secret: string
) {
  const routes = Router();
  const controller = createLearningRequestController(db);
  const authenticate = requireAuth(db, secret);

  routes.use(authenticate);

  routes.post('/', controller.create);
  routes.get('/incoming', controller.incoming);
  routes.get('/outgoing', controller.outgoing);
  routes.patch('/:id', controller.update);

  return routes;
}