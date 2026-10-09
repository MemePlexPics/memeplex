import 'dotenv/config'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { Input, Telegram } from 'telegraf'
import { asc, count, desc, eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/mysql2'
import { botUsers } from '../db/schema/botUsers'
import { botActions } from '../db/schema/botActions'
import { botInlineActions } from '../db/schema/botInlineActions'
import { getMysqlClient } from '../utils/getMysqlClient'
import {
  selectRecipients,
  remainingRecipients,
  submitBroadcast,
  validateBroadcast,
  validateSelection,
} from '../utils/broadcaster'
import type { Broadcast, Recipient } from '../utils/broadcaster'
import { createInteractiveReview } from '../utils/broadcastInteractive'
import { openSavedBroadcast } from '../utils/savedBroadcast'

const help = `Usage:
  npm run broadcast -- POST.txt [--image PHOTO.jpg] [--test @username | --from N --to N]
  npm run broadcast -- POST.txt [--image PHOTO.jpg] --create BROADCAST.json
  npm run broadcast -- --run BROADCAST.json [--test @username | --from N --to N]
  npm run broadcast -- --run BROADCAST.json --interactive --admin @username [--from N --to N]

Ranges are inclusive, 1-based positions in the saved recipient list (most active first).
Without range flags, sends to everyone still awaiting this saved broadcast.
--create saves the post, image, and recipients without sending.
--log FILE appends attempt/result records to a JSONL file.
--interactive requires --admin @username and reviews recipients through the running bot.
See broadcaster.md for examples and range/re-run behavior.`

async function loadUsers(): Promise<Recipient[]> {
  const client = await getMysqlClient()
  try {
    const db = drizzle(client)
    const inBot = db
      .select({ userId: botActions.userId, total: count().as('in_bot_total') })
      .from(botActions)
      .groupBy(botActions.userId)
      .as('in_bot_activity')
    const inline = db
      .select({ userId: botInlineActions.userId, total: count().as('inline_total') })
      .from(botInlineActions)
      .groupBy(botInlineActions.userId)
      .as('inline_activity')
    const interactions =
      sql<number>`coalesce(${inBot.total}, 0) + coalesce(${inline.total}, 0)`.mapWith(Number)
    return await db
      .select({ id: botUsers.id, user: botUsers.user, interactions })
      .from(botUsers)
      .leftJoin(inBot, eq(botUsers.id, inBot.userId))
      .leftJoin(inline, eq(botUsers.id, inline.userId))
      .orderBy(desc(interactions), asc(botUsers.id))
  } finally {
    await client.end()
  }
}

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      create: { type: 'string' },
      run: { type: 'string' },
      image: { type: 'string' },
      test: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      log: { type: 'string' },
      interactive: { type: 'boolean' },
      admin: { type: 'string' },
    },
  })
  if (values.help) {
    console.log(help)
    return
  }
  validateSelection(values)
  if (values.interactive && !values.admin)
    throw new Error('--interactive requires --admin @username')
  if (values.admin !== undefined && !values.interactive)
    throw new Error('--admin requires --interactive')
  if (values.interactive && (values.test !== undefined || values.create !== undefined)) {
    throw new Error('--interactive cannot be combined with --test or --create')
  }
  if (values.create && values.run) throw new Error('--create and --run cannot be combined')
  if (
    values.run ? positionals.length !== 0 || values.image !== undefined : positionals.length !== 1
  ) {
    throw new Error('Provide one post fixture, or --run BROADCAST.json without a fixture/--image')
  }
  if (
    values.create &&
    [values.test, values.from, values.to, values.log].some(x => x !== undefined)
  ) {
    throw new Error('--create cannot be combined with --test, --from, --to, or --log')
  }
  if (!values.create && !process.env.TELEGRAM_BOT_TOKEN) {
    throw new Error('Set TELEGRAM_BOT_TOKEN in .env or the environment')
  }

  const saved = values.run ? await openSavedBroadcast(values.run, values.log) : undefined
  try {
    let broadcast: Broadcast
    if (saved) {
      broadcast = saved.broadcast
    } else {
      const text = await readFile(positionals[0], 'utf8')
      let image: Broadcast['image']
      if (values.image) {
        image = {
          filename: basename(values.image),
          base64: (await readFile(values.image)).toString('base64'),
        }
      }
      broadcast = validateBroadcast({
        version: 1,
        id: randomUUID(),
        text,
        image,
        recipients: [],
        notifiedUserIds: [],
        pendingUserIds: [],
        repeatUserIds: [],
        skippedUserIds: [],
      })
      broadcast.recipients = await loadUsers()
      broadcast = validateBroadcast(broadcast)
    }
    console.log(`Total users: ${broadcast.recipients.length}`)
    if (values.create) {
      await writeFile(values.create, JSON.stringify(broadcast, null, 2) + '\n', {
        flag: 'wx',
        mode: 0o600,
      })
      console.log(`Created broadcast ${broadcast.id}: ${resolve(values.create)}`)
      return
    }

    const admin = values.interactive
      ? selectRecipients(broadcast.recipients, { test: values.admin })[0]
      : undefined
    const selected = selectRecipients(broadcast.recipients, values).filter(
      user => user.id !== admin?.id,
    )
    if (saved) {
      const repeatId = admin?.id ?? (values.test ? selected[0]?.id : undefined)
      if (repeatId !== undefined && !broadcast.repeatUserIds!.includes(repeatId)) {
        broadcast.repeatUserIds!.push(repeatId)
      }
      await saved.save()
    }
    const recipients = remainingRecipients(broadcast, selected)
    console.log(`Previously notified, pending, or skipped: ${selected.length - recipients.length}`)
    console.log(`Selected users: ${recipients.length}`)
    const logPath = resolve(
      values.log ?? (values.run ? `${values.run}.jsonl` : `logs/broadcast-${broadcast.id}.jsonl`),
    )
    if (values.run && logPath === resolve(values.run))
      throw new Error('--log must differ from the broadcast file')
    if (positionals[0] && logPath === resolve(positionals[0]))
      throw new Error('--log must differ from the post fixture')
    if (values.image && logPath === resolve(values.image))
      throw new Error('--log must differ from the image')
    await mkdir(dirname(logPath), { recursive: true })
    await appendFile(logPath, '', { mode: 0o600 })
    console.log(`Log: ${logPath}`)
    const telegram = new Telegram(process.env.TELEGRAM_BOT_TOKEN!)
    const runId = randomUUID()
    const controller = new AbortController()
    const stoppable = Boolean(admin || saved)
    const stop = () => controller.abort(new Error('Broadcast stopped'))
    if (admin) {
      console.log(
        `Interactive admin: ${admin.user} (${admin.id}); waiting for Send/Skip in the bot`,
      )
    }
    if (stoppable) {
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
    }
    try {
      const result = await submitBroadcast(broadcast, recipients, {
        beforeSend: saved?.beforeSend,
        afterSend: saved?.afterSend,
        afterFailure: saved?.afterFailure,
        afterSkip: saved?.afterSkip,
        ...(admin
          ? createInteractiveReview(telegram, admin, controller.signal, saved?.afterSkip)
          : {}),
        send: async recipient => {
          if (stoppable) controller.signal.throwIfAborted()
          if (broadcast.image) {
            return await telegram.sendPhoto(
              recipient.id,
              Input.fromBuffer(
                Buffer.from(broadcast.image.base64, 'base64'),
                broadcast.image.filename,
              ),
              { caption: broadcast.text },
            )
          }
          return await telegram.sendMessage(recipient.id, broadcast.text)
        },
        log: async record => {
          const line = JSON.stringify({
            timestamp: new Date().toISOString(),
            broadcastId: broadcast.id,
            runId,
            ...record,
          })
          await appendFile(logPath, line + '\n', { mode: 0o600 })
          console.log(line)
        },
        sleep: ms => delay(ms, undefined, stoppable ? { signal: controller.signal } : undefined),
      })
      console.log(
        `Complete: ${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped, ${result.attempts} submission attempts`,
      )
      if (result.failed) process.exitCode = 1
      if (admin)
        await telegram.sendMessage(
          admin.id,
          `Broadcast complete: ${result.sent} sent, ${result.failed} failed, ${result.skipped} skipped.`,
        )
    } finally {
      if (stoppable) {
        process.removeListener('SIGINT', stop)
        process.removeListener('SIGTERM', stop)
      }
    }
  } finally {
    await saved?.close()
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
