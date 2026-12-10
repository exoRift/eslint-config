import ESLint from 'eslint'

export async function config (opts?: {
  /**
   * Files to ignore
   */
  ignores?: string[]

  /**
   * Enable the use of the JSDoc plugin and its rules. (Requires it to be installed)
   */
  useJSDoc?: boolean

  /**
   * Disable requirement of explicit function return types
   */
  noExplicit?: boolean

  /**
   * Lint React. `register` adds eslint-plugin-react (requires it and @eslint/compat to be installed);
   * `configure` only sets its rules, for when something else registers the plugin (e.g. eslint-config-next)
   */
  react?: 'register' | 'configure'

  /**
   * Enforce the Knex query style: explicit operators in two-sided where clauses, `.finally()` on executed queries, and
   * one chain link per line in multi-line queries. The rules use type information
   */
  knex?: boolean
}): Promise<ESLint.Linter.Config[]>

/**
 * The Knex rules as a plugin, for configs that don't use `config()`: `knex/explicit-where-operator`,
 * `knex/finally-on-execute` and `knex/chain-layout`
 */
export const knexPlugin: ESLint.ESLint.Plugin
