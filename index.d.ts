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
}): Promise<ESLint.Linter.Config[]>
