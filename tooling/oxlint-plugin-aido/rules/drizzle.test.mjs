import { createRuleTester } from '../rule-tester.mjs';
import rules from './drizzle.mjs';

const tester = createRuleTester();

tester.run('raw-sql-location', rules['raw-sql-location'], {
  valid: [
    'class A { #createMemo; async run() { await this.#createMemo.execute(input); } }',
    'class A { #policy; async run() { await this.#policy.execute((signal) => call(signal)); } }',
    'const updated = db.update(todo).set({ count: sql`${todo.count} + 1` }).where(eq(todo.id, id));',
    'const text = String.raw`a`;',
  ],
  invalid: [
    {
      code: 'class A { #db; async run() { const { rows } = await this.#db.execute(sql`SELECT 1`); } }',
      errors: 1,
    },
    {
      code: 'class A { #transactionHost; async run() { await this.#transactionHost.tx.execute<Row>(sql`SELECT 1`); } }',
      errors: 1,
    },
    { code: 'await transaction.execute(query);', errors: 1 },
    { code: 'class A { #baseDb; async run() { await this.#baseDb.execute(query); } }', errors: 1 },
    { code: 'await client.execute(sql`SELECT 1`);', errors: 1 },
    { code: 'const order = sql.raw(direction);', errors: 1 },
  ],
});

tester.run('drizzle-write-requires-where', rules['drizzle-write-requires-where'], {
  valid: [
    'class A { #db; async run() { await this.#db.delete(pushToken).where(eq(pushToken.userId, id)); } }',
    'await tx.update(todo).set({ isDone: true }).from(rows).where(eq(todo.id, id)).returning();',
    'class A { #db; async run() { await this.#db.with(rows).delete(todo).where(eq(todo.id, id)); } }',
    'class A { #entries; async run() { this.#entries.delete(key); } }',
    'createHash("sha256").update(value).digest("hex");',
  ],
  invalid: [
    { code: 'class A { #db; async run() { await this.#db.delete(pushToken); } }', errors: 1 },
    {
      code: 'class A { #baseDb; async run() { await this.#baseDb.delete(verification); } }',
      errors: 1,
    },
    {
      code: 'class A { #transactionHost; async run() { await this.#transactionHost.tx.delete(pushToken).returning(); } }',
      errors: 1,
    },
    { code: 'await tx.update(todo).set({ isDone: true });', errors: 1 },
    {
      code: 'class A { #db; async run() { await this.#db.with(rows).update(todo).set({ isDone: true }).from(rows); } }',
      errors: 1,
    },
  ],
});
