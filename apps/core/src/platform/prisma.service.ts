import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { APP_CONFIG, type AppConfig } from './config.js';

export type Db = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;

/**
 * The one Prisma client. `db` is the current transaction if one is open (Unit of Work),
 * so repositories and the outbox write in the same transaction without passing it around.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly client: PrismaClient;
  readonly #tx = new AsyncLocalStorage<Db>();

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: config.DATABASE_URL }),
    });
  }

  get db(): Db {
    return this.#tx.getStore() ?? this.client;
  }

  /** Runs `fn` in a transaction. Nested calls join the outer transaction. */
  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.#tx.getStore()) return fn();
    return this.client.$transaction((tx) => this.#tx.run(tx, fn), { timeout: 15_000 });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
