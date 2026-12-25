import { createRuleTester } from '../rule-tester.mjs';
import rules from './drizzle.mjs';

const tester = createRuleTester();

tester.run('raw-sql-location', rules['raw-sql-location'], {
  valid: [
    'class A { async run() { await this.#createMemo.execute(input); } }',
    'class A { async run() { await this.#policy.execute((signal) => call(signal)); } }',
    'const updated = db.update(todo).set({ count: sql`${todo.count} + 1` }).where(eq(todo.id, id));',
    'const text = String.raw`a`;',
  ],
  invalid: [
    { code: 'const { rows } = await this.#db.execute(sql`SELECT 1`);', errors: 1 },
    { code: 'await this.#transactionHost.tx.execute<Row>(sql`SELECT 1`);', errors: 1 },
    { code: 'await transaction.execute(query);', errors: 1 },
    { code: 'await client.execute(sql`SELECT 1`);', errors: 1 },
    { code: 'const order = sql.raw(direction);', errors: 1 },
  ],
});
