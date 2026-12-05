import type { TElasticMemeEntity } from '../../types'
import type { Meme } from '../../../schemas/web'

export const getMemeResponseEntity = (id: string, source: TElasticMemeEntity): Meme => {
  return {
    id,
    fileName: source.fileName,
    channel: source.channelName,
    messageId: source.messageId,
    text: {
      eng: source.eng,
    },
  }
}
