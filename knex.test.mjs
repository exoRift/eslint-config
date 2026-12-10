import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import knex from './knex.mjs'

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      projectService: { allowDefaultProject: ['*.ts'], defaultProject: 'tsconfig.json' },
      tsconfigRootDir: import.meta.dirname
    }
  }
})

/** A stand-in for Knex's types: the rules know a builder by its `toSQL` and `then` */
const PRELUDE = `
interface Builder<T = unknown[]> extends PromiseLike<T> {
  where (...args: unknown[]): Builder<T>
  orWhere (...args: unknown[]): Builder<T>
  orWhereNot (...args: unknown[]): Builder<T>
  whereNull (column: string): Builder<T>
  orWhereNull (column: string): Builder<T>
  select (...columns: string[]): Builder<T>
  abortOnSignal (signal: AbortSignal): Builder<T>
  insert (row: object): Builder<T>
  onConflict (column: string): Builder<T>
  merge (): Builder<T>
  toSQL (): { sql: string }
  finally (onFinally?: () => void): Promise<T>
}
interface SchemaBuilder extends PromiseLike<void> {
  withSchema (schema: string): SchemaBuilder
  alterTable (table: string, build: (table: { dropColumn: (column: string) => void }) => void): SchemaBuilder
  toSQL (): Array<{ sql: string }>
  finally (onFinally?: () => void): Promise<void>
}
declare const db: ((table: string) => Builder) & { raw: (sql: string) => Builder, schema: SchemaBuilder }
`

/**
 * Prefix a test's code with a Knex instance named `db`
 * @param   {string} code The code
 * @returns {string}      The code with its prelude
 */
const withDb = (code) => PRELUDE + code

/**
 * Prefix each code string of a test case
 * @template {{ code: string, output?: string | null }} T
 * @param   {T} test The test case
 * @returns {T}      The test case with its prelude
 */
const prepared = (test) => ({ ...test, code: withDb(test.code), ...(typeof test.output === 'string' ? { output: withDb(test.output) } : {}) })

tester.run('explicit-where-operator', knex.rules['explicit-where-operator'], {
  valid: [
    'db(\'t\').where(\'a\', \'=\', 1)',
    'db(\'t\').where({ a: 1 })',
    'db(\'t\').where((q) => { q.where(\'a\', \'=\', 1) })',
    'const o = { where: (a: string, b: number) => a + b }\no.where(\'a\', 1)'
  ].map((code) => ({ code: withDb(code) })),
  invalid: [
    { code: 'db(\'t\').where(\'a\', 1)', output: 'db(\'t\').where(\'a\', \'=\', 1)', errors: [{ messageId: 'missing' }] },
    { code: 'db(\'t\').orWhereNot(\'a\', \'b\')', output: 'db(\'t\').orWhereNot(\'a\', \'=\', \'b\')', errors: [{ messageId: 'missing' }] },
    { code: 'db(\'t\').where(\'a\', null)', output: 'db(\'t\').whereNull(\'a\')', errors: [{ messageId: 'null' }] },
    { code: 'db(\'t\').where(\'b\', \'=\', 1).orWhere(\'a\', null)', output: 'db(\'t\').where(\'b\', \'=\', 1).orWhereNull(\'a\')', errors: [{ messageId: 'null' }] },
    { code: 'declare const v: number | null\ndb(\'t\').where(\'a\', v)', output: null, errors: [{ messageId: 'nullable' }] }
  ].map(prepared)
})

tester.run('finally-on-execute', knex.rules['finally-on-execute'], {
  valid: [
    'async function f () { await db(\'t\').select(\'a\').finally() }',
    'async function f () { await db(\'t\').select(\'a\').then((rows) => rows) }',
    'const q = db(\'t\').select(\'a\')',
    'function f () { return db(\'t\').select(\'a\') }'
  ].map((code) => ({ code: withDb(code) })),
  invalid: [
    {
      code: 'async function f () { await db(\'t\').select(\'a\') }',
      output: 'async function f () { await db(\'t\').select(\'a\').finally() }',
      errors: [{ messageId: 'missing' }]
    },
    {
      code: 'async function f () {\n  await db(\'t\')\n    .select(\'a\')\n}',
      output: 'async function f () {\n  await db(\'t\')\n    .select(\'a\')\n    .finally()\n}',
      errors: [{ messageId: 'missing' }]
    },
    {
      code: 'async function f () { return db(\'t\').select(\'a\') }',
      output: 'async function f () { return db(\'t\').select(\'a\').finally() }',
      errors: [{ messageId: 'missing' }]
    },
    {
      code: 'void Promise.all([db(\'t\').select(\'a\'), db.raw(\'select 1\')])',
      output: 'void Promise.all([db(\'t\').select(\'a\').finally(), db.raw(\'select 1\').finally()])',
      errors: [{ messageId: 'missing' }, { messageId: 'missing' }]
    }
  ].map(prepared)
})

// Only the whitespace before each link is fixed; @stylistic/indent re-indents what the link carries
tester.run('chain-layout', knex.rules['chain-layout'], {
  valid: [
    'async function f () { await db(\'t\').where(\'a\', \'=\', 1).finally() }',
    'async function f () {\n  await db(\'t\')\n    .insert({ a: 1 })\n    .onConflict(\'a\').merge()\n    .finally()\n}',
    'async function f () {\n  await db.schema.withSchema(\'s\')\n    .alterTable(\'t\', (table) => {\n      table.dropColumn(\'a\')\n    })\n    .finally()\n}',
    'async function f (signal: AbortSignal) {\n  await db(\'t\').abortOnSignal(signal)\n    .select(\'a\')\n    .finally()\n}',
    'const query = db(\'t\')\nquery.where((clause) => {\n  clause.where(\'a\', \'=\', 1)\n})'
  ].map((code) => ({ code: withDb(code) })),
  invalid: [
    {
      code: 'async function f () {\n  await db(\'t\').insert({\n    a: 1\n  }).finally()\n}',
      output: 'async function f () {\n  await db(\'t\')\n    .insert({\n    a: 1\n  })\n    .finally()\n}',
      errors: [{ messageId: 'newline' }, { messageId: 'newline' }]
    },
    {
      code: 'async function f () {\n  await db(\'t\')\n    .insert({ a: 1 })\n    .onConflict(\'a\').merge().finally()\n}',
      output: 'async function f () {\n  await db(\'t\')\n    .insert({ a: 1 })\n    .onConflict(\'a\').merge()\n    .finally()\n}',
      errors: [{ messageId: 'newline' }]
    },
    {
      code: 'async function f () {\n  await db.schema.withSchema(\'s\').alterTable(\'t\', (table) => {\n    table.dropColumn(\'a\')\n  })\n}',
      output: 'async function f () {\n  await db.schema.withSchema(\'s\')\n    .alterTable(\'t\', (table) => {\n    table.dropColumn(\'a\')\n  })\n}',
      errors: [{ messageId: 'newline' }]
    }
  ].map(prepared)
})

console.log('knex rules: all tests passed')
