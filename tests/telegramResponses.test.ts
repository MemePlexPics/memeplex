import { getTelegramChatInfo } from '../services/servers/utils/getTelegramChatInfo'
import { getTelegramFileInfo } from '../services/servers/utils/getTelegramFileInfo'

afterEach(() => jest.restoreAllMocks())

it.each([
  null,
  { ok: true },
  { ok: true, result: { photo: { small_file_id: 123 } } },
  { ok: false, error_code: '403', description: 'Forbidden' },
])('rejects malformed chat responses before their photo IDs can be reused', async payload => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)))
  await expect(getTelegramChatInfo('channel')).rejects.toThrow()
})

it.each([
  null,
  { ok: true, result: null },
  { ok: true, result: { file_path: ['photos/file.jpg'] } },
])('rejects malformed download metadata instead of treating it as a file path', async payload => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(payload)))
  await expect(getTelegramFileInfo('file-id')).rejects.toThrow()
})

it('preserves Telegram error responses and chats without avatars', async () => {
  const failure = { ok: false, error_code: 400, description: 'Bad Request: chat not found' }
  jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(JSON.stringify(failure)))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, result: { id: 10 } })))
  await expect(getTelegramChatInfo('missing')).resolves.toEqual(failure)
  await expect(getTelegramChatInfo('without-avatar')).resolves.toEqual({ ok: true, result: {} })
})
