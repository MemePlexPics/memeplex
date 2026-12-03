import type { TAmqpImageFileChannelMessage, TMemeEntity } from '../../types'
import { containsCyrillic } from '../../../utils/containsCyrillic'

export const getNewDoc = (
  payload: TAmqpImageFileChannelMessage,
  texts: Record<'eng', string>,
): TMemeEntity => {
  const eng = payload.sourceText
    ? [payload.sourceText, texts.eng].filter(text => text !== '').join('\n')
    : texts.eng
  const doc = {
    timestamp: Math.floor(Date.now() / 1000),
    fileName: payload.fileName,
    channelName: payload.channelName,
    messageId: payload.messageId,
    date: payload.date,
    eng,
    hasCyrillic: containsCyrillic(eng),
  }

  return doc
}
