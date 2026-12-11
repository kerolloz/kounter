import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUI from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import pkg from '../package.json';

export const registerSwagger = async (app: FastifyInstance): Promise<void> => {
  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: 'Kounter',
        description: pkg.description,
        contact: {
          name: 'Kerollos Magdy',
          url: 'https://kounter.kerolloz.dev',
          email: 'kerolloz@yahoo.com',
        },
        version: pkg.version,
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(fastifySwaggerUI, { routePrefix: '/swagger' });
};
