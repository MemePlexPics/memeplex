import type { TTelegrafContext } from '../types'

export const parseRequiredChannels = (requiredChannels?: string) => [
  ...new Set(
    (requiredChannels ?? '').split(',').flatMap(value => {
      const match = /^(?:@|https?:\/\/t\.me\/)?([a-z][a-z0-9_]{4,31})\/?$/i.exec(value.trim())
      return match ? [`@${match[1].toLowerCase()}`] : []
    }),
  ),
]

export const getChannelSubscription = async (ctx: TTelegrafContext, channel: string) => {
  const botMember = await ctx.telegram.getChatMember(channel, ctx.botInfo.id)
  if (botMember.status !== 'administrator' && botMember.status !== 'creator') return

  const member = await ctx.telegram.getChatMember(channel, ctx.from.id)
  switch (member.status) {
    case 'left':
    case 'kicked':
      return false
    case 'member':
    case 'administrator':
    case 'creator':
      return true
    case 'restricted':
      return member.is_member
  }
}
