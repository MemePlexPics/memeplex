import { open, readFile, realpath, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { broadcastSchema, broadcastLogSchema } from '../schemas/broadcast'
import { telegramErrorSchema } from '../schemas/backendResponses'
import { parseJson } from '../schemas/json'
import { hasErrorCode } from './hasErrorCode'

// Keep one writer for the entire run, including while waiting for admin decisions.
export async function openSavedBroadcast(filename: string, previousLog?: string) {
  const path = await realpath(filename)
  const lockPath = `${path}.lock`
  const lock = await open(lockPath, 'wx', 0o600).catch(error => {
    if (hasErrorCode(error, 'EEXIST')) {
      throw new Error(
        `Broadcast is already locked. If its previous process has stopped, remove ${lockPath} before resuming.`,
      )
    }
    throw error
  })
  const close = async () => {
    await lock.close()
    await rm(lockPath)
  }
  try {
    await lock.writeFile(`PID: ${process.pid}\n`)
    const broadcast = parseJson(broadcastSchema, await readFile(path, 'utf8'))
    const migrateDeliveries = broadcast.notifiedUserIds === undefined
    const migrateSkips = broadcast.skippedUserIds === undefined
    if (migrateDeliveries || migrateSkips) {
      const notified = new Set<number>()
      const pending = new Set<number>()
      const skipped = new Set<number>()
      const userIds = new Set(broadcast.recipients.map(user => user.id))
      for (const logPath of new Set([`${path}.jsonl`, ...(previousLog ? [previousLog] : [])])) {
        const contents = await readFile(logPath, 'utf8').catch(error => {
          if (hasErrorCode(error, 'ENOENT')) return ''
          throw error
        })
        for (const line of contents.split('\n').filter(line => line.trim())) {
          const record = parseJson(broadcastLogSchema, line)
          if (record.broadcastId !== broadcast.id || !userIds.has(record.userId)) continue
          if (record.event === 'sent') notified.add(record.userId)
          if (record.event === 'attempt') pending.add(record.userId)
          if (record.event === 'skipped') skipped.add(record.userId)
        }
      }
      if (migrateDeliveries) {
        broadcast.notifiedUserIds = [...notified]
        broadcast.pendingUserIds = [...pending].filter(id => !notified.has(id))
      }
      if (migrateSkips) broadcast.skippedUserIds = [...skipped]
    }
    broadcast.notifiedUserIds ??= []
    broadcast.pendingUserIds ??= []
    broadcast.repeatUserIds ??= []
    broadcast.skippedUserIds ??= []
    const save = async () => {
      const temporary = `${path}.${randomUUID()}.tmp`
      try {
        const file = await open(temporary, 'wx', 0o600)
        try {
          await file.writeFile(JSON.stringify(broadcast, null, 2) + '\n')
          await file.sync()
        } finally {
          await file.close()
        }
        await rename(temporary, path)
        const directory = await open(dirname(path), 'r')
        try {
          await directory.sync()
        } finally {
          await directory.close()
        }
      } finally {
        await rm(temporary, { force: true })
      }
    }
    return {
      broadcast,
      save,
      close,
      afterSkip: async (recipient: { id: number }) => {
        if (broadcast.skippedUserIds!.includes(recipient.id)) return
        broadcast.skippedUserIds!.push(recipient.id)
        await save()
      },
      beforeSend: async (recipient: { id: number }) => {
        if (broadcast.skippedUserIds!.includes(recipient.id)) {
          throw new Error(`User ${recipient.id} was permanently skipped for this broadcast`)
        }
        if (
          !broadcast.repeatUserIds!.includes(recipient.id) &&
          (broadcast.notifiedUserIds!.includes(recipient.id) ||
            broadcast.pendingUserIds!.includes(recipient.id))
        ) {
          throw new Error(
            `User ${recipient.id} already received this broadcast or has a pending delivery`,
          )
        }
        if (!broadcast.pendingUserIds!.includes(recipient.id))
          broadcast.pendingUserIds!.push(recipient.id)
        await save()
      },
      afterSend: async (recipient: { id: number }) => {
        if (!broadcast.notifiedUserIds!.includes(recipient.id))
          broadcast.notifiedUserIds!.push(recipient.id)
        broadcast.pendingUserIds = broadcast.pendingUserIds!.filter(id => id !== recipient.id)
        await save()
      },
      afterFailure: async (recipient: { id: number }, error: unknown) => {
        const parsedError = telegramErrorSchema.safeParse(error)
        const code = parsedError.success ? parsedError.data.response.error_code : undefined
        // Explicit client errors mean Telegram rejected the request. A transport
        // failure or server error may follow delivery, so retain the pending claim.
        if (typeof code === 'number' && code >= 400 && code < 500) {
          broadcast.pendingUserIds = broadcast.pendingUserIds!.filter(id => id !== recipient.id)
          await save()
        }
      },
    }
  } catch (error) {
    await close()
    throw error
  }
}
