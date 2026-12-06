const hasUsernamePrefix = (value: string): value is `@${string}` => value.startsWith('@')

export const toBotUsername = (username: string): `@${string}` => {
  const trimmed = username.trim()
  return hasUsernamePrefix(trimmed) ? trimmed : `@${trimmed}`
}
