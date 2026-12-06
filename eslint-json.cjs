module.exports = {
  root: true,
  parser: require.resolve('@typescript-eslint/parser'),
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module', project: null },
  plugins: ['@typescript-eslint', 'drizzle'],
  rules: {
    '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
    'no-restricted-syntax': [
      'error',
      {
        selector: "MemberExpression:matches([object.name='JSON'], [object.property.name='JSON'], [object.property.value='JSON']):matches([property.name='parse'], [property.value='parse'])",
        message: 'Decode JSON with parseJson and a Zod schema.',
      },
      {
        selector: "VariableDeclarator:matches([init.name='JSON'], [init.property.name='JSON'], [init.property.value='JSON']) > ObjectPattern > Property:matches([key.name='parse'], [key.value='parse'])",
        message: 'Decode JSON with parseJson and a Zod schema.',
      },
      {
        selector: "MemberExpression:matches([property.name='json'], [property.value='json']):not([object.name='express']):not([object.property.name='format']):not(CallExpression[arguments.length>0] > MemberExpression.callee)",
        message: 'Decode response bodies with parseJsonResponse and a Zod schema.',
      },
      {
        selector: "ObjectPattern > Property:matches([key.name='json'], [key.value='json']):not(VariableDeclarator[init.object.name='winston'][init.property.name='format'] > ObjectPattern > Property)",
        message: 'Decode response bodies with parseJsonResponse and a Zod schema.',
      },
    ],
  },
  overrides: [
    {
      files: ['schemas/json.ts'],
      rules: { 'no-restricted-syntax': 'off' },
    },
    {
      files: ['tests/**', '**/*.test.ts', '**/*.test.tsx'],
      rules: {
        '@typescript-eslint/consistent-type-assertions': 'off',
        'no-restricted-syntax': 'off',
      },
    },
  ],
}
