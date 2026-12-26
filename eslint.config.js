const js = require('@eslint/js');
const stylistic = require('@stylistic/eslint-plugin');

const readonly = names => Object.fromEntries(names.map(name => [name, 'readonly']));

module.exports = [
    {ignores: ['_build/', 'dist/', 'node_modules/']},
    js.configs.recommended,
    {
        plugins: {'@stylistic': stylistic},
        languageOptions: {
            globals: readonly(['console', 'TextDecoder']),
        },
        linterOptions: {reportUnusedDisableDirectives: 'error'},
        rules: {
            'eqeqeq': 'error',
            'no-else-return': 'error',
            'no-implicit-globals': 'error',
            'no-shadow': 'error',
            'no-throw-literal': 'error',
            'no-unused-vars': ['error', {argsIgnorePattern: '^_', caughtErrors: 'all'}],
            'no-useless-return': 'error',
            'no-var': 'error',
            'prefer-const': 'error',
            'prefer-promise-reject-errors': 'error',
            'require-atomic-updates': 'off',
            '@stylistic/array-bracket-spacing': 'error',
            '@stylistic/arrow-spacing': 'error',
            '@stylistic/brace-style': 'error',
            '@stylistic/comma-dangle': ['error', 'only-multiline'],
            '@stylistic/comma-spacing': 'error',
            '@stylistic/eol-last': 'error',
            '@stylistic/indent': ['error', 4, {SwitchCase: 0, ignoredNodes: ['TemplateLiteral *']}],
            '@stylistic/key-spacing': 'error',
            '@stylistic/keyword-spacing': 'error',
            '@stylistic/lines-between-class-members': ['error', 'always', {exceptAfterSingleLine: true}],
            '@stylistic/max-len': ['error', {code: 120, ignoreStrings: true, ignoreTemplateLiterals: true}],
            '@stylistic/no-extra-semi': 'error',
            '@stylistic/no-multiple-empty-lines': ['error', {max: 1, maxEOF: 0}],
            '@stylistic/no-tabs': 'error',
            '@stylistic/no-trailing-spaces': 'error',
            '@stylistic/operator-linebreak': ['error', 'after', {overrides: {'?': 'before', ':': 'before', '+': 'ignore'}}],
            '@stylistic/quotes': ['error', 'single', {avoidEscape: true, allowTemplateLiterals: 'always'}],
            '@stylistic/semi': 'error',
            '@stylistic/space-before-blocks': 'error',
            '@stylistic/space-in-parens': 'error',
            '@stylistic/space-infix-ops': 'error',
        },
    },
    {
        files: ['tests/**'],
        languageOptions: {globals: readonly(['performance', 'print', 'structuredClone', 'TextEncoder', 'URL'])},
    },
    {
        files: ['eslint.config.js'],
        languageOptions: {sourceType: 'commonjs', globals: readonly(['module', 'require'])},
    },
];
