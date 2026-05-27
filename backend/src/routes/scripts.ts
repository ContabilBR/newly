import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { eq, desc } from 'drizzle-orm';
import * as schema from '../db/schema/schema.js';
import type { App } from '../index.js';

interface CreateScriptBody {
  title: string;
  content: string;
  language?: string;
  settings?: Record<string, unknown>;
}

interface UpdateScriptBody {
  title?: string;
  content?: string;
  language?: string | null;
  settings?: Record<string, unknown> | null;
}

interface ScriptResponse {
  id: string;
  user_id: string;
  title: string;
  content: string;
  language: string | null;
  settings: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

function toHeaders(req: FastifyRequest): Headers {
  const h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') h.set(k, v);
    else if (Array.isArray(v)) h.set(k, v.join(', '));
  }
  return h;
}

export function registerScriptRoutes(app: App) {
  const fastify = app.fastify;

  // GET /api/scripts - List all scripts for authenticated user
  fastify.get(
    '/api/scripts',
    {
      schema: {
        description: 'List all scripts for the authenticated user',
        tags: ['scripts'],
        response: {
          200: {
            type: 'object',
            properties: {
              scripts: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', format: 'uuid' },
                    user_id: { type: 'string' },
                    title: { type: 'string' },
                    content: { type: 'string' },
                    language: { type: ['string', 'null'] },
                    settings: { type: ['object', 'null'] },
                    created_at: { type: 'string', format: 'date-time' },
                    updated_at: { type: 'string', format: 'date-time' },
                  },
                },
              },
            },
          },
          401: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const session = await app.auth.api.getSession({ headers: toHeaders(request) });
      if (!session?.user) {
        reply.code(401).send({ error: 'Unauthorized' });
        return;
      }
      const userId = session.user.id;

      app.logger.info({ userId }, 'Fetching scripts');

      const scripts = await app.db
        .select()
        .from(schema.scripts)
        .where(eq(schema.scripts.userId, userId))
        .orderBy(desc(schema.scripts.updatedAt));

      app.logger.info({ userId, count: scripts.length }, 'Scripts fetched');

      return {
        scripts: scripts.map((s) => ({
          id: s.id,
          user_id: s.userId,
          title: s.title,
          content: s.content,
          language: s.language,
          settings: s.settings,
          created_at: s.createdAt.toISOString(),
          updated_at: s.updatedAt.toISOString(),
        })),
      };
    }
  );

  // POST /api/scripts - Create new script
  fastify.post(
    '/api/scripts',
    {
      schema: {
        description: 'Create a new script for the authenticated user',
        tags: ['scripts'],
        body: {
          type: 'object',
          required: ['title', 'content'],
          properties: {
            title: { type: 'string', maxLength: 200 },
            content: { type: 'string' },
            language: { type: 'string' },
            settings: { type: 'object' },
          },
        },
        response: {
          201: {
            type: 'object',
            properties: {
              script: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  user_id: { type: 'string' },
                  title: { type: 'string' },
                  content: { type: 'string' },
                  language: { type: ['string', 'null'] },
                  settings: { type: ['object', 'null'] },
                  created_at: { type: 'string', format: 'date-time' },
                  updated_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
          401: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
        },
      },
    },
    async (
      request: FastifyRequest<{ Body: CreateScriptBody }>,
      reply: FastifyReply
    ) => {
      const session = await app.auth.api.getSession({ headers: toHeaders(request) });
      if (!session?.user) {
        reply.code(401).send({ error: 'Unauthorized' });
        return;
      }
      const userId = session.user.id;

      const { title, content, language, settings } = request.body;

      app.logger.info(
        { userId, title },
        'Creating script'
      );

      const [newScript] = await app.db
        .insert(schema.scripts)
        .values({
          userId,
          title,
          content,
          language: language || null,
          settings: settings || null,
        })
        .returning();

      app.logger.info(
        { userId, scriptId: newScript.id },
        'Script created'
      );

      reply.status(201);
      return {
        script: {
          id: newScript.id,
          user_id: newScript.userId,
          title: newScript.title,
          content: newScript.content,
          language: newScript.language,
          settings: newScript.settings,
          created_at: newScript.createdAt.toISOString(),
          updated_at: newScript.updatedAt.toISOString(),
        },
      };
    }
  );

  // GET /api/scripts/:id - Get single script
  fastify.get(
    '/api/scripts/:id',
    {
      schema: {
        description: 'Get a single script by ID',
        tags: ['scripts'],
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', format: 'uuid' },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              script: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  user_id: { type: 'string' },
                  title: { type: 'string' },
                  content: { type: 'string' },
                  language: { type: ['string', 'null'] },
                  settings: { type: ['object', 'null'] },
                  created_at: { type: 'string', format: 'date-time' },
                  updated_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
          401: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
        },
      },
    },
    async (
      request: FastifyRequest<{ Params: { id: string } }>,
      reply: FastifyReply
    ) => {
      const session = await app.auth.api.getSession({ headers: toHeaders(request) });
      if (!session?.user) {
        reply.code(401).send({ error: 'Unauthorized' });
        return;
      }
      const userId = session.user.id;

      const { id } = request.params;

      app.logger.info({ userId, scriptId: id }, 'Fetching script');

      const script = await app.db.query.scripts.findFirst({
        where: (scripts, { eq, and }) =>
          and(eq(scripts.id, id), eq(scripts.userId, userId)),
      });

      if (!script) {
        app.logger.info({ userId, scriptId: id }, 'Script not found');
        return reply.status(404).send({ error: 'Not found' });
      }

      return {
        script: {
          id: script.id,
          user_id: script.userId,
          title: script.title,
          content: script.content,
          language: script.language,
          settings: script.settings,
          created_at: script.createdAt.toISOString(),
          updated_at: script.updatedAt.toISOString(),
        },
      };
    }
  );

  // PATCH /api/scripts/:id - Update script
  fastify.patch(
    '/api/scripts/:id',
    {
      schema: {
        description: 'Update a script owned by the authenticated user',
        tags: ['scripts'],
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', format: 'uuid' },
          },
        },
        body: {
          type: 'object',
          properties: {
            title: { type: 'string', maxLength: 200 },
            content: { type: 'string' },
            language: { type: ['string', 'null'] },
            settings: { type: ['object', 'null'] },
          },
        },
        response: {
          200: {
            type: 'object',
            properties: {
              script: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  user_id: { type: 'string' },
                  title: { type: 'string' },
                  content: { type: 'string' },
                  language: { type: ['string', 'null'] },
                  settings: { type: ['object', 'null'] },
                  created_at: { type: 'string', format: 'date-time' },
                  updated_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
          401: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
        },
      },
    },
    async (
      request: FastifyRequest<{ Params: { id: string }; Body: UpdateScriptBody }>,
      reply: FastifyReply
    ) => {
      const session = await app.auth.api.getSession({ headers: toHeaders(request) });
      if (!session?.user) {
        reply.code(401).send({ error: 'Unauthorized' });
        return;
      }
      const userId = session.user.id;

      const { id } = request.params;
      const { title, content, language, settings } = request.body;

      app.logger.info({ userId, scriptId: id }, 'Updating script');

      const script = await app.db.query.scripts.findFirst({
        where: (scripts, { eq, and }) =>
          and(eq(scripts.id, id), eq(scripts.userId, userId)),
      });

      if (!script) {
        app.logger.info({ userId, scriptId: id }, 'Script not found');
        return reply.status(404).send({ error: 'Not found' });
      }

      const updateData: Partial<typeof schema.scripts.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (title !== undefined) updateData.title = title;
      if (content !== undefined) updateData.content = content;
      if (language !== undefined) updateData.language = language;
      if (settings !== undefined) updateData.settings = settings;

      const [updatedScript] = await app.db
        .update(schema.scripts)
        .set(updateData)
        .where(eq(schema.scripts.id, id))
        .returning();

      app.logger.info({ userId, scriptId: id }, 'Script updated');

      return {
        script: {
          id: updatedScript.id,
          user_id: updatedScript.userId,
          title: updatedScript.title,
          content: updatedScript.content,
          language: updatedScript.language,
          settings: updatedScript.settings,
          created_at: updatedScript.createdAt.toISOString(),
          updated_at: updatedScript.updatedAt.toISOString(),
        },
      };
    }
  );

  // DELETE /api/scripts/:id - Delete script
  fastify.delete(
    '/api/scripts/:id',
    {
      schema: {
        description: 'Delete a script owned by the authenticated user',
        tags: ['scripts'],
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', format: 'uuid' },
          },
        },
        response: {
          204: {
            description: 'Script deleted successfully',
          },
          401: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
        },
      },
    },
    async (
      request: FastifyRequest<{ Params: { id: string } }>,
      reply: FastifyReply
    ) => {
      const session = await app.auth.api.getSession({ headers: toHeaders(request) });
      if (!session?.user) {
        reply.code(401).send({ error: 'Unauthorized' });
        return;
      }
      const userId = session.user.id;

      const { id } = request.params;

      app.logger.info({ userId, scriptId: id }, 'Deleting script');

      const script = await app.db.query.scripts.findFirst({
        where: (scripts, { eq, and }) =>
          and(eq(scripts.id, id), eq(scripts.userId, userId)),
      });

      if (!script) {
        app.logger.info({ userId, scriptId: id }, 'Script not found');
        return reply.status(404).send({ error: 'Not found' });
      }

      await app.db.delete(schema.scripts).where(eq(schema.scripts.id, id));

      app.logger.info({ userId, scriptId: id }, 'Script deleted');

      reply.status(204);
    }
  );

  // POST /api/scripts/:id/duplicate - Duplicate script
  fastify.post(
    '/api/scripts/:id/duplicate',
    {
      schema: {
        description: 'Duplicate a script owned by the authenticated user',
        tags: ['scripts'],
        params: {
          type: 'object',
          required: ['id'],
          properties: {
            id: { type: 'string', format: 'uuid' },
          },
        },
        response: {
          201: {
            type: 'object',
            properties: {
              script: {
                type: 'object',
                properties: {
                  id: { type: 'string', format: 'uuid' },
                  user_id: { type: 'string' },
                  title: { type: 'string' },
                  content: { type: 'string' },
                  language: { type: ['string', 'null'] },
                  settings: { type: ['object', 'null'] },
                  created_at: { type: 'string', format: 'date-time' },
                  updated_at: { type: 'string', format: 'date-time' },
                },
              },
            },
          },
          401: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
          404: {
            type: 'object',
            properties: {
              error: { type: 'string' },
            },
          },
        },
      },
    },
    async (
      request: FastifyRequest<{ Params: { id: string } }>,
      reply: FastifyReply
    ) => {
      const session = await app.auth.api.getSession({ headers: toHeaders(request) });
      if (!session?.user) {
        reply.code(401).send({ error: 'Unauthorized' });
        return;
      }
      const userId = session.user.id;

      const { id } = request.params;

      app.logger.info({ userId, scriptId: id }, 'Duplicating script');

      const script = await app.db.query.scripts.findFirst({
        where: (scripts, { eq, and }) =>
          and(eq(scripts.id, id), eq(scripts.userId, userId)),
      });

      if (!script) {
        app.logger.info({ userId, scriptId: id }, 'Script not found');
        return reply.status(404).send({ error: 'Not found' });
      }

      const [duplicatedScript] = await app.db
        .insert(schema.scripts)
        .values({
          userId,
          title: `${script.title} (copy)`,
          content: script.content,
          language: script.language,
          settings: script.settings,
        })
        .returning();

      app.logger.info(
        { userId, originalScriptId: id, newScriptId: duplicatedScript.id },
        'Script duplicated'
      );

      reply.status(201);
      return {
        script: {
          id: duplicatedScript.id,
          user_id: duplicatedScript.userId,
          title: duplicatedScript.title,
          content: duplicatedScript.content,
          language: duplicatedScript.language,
          settings: duplicatedScript.settings,
          created_at: duplicatedScript.createdAt.toISOString(),
          updated_at: duplicatedScript.updatedAt.toISOString(),
        },
      };
    }
  );
}
