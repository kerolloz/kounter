import { makeBadge } from 'badge-maker';
import fastify, { type FastifyServerOptions } from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { counterDb } from './CounterDatabase.ts';
import { registerSwagger } from './swagger.ts';
import {
  badgeQuerySchema,
  keyCountPairSchema,
  keyParamSchema,
} from './types.ts';

/** The routes, without a database connection or a listening port, so tests can `inject` requests. */
export async function buildApp(options: FastifyServerOptions = {}) {
  const app = fastify(options);

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((error, _, reply) => {
    // Client errors (e.g. an invalid query string) keep Fastify's status and message.
    const status = (error as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.send(error);
    app.log.error(error);
    return reply.status(500).send({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
    });
  });

  await registerSwagger(app);

  // Redirect root to the project repository
  app.get('/', (_, reply) =>
    reply.redirect('https://github.com/kerolloz/kounter'),
  );

  const typed = app.withTypeProvider<ZodTypeProvider>();

  // GET /count/:key — return current count without incrementing
  typed.route({
    method: 'GET',
    url: '/count/:key',
    schema: {
      params: keyParamSchema,
      response: { 200: keyCountPairSchema },
      summary: 'Get the count of a key (JSON). Does not increment.',
      tags: ['count'],
    },
    handler: (request) => counterDb.getCount(request.params.key),
  });

  // GET /badge/:key — return SVG badge; increments by default
  typed.route({
    method: 'GET',
    url: '/badge/:key',
    schema: {
      params: keyParamSchema,
      querystring: badgeQuerySchema,
      summary: 'Get the count of a key as an SVG badge. Increments by default.',
      tags: ['badge'],
    },
    handler: async (request, reply) => {
      const { key } = request.params;
      const {
        style,
        label = key,
        labelColor,
        color,
        cntPrefix,
        cntSuffix,
        silent,
      } = request.query;

      // Fastify answers HEAD with this handler too; a HEAD (link checkers, crawlers) is not a view.
      const increment = !silent && request.method !== 'HEAD';
      const { count } = await (increment
        ? counterDb.incrementCount(key)
        : counterDb.getCount(key));

      const badge = makeBadge({
        style,
        label,
        labelColor,
        color,
        message: `${cntPrefix}${count}${cntSuffix}`,
      });

      return reply
        .headers({
          'Content-Type': 'image/svg+xml',
          'Cache-Control': 'max-age=0, no-cache, no-store, must-revalidate',
        })
        .send(badge);
    },
  });

  return app;
}
