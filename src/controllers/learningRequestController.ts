import type { RequestHandler } from 'express';
import type { Kysely } from 'kysely';
import type { Database } from '../db/types.js';
import { HttpError } from '../middleware/httpError.js';

export function createLearningRequestController(db: Kysely<Database>) {

  const create: RequestHandler = async (req, res) => {
    const learnerId = res.locals.userId as number;
    const { creator_id, skill_id, message } = req.body ?? {};
    const MAX_POSTGRES_INT = 2147483647;

    if (!Number.isSafeInteger(creator_id) || creator_id <= 0 || creator_id > MAX_POSTGRES_INT) {
      throw new HttpError(400, 'A valid creator_id is required');
    }

    if (!Number.isSafeInteger(skill_id) || skill_id <= 0 || skill_id > MAX_POSTGRES_INT) {
      throw new HttpError(400, 'A valid skill_id is required');
    }

    if (creator_id === learnerId) {
      throw new HttpError(400, 'You cannot request to learn from yourself');
    }

    if (message !== undefined &&
        message !== null &&
        (typeof message !== 'string' || message.length > 2000)) {
      throw new HttpError(400, 'Message must be 2000 characters or fewer');
    }

    const teacher = await db
      .selectFrom('user_skills')
      .select('user_id')
      .where('user_id', '=', creator_id)
      .where('skill_id', '=', skill_id)
      .where('is_open_to_teach', '=', true)
      .executeTakeFirst();

    if (!teacher) {
      throw new HttpError(400, 'This user is not offering to teach that skill');
    }

    const existing = await db
      .selectFrom('learning_requests')
      .select('id')
      .where('learner_id', '=', learnerId)
      .where('creator_id', '=', creator_id)
      .where('skill_id', '=', skill_id)
      .where('status', '=', 'pending')
      .executeTakeFirst();

    if (existing) {
      throw new HttpError(409, 'You already have a pending request for this skill');
    }

    let request;

    try {
      request = await db
        .insertInto('learning_requests')
        .values({
          learner_id: learnerId,
          creator_id,
          skill_id,
          message: message?.trim() || null,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    } catch (error) {
      const dbError = error as {
        code?: string;
        constraint?: string;
      };

      if (dbError.code === '23505' && dbError.constraint === 'idx_learning_requests_pending_unique') {
        throw new HttpError(409, 'You already have a pending request for this skill');
      }

      throw error;
    }

    res.status(201).json({ request });
  };

  const incoming: RequestHandler = async (req, res) => {
    const userId = res.locals.userId as number;

    const requests = await db
      .selectFrom('learning_requests as lr')
      .innerJoin('users as learner', 'learner.id', 'lr.learner_id')
      .innerJoin('skills', 'skills.id', 'lr.skill_id')
      .select([
        'lr.id',
        'lr.learner_id',
        'lr.creator_id',
        'lr.skill_id',
        'lr.message',
        'lr.status',
        'lr.created_at',
        'lr.updated_at',
        'learner.username as learner_username',
        'skills.name as skill_name',
      ])
      .where('lr.creator_id', '=', userId)
      .orderBy('lr.created_at', 'desc')
      .execute();

    res.json({ requests });
  };

  const outgoing: RequestHandler = async (req, res) => {
    const userId = res.locals.userId as number;

    const requests = await db
      .selectFrom('learning_requests as lr')
      .innerJoin('users as creator', 'creator.id', 'lr.creator_id')
      .innerJoin('skills', 'skills.id', 'lr.skill_id')
      .select([
        'lr.id',
        'lr.learner_id',
        'lr.creator_id',
        'lr.skill_id',
        'lr.message',
        'lr.status',
        'lr.created_at',
        'lr.updated_at',
        'creator.username as creator_username',
        'skills.name as skill_name',
      ])
      .where('lr.learner_id', '=', userId)
      .orderBy('lr.created_at', 'desc')
      .execute();

    res.json({ requests });
  };

  const update: RequestHandler = async (req, res) => {
    const userId = res.locals.userId as number;
    const id = Number(req.params.id);
    const { status } = req.body ?? {};

    if (!Number.isSafeInteger(id) || id <= 0) {
      throw new HttpError(400, 'Invalid request ID');
    }

    if (status !== 'accepted' && status !== 'declined') {
      throw new HttpError(400, 'Status must be accepted or declined');
    }

    const request = await db
      .updateTable('learning_requests')
      .set({
        status,
        updated_at: new Date(),
      })
      .where('id', '=', id)
      .where('creator_id', '=', userId)
      .where('status', '=', 'pending')
      .returningAll()
      .executeTakeFirst();

    if (!request) {
      const existing = await db
        .selectFrom('learning_requests')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst();

      if (!existing) {
        throw new HttpError(404, 'Learning request not found');
      }

      if (existing.creator_id !== userId) {
        throw new HttpError(403, 'You cannot update this request');
      }

      throw new HttpError(409, 'This request has already been handled');
    }

    res.json({ request });
  };

  return { create, incoming, outgoing, update };
}