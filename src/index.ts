import { z } from 'zod';
import { buildApp } from './app.ts';
import { counterDb } from './CounterDatabase.ts';
import { envSchema } from './types.ts';

// Environment validation
const envResult = envSchema.safeParse(process.env);
if (!envResult.success) {
  console.error(
    '❌ Invalid environment variables:\n',
    z.prettifyError(envResult.error),
  );
  process.exit(1);
}
const env = envResult.data;

const app = await buildApp({
  logger: {
    level: env.NODE_ENV === 'development' ? 'debug' : 'info',
  },
});

const start = async () => {
  try {
    await counterDb.initialize(env.DATABASE_URL);
    app.log.info('Connected to database');
    try {
      await counterDb.ensureIndexes();
    } catch (err) {
      // Not fatal: counting still works without the index, only slower.
      app.log.warn({ err }, 'Could not create the unique index on key');
    }

    await app.listen({ host: '::', port: env.PORT });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();

// Graceful shutdown
const shutdown = async () => {
  app.log.info('Shutting down...');
  await app.close();
  await counterDb.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
