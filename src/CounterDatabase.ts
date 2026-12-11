import { MongoClient } from 'mongodb';
import Papr, { schema, types } from 'papr';
import type { KeyCountPair } from './types.ts';

const baseSchema = schema({
  key: types.string({ required: true }),
  count: types.number({ required: true }),
});

type BaseSchema = (typeof baseSchema)[0];

export class CounterDatabase {
  private papr: Papr;
  public client: MongoClient | null = null;
  private countModel: ReturnType<
    typeof Papr.prototype.model<BaseSchema, (typeof baseSchema)[1]>
  >;

  constructor() {
    this.papr = new Papr();
    this.countModel = this.papr.model('counters', baseSchema);
  }

  async initialize(url: string): Promise<void> {
    if (this.client) return;

    this.client = await MongoClient.connect(url);
    this.papr.initialize(this.client.db());
  }

  /**
   * Every lookup and upsert is by key: index it so they don't scan the collection, and make it
   * unique so two simultaneous first hits on a key can't create two counters.
   * Fails if the collection already has duplicate keys.
   */
  async ensureIndexes(): Promise<void> {
    if (!this.client) throw new Error('Not connected');
    await this.client
      .db()
      .collection('counters')
      .createIndex({ key: 1 }, { unique: true });
  }

  async incrementCount(key: string): Promise<KeyCountPair> {
    const doc = await this.countModel.upsert(
      { key },
      { $inc: { count: 1 }, $setOnInsert: { key } },
      { returnDocument: 'after' },
    );
    return { key: doc.key, count: doc.count };
  }

  async getCount(key: string): Promise<KeyCountPair> {
    const result = await this.countModel.findOne({ key });
    if (!result) return { key, count: 0 };
    return { key: result.key, count: result.count };
  }

  async close(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
    }
  }
}

export const counterDb = new CounterDatabase();
