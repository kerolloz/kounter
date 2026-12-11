import { afterAll, describe, expect, test } from 'bun:test';
import { buildApp } from '../src/app.ts';
import { counterDb } from '../src/CounterDatabase.ts';

// Needs MongoDB: TEST_DATABASE_URL, or a local server. Without one the tests are skipped, not passed.
// The database is dropped at the end, so never point this at real data.
const url =
  process.env.TEST_DATABASE_URL ?? 'mongodb://localhost:27017/kounter-test';
const connected = await counterDb
  .initialize(
    `${url}${url.includes('?') ? '&' : '?'}serverSelectionTimeoutMS=2000`,
  )
  .then(() => counterDb.ensureIndexes())
  .then(() => true)
  .catch(() => {
    console.warn(`⚠️ Skipping tests: no MongoDB at ${url}`);
    return false;
  });

afterAll(async () => {
  if (connected) await counterDb.client?.db().dropDatabase();
  await counterDb.close();
});

const key = `test-key-${Date.now()}`;

describe.skipIf(!connected)('CounterDatabase', () => {
  test('returns 0 for a key that does not exist', async () => {
    expect(await counterDb.getCount('non-existent')).toEqual({
      key: 'non-existent',
      count: 0,
    });
  });

  test('increments a new key to 1, then 2', async () => {
    expect((await counterDb.incrementCount(key)).count).toBe(1);
    expect((await counterDb.incrementCount(key)).count).toBe(2);
    expect((await counterDb.getCount(key)).count).toBe(2);
  });

  test('simultaneous first hits make one counter', async () => {
    const k = `${key}-race`;
    await Promise.all(
      Array.from({ length: 20 }, () => counterDb.incrementCount(k)),
    );
    const docs = await counterDb.client
      ?.db()
      .collection('counters')
      .countDocuments({ key: k });
    expect(docs).toBe(1);
    expect((await counterDb.getCount(k)).count).toBe(20);
  });
});

const app = await buildApp();
afterAll(() => app.close());

describe.skipIf(!connected)('HTTP', () => {
  const count = async (k: string) =>
    (await app.inject(`/count/${k}`)).json().count;

  test('GET /badge increments and returns an SVG', async () => {
    const k = `${key}-badge`;
    const res = await app.inject(`/badge/${k}?cntPrefix=views%20`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/svg+xml');
    expect(res.body).toContain('views 1');
    expect(await count(k)).toBe(1);
  });

  test('silent=true and HEAD do not increment', async () => {
    const k = `${key}-quiet`;
    await app.inject(`/badge/${k}?silent=true`);
    expect(
      (await app.inject({ method: 'HEAD', url: `/badge/${k}` })).statusCode,
    ).toBe(200);
    expect(await count(k)).toBe(0);
  });

  test('an invalid query is a 400, not a 500', async () => {
    const res = await app.inject(`/badge/${key}?style=nope`);
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('style');
  });
});
