import {
  BOT_OWNER_ID,
  canRemoveChannel,
  getBotCommandRegistrations,
  parseRemoveChannel,
} from '../services/servers/tg-bots/pics/utils/adminCommands'

it('authorizes only the fixed owner ID in their private chat', () => {
  expect(canRemoveChannel(456037800, 456037800)).toBe(true)
  expect(canRemoveChannel(12345, 12345)).toBe(false)
  expect(canRemoveChannel(12345, BOT_OWNER_ID)).toBe(false)
  expect(canRemoveChannel(BOT_OWNER_ID, 12345)).toBe(false)
  expect(canRemoveChannel(BOT_OWNER_ID, -10012345)).toBe(false)
  expect(canRemoveChannel(undefined, undefined)).toBe(false)
})

it.each(['@channel_name', ' @Mixed_CASE123 \n', '@abcde', '@' + 'a'.repeat(32)])(
  'accepts one channel username: %s',
  payload => {
    expect(parseRemoveChannel(payload)).toBe(payload.trim().slice(1))
  },
)

it.each([
  '',
  '@',
  '@abcd',
  '@' + 'a'.repeat(33),
  'channel_name',
  'https://t.me/channel_name',
  '@channel_name @other_channel',
  '@channel_name\n@other_channel',
  '@channel-name',
  '@channel_name; DROP TABLE channels',
])('rejects malformed or multiple channel arguments: %s', payload => {
  expect(parseRemoveChannel(payload)).toBeUndefined()
})

it.each(['', 'en', 'ru'])(
  'keeps the removal command exclusively in the owner chat scope (%s)',
  language => {
    const translation = {
      command: {
        callCurrentMenu: () => 'Menu',
        getLatest: () => 'Latest',
        suggestChannel: () => 'Suggest',
        help: () => 'Help',
        stats: () => 'Stats',
        removeChannel: () => 'Remove from indexing',
      },
    }
    const registrations = getBotCommandRegistrations(translation, language)
    const [publicMenu, ownerMenu] = registrations
    expect(registrations).toHaveLength(2)
    expect(publicMenu.options).toEqual({ scope: { type: 'default' }, language_code: language })
    expect(publicMenu.commands.map(command => command.command)).toEqual([
      'menu',
      'get_latest',
      'suggest_channel',
      'help',
      'stats',
    ])
    expect(ownerMenu.options).toEqual({
      scope: { type: 'chat', chat_id: BOT_OWNER_ID },
      language_code: language,
    })
    expect(ownerMenu.commands.slice(0, -1)).toEqual(publicMenu.commands)
    expect(ownerMenu.commands.at(-1)).toEqual({
      command: 'remove_channel',
      description: 'Remove from indexing',
    })
    expect(publicMenu.commands.some(command => command.command === 'remove_channel')).toBe(false)
  },
)
