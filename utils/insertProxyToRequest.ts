import type { CreateAxiosDefaults } from 'axios'
import { AbortableSocksProxyAgent } from './AbortableSocksProxyAgent'

export const insertProxyToRequest = (
  request: CreateAxiosDefaults,
  protocol: string,
  host: string,
  port: number,
) => {
  if (protocol === 'http') {
    request.proxy = {
      host,
      port,
      protocol: 'http',
    }
  } else {
    request.httpAgent = new AbortableSocksProxyAgent(
      `${protocol}://${host}:${port}`,
      { timeout: request.timeout },
      request.signal,
    )
    request.httpsAgent = request.httpAgent
  }
}
