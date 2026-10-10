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
  '@channel_name @other_channel',
  '@channel_name\n@other_channel',
  '@channel-name',
  '@channel_name; DROP TABLE channels',
])('rejects malformed or multiple channel arguments: %s', payload => {
  expect(parseRemoveChannel(payload)).toBeUndefined()
})

it.each([
  'https://t.me/channel_name',
  'http://t.me/channel_name/',
  't.me/channel_name',
  'www.t.me/channel_name',
  'https://telegram.me/channel_name',
  'telegram.me/channel_name/',
  'https://www.t.me/channel_name',
  'https://t.me/channel_name/123',
  'https://t.me/channel_name/123?single',
  'https://t.me/s/channel_name',
  'https://t.me/s/channel_name/123/',
  'https://t.me/s/channel_name?before=100',
  ' https://T.ME/channel_name/#posts \n',
])('extracts the channel from a public Telegram link: %s', payload => {
  expect(parseRemoveChannel(payload)).toBe('channel_name')
})

it.each([
  'https://t.me.evil.com/channel_name',
  'https://example.com/channel_name',
  'https://t.me@evil.com/channel_name',
  'https://user:password@t.me/channel_name',
  'https://t.me:444/channel_name',
  'ftp://t.me/channel_name',
  'https://t.me/+abcdef12345',
  'https://t.me/joinchat/abcdef12345',
  'https://t.me/c/123456/789',
  'https://t.me/channel_name/123/456',
  'https://t.me/channel-name',
  'https://t.me/abcd',
  'https://t.me/channel_name https://t.me/other_channel',
  'https://t.me/channel_name\n@other_channel',
])('rejects non-channel or unsafe links: %s', payload => {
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
