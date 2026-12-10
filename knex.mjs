/**
 * @typedef {import('eslint').Rule.RuleContext} Context
 * @typedef {import('eslint').Rule.Node} Node
 * @typedef {import('eslint').AST.Token} Token
 * @typedef {import('estree').Expression | import('estree').Super} Expr
 * @typedef {import('estree').SourceLocation} Loc
 * @typedef {import('estree').CallExpression & { callee: import('estree').MemberExpression & { property: import('estree').Identifier } }} MemberCall
 * @typedef {import('typescript').Type} Type
 */

/**
 * The type checker's view of the file being linted
 * @typedef {object} Types
 * @property {(node: unknown) => Type} typeOf       The type of an ESTree node
 * @property {(type: Type) => string}  typeToString A type as the checker writes it
 */

/** The `*Null` form of each where method, for comparing with null */
const WHERE_NULL = new Map([
  ['where', 'whereNull'],
  ['andWhere', 'whereNull'],
  ['orWhere', 'orWhereNull'],
  ['whereNot', 'whereNotNull'],
  ['andWhereNot', 'whereNotNull'],
  ['orWhereNot', 'orWhereNotNull']
])

/** Links that qualify the whole query rather than add a step to it, and so may stay on the line the chain starts from when they come first */
const HEAD = new Set(['withSchema', 'abortOnSignal'])

/** Links that settle a query's promise */
const SETTLE = new Set(['then', 'catch', 'finally'])

/** Links that qualify the call right before them, and so share its line */
const PAIRED = new Map([
  ['merge', 'onConflict'],
  ['ignore', 'onConflict']
])

/**
 * Get the type checker for the file being linted
 * @param   {Context} context The rule context
 * @returns {Types}           Type lookups
 * @throws  {Error}           When the file has no type information
 */
function types (context) {
  const services = /** @type {{ program?: import('typescript').Program, esTreeNodeToTSNodeMap?: Map<unknown, import('typescript').Node> }} */ (context.sourceCode.parserServices)
  const { program, esTreeNodeToTSNodeMap: map } = services
  if (!program || !map) throw new Error('knex rules need type information (parserOptions.projectService)')
  const checker = program.getTypeChecker()

  return {
    typeOf: (node) => checker.getTypeAtLocation(/** @type {import('typescript').Node} */ (map.get(node))),
    typeToString: (type) => checker.typeToString(type)
  }
}

/**
 * Split a type into the members of its union
 * @param   {Type}   type The type
 * @returns {Type[]}      Its members, or the type itself
 */
const members = (type) => type.isUnion() ? type.types : [type]

/**
 * Check whether a type is a Knex query, schema or raw builder
 * @param   {Type}    type The type
 * @returns {boolean}      Whether it is
 */
const isBuilder = (type) => members(type).some((t) => !!t.getProperty('toSQL'))

/**
 * Check whether a type is a Knex builder that runs when awaited
 * @param   {Type}    type The type
 * @returns {boolean}      Whether it is
 */
const isThenableBuilder = (type) => members(type).some((t) => !!t.getProperty('toSQL') && !!t.getProperty('then'))

/**
 * Check whether a value of a type may be null. Read off the type's name, as the flag bits differ between TypeScript
 * versions and the consumer's may not be this package's
 * @param   {Types}   t    Type lookups
 * @param   {Type}    type The type
 * @returns {boolean}      Whether it may
 */
const mayBeNull = (t, type) => members(type).some((m) => ['null', 'any', 'unknown'].includes(t.typeToString(m)))

/**
 * Check whether a node calls a method by name, like `x.where(...)`
 * @param   {unknown}            node The node
 * @returns {node is MemberCall}      Whether it does
 */
function isMemberCall (node) {
  const n = /** @type {import('estree').Node} */ (node)
  return n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.property.type === 'Identifier'
}

/**
 * Get the calls chained onto a Knex builder, and the expression they hang off
 * @param   {Types}                               t     Type lookups
 * @param   {Expr}                                outer The chain's outermost expression
 * @returns {{ root: Expr, links: MemberCall[] }}       The root, and the links innermost first
 */
function chainOf (t, outer) {
  /** @type {MemberCall[]} */
  const links = []
  let node = outer
  while (isMemberCall(node) && isBuilder(t.typeOf(node.callee.object))) {
    links.unshift(node)
    node = node.callee.object
  }
  return { root: node, links }
}

