import { neostandard, plugins } from 'neostandard'
import importX from 'eslint-plugin-import-x'
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript'
import knexPlugin from './knex.mjs'
const tseslint = plugins['typescript-eslint']

export { knexPlugin }

// The React rules neostandard carried before 0.13, which dropped them for lack of an ESLint 10 compatible plugin
const REACT_RULES = {
  'react/jsx-boolean-value': 'error',
  'react/jsx-fragments': ['error', 'syntax'],
  'react/jsx-handler-names': 'off',
  'react/jsx-key': ['error', { checkFragmentShorthand: true }],
  'neostandard/jsx-key': 'off',
  'react/jsx-no-comment-textnodes': 'error',
  'react/jsx-no-duplicate-props': 'error',
  'react/jsx-no-target-blank': ['error', { enforceDynamicLinks: 'always' }],
  'react/jsx-no-undef': ['error', { allowGlobals: true }],
  'react/jsx-uses-react': 'error',
  'react/jsx-uses-vars': 'error',
  'react/no-children-prop': 'error',
  'react/no-danger-with-children': 'error',
  'react/no-deprecated': 'error',
  'react/no-direct-mutation-state': 'error',
  'react/no-find-dom-node': 'error',
  'react/no-is-mounted': 'error',
  'react/no-string-refs': ['error', { noTemplateLiterals: true }],
  'react/no-unescaped-entities': ['error', { forbid: ['>', '}'] }],
  'react/no-render-return-value': 'error',
  'react/require-render-return': 'error',
  'react/self-closing-comp': 'error'
}

/**
 * Load eslint-plugin-react, wrapped for the ESLint 10 context API it doesn't support yet
 * @returns The plugin
 */
async function loadReactPlugin () {
  const [{ default: plugin }, { fixupPluginRules }] = await Promise.all([import('eslint-plugin-react'), import('@eslint/compat')])
    .catch((err) => { throw new Error('`react: \'register\'` needs eslint-plugin-react and @eslint/compat installed', { cause: err }) })

  return fixupPluginRules(plugin)
}

/**
 * Config ESLint
 * @param options
 * @param options.ignores    Files to ignore
 * @param options.useJSDoc   Use JSDoc plugin
 * @param options.noExplicit Turn off explicit function return types
 * @param options.react      Lint React: 'register' adds eslint-plugin-react, 'configure' only sets its rules for a plugin something else registers
 * @param options.knex       Enforce the Knex query style: explicit where operators, .finally() on executed queries, one link per line
 */
