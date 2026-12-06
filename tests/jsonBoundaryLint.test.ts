import { ESLint } from 'eslint'

const lint = new ESLint({
  useEslintrc: false,
  overrideConfigFile: 'eslint-json.cjs',
})

it.each([
  'const result = JSON.parse(text) as Payload',
  'const result: Payload = JSON.parse(text)',
  "const decode = JSON['parse']; const result = decode(text)",
  'const { parse: decode } = JSON; const result = decode(text)',
  'const result: Payload = globalThis.JSON.parse(text)',
  'const result: Payload = window.JSON.parse(text)',
  'const result: Payload = self.JSON.parse(text)',
  'const result: Payload = global.JSON.parse(text)',
  "const decode = globalThis['JSON']['parse']; const result: Payload = decode(text)",
  'const { parse: decode } = globalThis.JSON; const result: Payload = decode(text)',
  "const { ['parse']: decode } = window['JSON']; const result: Payload = decode(text)",
  'const result = await response.json()',
  "const result = await response['json']()",
  'const decode = response.json; const result = await decode()',
  'const { json: decode } = response; const result = await decode()',
  'const result = data as unknown as Payload',
  'const result = <Payload>data',
])('forbids validation bypass: %s', async code => {
  const [result] = await lint.lintText(code, { filePath: 'services/json-boundary.ts' })
  expect(result.messages.some(message => message.severity === 2)).toBe(true)
  expect(result.messages.every(message => !message.fatal)).toBe(true)
})

it.each([
  'const result = parseJson(schema, text)',
  'const result = await parseJsonResponse(schema, response)',
  'const payload = JSON.stringify(data)',
  'const payload = globalThis.JSON.stringify(data)',
  "const payload = window['JSON']['stringify'](data)",
  'response.json({ result: [] })',
  'winston.format.json()',
  'express.json()',
  'const { json } = winston.format; json()',
  "const values = ['search', 'latest'] as const",
])('allows validated reads and JSON serialization: %s', async code => {
  const [result] = await lint.lintText(code, { filePath: 'services/json-boundary.ts' })
  expect(result.messages).toEqual([])
})