/**
 * Get the `.` before a link's name
 * @param   {Context}    context The rule context
 * @param   {MemberCall} call    The link
 * @returns {Token}              The token
 */
const dotOf = (context, call) => /** @type {Token} */ (context.sourceCode.getTokenBefore(call.callee.property))

/**
 * Get a line's indentation
 * @param   {Context} context The rule context
 * @param   {number}  line    The 1-based line number
 * @returns {string}          The leading whitespace
 */
const indentOf = (context, line) => /^\s*/.exec(context.sourceCode.lines[line - 1] ?? '')?.[0] ?? ''

/**
 * Check whether a link starts its own line
 * @param   {Context}    context The rule context
 * @param   {MemberCall} call    The link
 * @returns {boolean}            Whether it does
 */
function startsLine (context, call) {
  const dot = dotOf(context, call)
  const before = context.sourceCode.getTokenBefore(dot, { includeComments: true })
  return !before?.loc || before.loc.end.line < dot.loc.start.line
}

/**
 * Get the indentation a chain's links take: that of a link already on its own line, or a step in from where the chain starts
 * @param   {Context}      context The rule context
 * @param   {Expr}         root    The chain's root
 * @param   {MemberCall[]} links   The chain's links
 * @returns {string}               The indentation
 */
function linkIndent (context, root, links) {
  const own = links.find((l) => startsLine(context, l))
  if (own) return indentOf(context, dotOf(context, own).loc.start.line)
  return `${indentOf(context, /** @type {Loc} */ (root.loc).start.line)}  `
}

/**
 * Check whether a function encloses a node and is async
 * @param   {Node}    node The node
 * @returns {boolean}      Whether it does
 */
function inAsyncFunction (node) {
  for (let p = node.parent; p; p = p.parent) {
    if (p.type === 'FunctionDeclaration' || p.type === 'FunctionExpression' || p.type === 'ArrowFunctionExpression') return p.async ?? false
  }
  return false
}

/**
 * Check whether a node is a `Promise` combinator's array, like the `[...]` of `Promise.all([...])`
 * @param   {Context} context The rule context
 * @param   {Node}    node    The node
 * @returns {boolean}         Whether it is
 */
function isCombinedArray (context, node) {
  const call = node.parent
  return node.type === 'ArrayExpression' && call?.type === 'CallExpression' && /^Promise\.(all|allSettled|race|any)$/.test(context.sourceCode.getText(call.callee))
}

/**
 * Check whether an expression's value is awaited: by `await`, by being returned from an async function, or by a
 * `Promise` combinator
 * @param   {Context} context The rule context
 * @param   {Node}    node    The expression
 * @returns {boolean}         Whether it is
 */
