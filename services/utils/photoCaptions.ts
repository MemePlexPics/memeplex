export function getPublicationCaption(
  withText: boolean,
  storedText: string | null,
  moderationCaption?: string | null,
): string | undefined {
  if (!withText) return undefined
  return moderationCaption === undefined ? storedText ?? undefined : moderationCaption ?? undefined
}

export type HistoryMessage = {
  id: number
  date: number
  message?: string
  grouped_id?: string | number | null
  media?: { photo?: { id?: number } }
  fwd_from?: { from_id?: string | number }
}

export type CaptionedPhoto = { message: HistoryMessage; sourceText?: string }

// Telegram history is newest-first; an album's caption may be on a later page.
export class PhotoCaptionGroups {
  private pending: { message: HistoryMessage; include: boolean }[] = []
  private groupId?: string

  constructor(private readonly withText: boolean) {}

  get hasPendingPhotos(): boolean {
    return this.pending.some(item => item.include && Boolean(item.message.media?.photo?.id))
  }

  push(message: HistoryMessage, include = true): CaptionedPhoto[] {
    if (!this.withText) {
      return include && message.media?.photo?.id ? [{ message }] : []
    }
    const groupId = message.grouped_id == null ? undefined : String(message.grouped_id)
    const photos = this.pending.length && groupId !== this.groupId ? this.flush() : []
    if (groupId !== undefined) {
      this.groupId = groupId
      this.pending.push({ message, include })
    } else if (include && message.media?.photo?.id) {
      photos.push({ message, sourceText: message.message || undefined })
    }
    return photos
  }

  flush(): CaptionedPhoto[] {
    const caption = this.pending.find(item => item.message.message)?.message.message
    const photos = this.pending
      .filter(item => item.include && item.message.media?.photo?.id)
      .map(({ message }) => ({ message, sourceText: message.message || caption }))
    this.pending = []
    this.groupId = undefined
    return photos
  }
}
