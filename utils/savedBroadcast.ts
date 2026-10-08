import { open, readFile, realpath, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { validateBroadcast } from './broadcaster'

// Keep one writer for the entire run, including while waiting for admin decisions.
export async function openSavedBroadcast(filename: string, previousLog?: string) {
  const path = await realpath(filename)
  const lockPath = `${path}.lock`
  const lock = await open(lockPath, 'wx', 0o600).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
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
    const broadcast = validateBroadcast(JSON.parse(await readFile(path, 'utf8')))
    if (broadcast.notifiedUserIds === undefined) {
      const notified = new Set<number>()
      const pending = new Set<number>()
      const userIds = new Set(broadcast.recipients.map(user => user.id))
      for (const logPath of new Set([`${path}.jsonl`, ...(previousLog ? [previousLog] : [])])) {
        const contents = await readFile(logPath, 'utf8').catch(error => {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
          throw error
        })
        for (const line of contents.split('\n').filter(line => line.trim())) {
          const record = JSON.parse(line)
          if (record.broadcastId !== broadcast.id || !userIds.has(record.userId)) continue
          if (record.event === 'sent') notified.add(record.userId)
          if (record.event === 'attempt') pending.add(record.userId)
        }
      }
      broadcast.notifiedUserIds = [...notified]
      broadcast.pendingUserIds = [...pending].filter(id => !notified.has(id))
    }
    broadcast.notifiedUserIds ??= []
    broadcast.pendingUserIds ??= []
    broadcast.repeatUserIds ??= []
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
      beforeSend: async (recipient: { id: number }) => {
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
        const code = (error as { response?: { error_code?: number } } | null)?.response?.error_code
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