function isExecuted (context, node) {
  const parent = node.parent
  switch (parent?.type) {
    case 'AwaitExpression': return true
    case 'ReturnStatement': return inAsyncFunction(parent)
    case 'ArrowFunctionExpression': return !!parent.async && parent.body === node
    case 'ArrayExpression': return isCombinedArray(context, parent)
    default: return false
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const explicitWhereOperator = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: { description: 'Require the operator in two-sided Knex where clauses' },
    messages: {
      missing: 'Pass the operator: .{{name}}(column, \'=\', value)',
      null: 'Use .{{replacement}}() to compare with null',
      nullable: 'This value may be null, which .{{name}}(column, \'=\', value) compares with = NULL. Use .whereNull() for null, or check the value first'
    },
    schema: []
  },
  create (context) {
    const t = types(context)
    return {
      CallExpression (node) {
        if (!isMemberCall(node)) return
        const name = node.callee.property.name
        const replacement = WHERE_NULL.get(name)
        const [column, value] = node.arguments
        if (!replacement || node.arguments.length !== 2 || !column || !value) return
        if (column.type === 'SpreadElement' || value.type === 'SpreadElement' || column.type === 'ObjectExpression' || column.type === 'ArrowFunctionExpression' || column.type === 'FunctionExpression') return
        if (!isBuilder(t.typeOf(node.callee.object))) return

        if (value.type === 'Literal' && value.value === null) {
          const start = /** @type {[number, number]} */ (node.callee.property.range)[0]
          const end = /** @type {[number, number]} */ (node.range)[1]
          context.report({
            node,
            messageId: 'null',
            data: { replacement },
            fix: (fixer) => fixer.replaceTextRange([start, end], `${replacement}(${context.sourceCode.getText(column)})`)
          })
        } else if (mayBeNull(t, t.typeOf(value))) {
          context.report({ node, messageId: 'nullable', data: { name } })
        } else {
          context.report({ node, messageId: 'missing', data: { name }, fix: (fixer) => fixer.insertTextAfter(column, ', \'=\'') })
        }
      }
    }
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const finallyOnExecute = {
  meta: {
    type: 'suggestion',
    fixable: 'code',
    docs: { description: 'End an executed Knex builder with .finally() unless it ends in .then() or .catch()' },
    messages: { missing: 'End the executed query with .finally()' },
    schema: []
  },
  create (context) {
    const t = types(context)

    /**
     * Report an executed expression that is still a bare builder
     * @param {Expr | import('estree').Pattern | import('estree').SpreadElement | null | undefined} node The expression
     */
    function check (node) {
      if (!node || node.type === 'SpreadElement' || !isThenableBuilder(t.typeOf(node))) return
      const expression = /** @type {Expr} */ (node)
      const fixable = expression.type === 'CallExpression' || expression.type === 'MemberExpression' || expression.type === 'Identifier'

      context.report({
        node: expression,
        messageId: 'missing',
        fix: fixable
          ? (fixer) => {
            const loc = /** @type {Loc} */ (expression.loc)
            if (loc.start.line === loc.end.line) return fixer.insertTextAfter(expression, '.finally()')
            const { root, links } = chainOf(t, expression)
            return fixer.insertTextAfter(expression, `\n${linkIndent(context, root, links)}.finally()`)
          }
          : null
      })
    }

    return {
      AwaitExpression: (node) => { check(node.argument) },
      ReturnStatement: (node) => { if (inAsyncFunction(node)) check(node.argument) },
      ArrowFunctionExpression: (node) => { if (node.async && node.body.type !== 'BlockStatement') check(node.body) },
      ArrayExpression: (node) => {
        if (isCombinedArray(context, node)) for (const element of node.elements) check(element)
      }
    }
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const chainLayout = {
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    docs: { description: 'Put each link of a multi-line Knex chain on its own line' },
    messages: { newline: 'Put .{{name}}() on its own line, as this query spans several lines' },
    schema: []
  },
  create (context) {
    const t = types(context)

    return {
      CallExpression (node) {
        if (!isMemberCall(node)) return
        // Only the outermost link of a chain
        const parent = node.parent
        if (parent.type === 'MemberExpression' && parent.object === node && parent.parent.type === 'CallExpression' && parent.parent.callee === parent && isBuilder(t.typeOf(node))) return

        const { root, links } = chainOf(t, node)
        const [first] = links
        if (!first) return
        if (/** @type {Loc} */ (root.loc).start.line === /** @type {Loc} */ (node.loc).end.line) return
        // A lone clause added to a builder, like `query.where((clause) => {...})`, isn't a chain
        if (links.length === 1 && !SETTLE.has(first.callee.property.name) && !isExecuted(context, node)) return

        const indent = linkIndent(context, root, links)
        links.forEach((link, i) => {
          const name = link.callee.property.name
          if (startsLine(context, link)) return
          if (i === 0 && HEAD.has(name)) return
          const previous = links[i - 1]
          if (previous && PAIRED.get(name) === previous.callee.property.name) return

          const dot = dotOf(context, link)
          const before = /** @type {Token} */ (context.sourceCode.getTokenBefore(dot))
          const commented = context.sourceCode.getTokenBefore(dot, { includeComments: true }) !== before
          context.report({
            loc: dot.loc,
            messageId: 'newline',
            data: { name },
            fix: commented ? null : (fixer) => fixer.replaceTextRange([before.range[1], dot.range[0]], `\n${indent}`)
          })
        })
      }
    }
  }
}

export default {
  meta: { name: 'knex' },
  rules: {
    'explicit-where-operator': explicitWhereOperator,
    'finally-on-execute': finallyOnExecute,
    'chain-layout': chainLayout
  }
}