export async function config ({ ignores = [], useJSDoc = false, noExplicit = false, react, knex = false } = {}) {
  const jsdoc = useJSDoc ? await import('eslint-plugin-jsdoc').then((v) => v.default).catch(() => undefined) : undefined
  const reactPlugin = react === 'register' ? await loadReactPlugin() : undefined

  return [
    // neostandard only applies `ignores` to its own configs
    ...(ignores.length ? [{ ignores }] : []),
    ...neostandard({
      ignores,
      ts: true,
      env: ['node', 'es2025']
    }),
    {
      name: 'neostandard/import-x', // Dropped from neostandard in 0.13
      ignores,
      plugins: {
        'import-x': importX
      },
      settings: {
        'import-x/resolver-next': [createTypeScriptImportResolver()]
      },
      rules: {
        'import-x/export': 'error',
        'import-x/first': 'error',
        'import-x/no-absolute-path': ['error', { esmodule: true, commonjs: true, amd: false }],
        'import-x/no-duplicates': 'error',
        'import-x/no-named-default': 'error',
        'import-x/no-webpack-loader-syntax': 'error'
      }
    },
    ...(react
      ? [{
        name: 'neostandard/jsx',
        files: ['**/*.jsx', '**/*.tsx'],
        ignores,
        ...(reactPlugin
          ? {
            plugins: { react: reactPlugin },
            settings: { react: { version: '17' }, linkComponents: ['Link'] }
          }
          : {}
        ),
        rules: REACT_RULES
      }]
      : []
    ),
    ...tseslint.configs.strictTypeChecked,
    ...tseslint.configs.stylisticTypeChecked,
  {
      ignores,
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          projectService: true
        }
      },
      rules: {
        '@typescript-eslint/ban-ts-comment': 'off',
        '@typescript-eslint/no-redeclare': 'off',
        '@typescript-eslint/no-explicit-any': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
        '@typescript-eslint/explicit-function-return-type': [noExplicit ? 'off' : 'error', {
          allowExpressions: true
        }],
        '@typescript-eslint/no-unused-vars': ['error', {
          args: 'after-used',
          argsIgnorePattern: '^_',
          caughtErrors: 'all',
          caughtErrorsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          ignoreRestSiblings: true
        }],
        '@typescript-eslint/no-shadow': 'warn',
        '@typescript-eslint/consistent-type-assertions': [
          'error',
          {
            assertionStyle: 'as',
            objectLiteralTypeAssertions: 'allow'
          }
        ],
        '@typescript-eslint/no-misused-promises': [
          'error',
          {
            checksVoidReturn: {
              attributes: false
            }
          }
        ],
        '@typescript-eslint/no-invalid-void-type': 'off',
        '@typescript-eslint/consistent-type-imports': ['error', {
          prefer: 'type-imports',
          disallowTypeAnnotations: true,
          fixStyle: 'inline-type-imports'
        }],
        '@typescript-eslint/no-import-type-side-effects': 'error',
        '@typescript-eslint/no-dynamic-delete': 'warn',
        '@typescript-eslint/unbound-method': ['error', {
          ignoreStatic: true
        }],
        '@typescript-eslint/no-unnecessary-condition': 'error',
        '@typescript-eslint/prefer-optional-chain': 'error',
        '@typescript-eslint/prefer-nullish-coalescing': 'off',
        '@typescript-eslint/no-non-null-asserted-optional-chain': 'error',
        '@typescript-eslint/array-type': ['error', { default: 'array-simple' }],
        '@typescript-eslint/no-confusing-void-expression': 'off',
        '@typescript-eslint/restrict-template-expressions': ['error', {
          allowAny: true,
          allowBoolean: true,
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: true
        }],
        '@typescript-eslint/restrict-plus-operands': ['error', {
          allowAny: true,
          allowBoolean: false,
          allowNullish: false,
          allowNumberAndString: true,
          allowRegExp: false
        }],
        '@typescript-eslint/use-unknown-in-catch-callback-variable': 'off',
        '@typescript-eslint/no-require-imports': 'off',
        '@typescript-eslint/require-await': 'off',
        '@typescript-eslint/no-unsafe-member-access': 'off',
        '@typescript-eslint/no-unsafe-return': 'off',
        '@typescript-eslint/no-unsafe-assignment': 'off',
        '@typescript-eslint/no-unsafe-call': 'off',
        '@typescript-eslint/no-unsafe-argument': 'off',
        '@typescript-eslint/no-unsafe-enum-assignment': 'off',
        '@typescript-eslint/prefer-promise-reject-errors': ['error', {
          allowThrowingAny: true,
          allowThrowingUnknown: true
        }],
        '@typescript-eslint/no-unnecessary-type-parameters': 'off',
        '@typescript-eslint/no-empty-function': 'off',
        '@typescript-eslint/prefer-regexp-exec': 'off',
        '@typescript-eslint/return-await': 'error',
        '@typescript-eslint/no-base-to-string': 'error',
        '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-for-in-array': 'error',
        '@typescript-eslint/require-array-sort-compare': ['error', { ignoreStringArrays: true }],
        '@typescript-eslint/prefer-readonly': 'error',
        '@typescript-eslint/method-signature-style': 'error',
        '@typescript-eslint/naming-convention': ['error', {
          selector: 'variableLike',
          leadingUnderscore: 'allow',
          trailingUnderscore: 'allow',
          format: ['camelCase', 'PascalCase', 'UPPER_CASE']
        }],
        '@typescript-eslint/adjacent-overload-signatures': 'error',
        '@typescript-eslint/ban-tslint-comment': 'error',
        '@typescript-eslint/prefer-reduce-type-parameter': 'error',
        '@typescript-eslint/prefer-return-this-type': 'error',
        '@typescript-eslint/prefer-ts-expect-error': 'error',
        '@typescript-eslint/non-nullable-type-assertion-style': 'error',
        '@typescript-eslint/prefer-function-type': 'error',
        '@typescript-eslint/prefer-includes': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': ['warn', {
          considerDefaultExhaustiveForUnions: true
        }]
      }
    },
    ...(jsdoc
      ? [{
        ...jsdoc.configs['flat/recommended-typescript-error'],
        name: 'jsdoc',
        files: ['**/*.ts*', '**/*.*js'],
        ignores: ['migrations/**/*', 'src/components/ui/**/*', 'src/graphql/'],
        plugins: {
          jsdoc
        },
        rules: {
          ...jsdoc.configs['flat/recommended-typescript-error'].rules,
          'jsdoc/require-jsdoc': ['error', {
            require: {
              ArrowFunctionExpression: false,
              ClassDeclaration: true,
              ClassExpression: true,
              FunctionDeclaration: false,
              FunctionExpression: false,
              MethodDefinition: true
            },
            contexts: ['ClassProperty', 'FunctionDeclaration:not(:matches(FunctionDeclaration, FunctionExpression, ArrowFunctionExpression) FunctionDeclaration)'],
            checkGetters: false,
            checkSetters: false
          }],
          'jsdoc/check-line-alignment': ['error', 'always', {
            tags: ['param', 'arg', 'argument', 'property', 'prop', 'returns', 'return', 'throws']
          }],
          'jsdoc/require-returns': ['error', {
            checkGetters: false,
            contexts: [
              'FunctionDeclaration[returnType.typeAnnotation.typeName.name!=ReactNode][returnType.typeAnnotation.typeName.right.name!=ReactNode][returnType.typeAnnotation.type!=TSVoidKeyword]:not([returnType.typeAnnotation.typeArguments.parent.typeName.name=Promise][returnType.typeAnnotation.typeArguments.params.0.type=TSVoidKeyword])',
              'FunctionExpression[returnType.typeAnnotation.typeName.name!=ReactNode][returnType.typeAnnotation.typeName.right.name!=ReactNode][returnType.typeAnnotation.type!=TSVoidKeyword]:not([returnType.typeAnnotation.typeArguments.parent.typeName.name=Promise][returnType.typeAnnotation.typeArguments.params.0.type=TSVoidKeyword])'
            ]
          }],
          'jsdoc/require-throws': 'error',
          'jsdoc/require-description': 'error',
          'jsdoc/require-asterisk-prefix': 'error',
          'jsdoc/require-param': ['error', {
            contexts: [
              'FunctionDeclaration:matches([params.1], :not([params.0.typeAnnotation.typeAnnotation.type=TSTypeReference]))',
              'FunctionExpression:matches([params.1], :not([params.0.typeAnnotation.typeAnnotation.type=TSTypeReference]))'
            ]
          }],
          'jsdoc/require-param-description': ['error', {
            contexts: [
              'FunctionDeclaration[returnType.typeAnnotation.typeName.name!=ReactNode][returnType.typeAnnotation.typeName.right.name!=ReactNode]:matches([params.1], :not([params.0.typeAnnotation.typeAnnotation.type=TSTypeReference]))',
              'FunctionExpression[returnType.typeAnnotation.typeName.name!=ReactNode][returnType.typeAnnotation.typeName.right.name!=ReactNode]:matches([params.1], :not([params.0.typeAnnotation.typeAnnotation.type=TSTypeReference]))',
              'ArrowFunctionExpression[returnType.typeAnnotation.typeName.name!=ReactNode][returnType.typeAnnotation.typeName.right.name!=ReactNode]:matches([params.1], :not([params.0.typeAnnotation.typeAnnotation.type=TSTypeReference]))'
            ]
          }],
          'jsdoc/check-tag-names': ['warn', {
            definedTags: ['note', 'warn', 'todo', 'experimental', 'temp']
          }]
        },
        settings: {
          ...jsdoc.configs['flat/recommended-typescript-error'].settings,
          exemptDestructuredRootsFromChecks: true
        }
      }]
      : []
    ),
    {
      name: 'overrides',
      files: ['**/*.ts*', '**/*.tsx', '**/*.*js'],
      ignores,
      rules: {
        'no-labels': 'off',
        'no-debugger': 'error',
        'no-console': ['error', {
          allow: ['info', 'log', 'warn', 'error'] // Not `debug`
        }],
        'no-warning-comments': ['error', { terms: ['debug'] }],
        'no-void': 'off',
        'import/no-anonymous-default-export': 'off',
        'no-fallthrough': 'warn',

        '@stylistic/arrow-parens': ['error', 'always'],
        '@stylistic/comma-dangle': ['error', 'never'],
        '@stylistic/member-delimiter-style': ['error', {
          multiline: {
            delimiter: 'none'
          },
          singleline: {
            delimiter: 'comma',
            requireLast: false
          }
        }],
        '@stylistic/indent': ['error', 2, {
          SwitchCase: 1,
          VariableDeclarator: 1,
          outerIIFEBody: 1,
          MemberExpression: 1,
          FunctionDeclaration: { parameters: 1, body: 1 },
          FunctionExpression: { parameters: 1, body: 1 },
          CallExpression: { arguments: 1 },
          ArrayExpression: 1,
          ObjectExpression: 1,
          ImportDeclaration: 1,
          flatTernaryExpressions: false,
          ignoreComments: false,
          assignmentOperator: 'off',
          ignoredNodes: ['TemplateLiteral *', 'TSTypeParameterInstantiation'],
          offsetTernaryExpressions: false
        }],
        '@stylistic/comma-style': ['error', 'last', {
          exceptions: {
            ArrayPattern: true,
            ArrowFunctionExpression: true,
            CallExpression: true,
            FunctionDeclaration: true,
            FunctionExpression: true,
            ImportDeclaration: true,
            ObjectPattern: true,
            NewExpression: true,
            ExportAllDeclaration: true,
            ExportNamedDeclaration: true,
            ImportExpression: true,
            SequenceExpression: true,
            ClassDeclaration: true,
            ClassExpression: true,
            TSDeclareFunction: true,
            TSFunctionType: true,
            TSConstructorType: true,
            TSEmptyBodyFunctionExpression: true,
            TSEnumBody: true,
            TSTypeLiteral: true,
            TSIndexSignature: true,
            TSMethodSignature: true,
            TSCallSignatureDeclaration: true,
            TSConstructSignatureDeclaration: true,
            TSInterfaceBody: true,
            TSInterfaceDeclaration: true,
            TSTupleType: true,
            TSTypeParameterDeclaration: true,
            TSTypeParameterInstantiation: true
          }
        }],
        '@stylistic/array-bracket-newline': ['error', 'consistent'],
        '@stylistic/array-element-newline': ['error', 'consistent'],
        '@stylistic/jsx-max-props-per-line': ['error', {
          maximum: 1,
          when: 'multiline'
        }],
        "@stylistic/generator-star-spacing": ["error", "after"]
      }
    },
    ...(knex
      ? [{
        name: 'knex',
        files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'],
        ignores,
        plugins: { knex: knexPlugin },
        rules: {
          'knex/explicit-where-operator': 'error',
          'knex/finally-on-execute': 'error',
          'knex/chain-layout': 'error'
        }
      }]
      : []
    ),
    {
      name: 'vanilla overrides',
      files: ['**/*.*js'],
      ignores,
      rules: {
        '@typescript-eslint/explicit-function-return-type': 'off',
        ...(jsdoc
          ? {
            'jsdoc/check-tag-names': 'off',
            'jsdoc/no-types': 'off'
          }
          : {}
        )
      }
    }
  ]
}
