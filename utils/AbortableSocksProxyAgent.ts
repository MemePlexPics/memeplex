import type { CreateAxiosDefaults } from 'axios'
import { lookup } from 'dns'
import { once } from 'events'
import type { ClientRequest } from 'http'
import { isIP, Socket } from 'net'
import { SocksClient } from 'socks'
import { SocksProxyAgent } from 'socks-proxy-agent'
import { connect as connectTls } from 'tls'

export class AbortableSocksProxyAgent extends SocksProxyAgent {
  constructor(
    uri: string,
    options: ConstructorParameters<typeof SocksProxyAgent>[1],
    private readonly signal: CreateAxiosDefaults['signal'],
  ) {
    super(uri, options)
  }

  override async connect(req: ClientRequest, opts: Parameters<SocksProxyAgent['connect']>[1]) {
    const { signal } = this
    if (!signal) return super.connect(req, opts)

    const aborted = new Error('Proxy connection aborted')
    let socket: Socket | undefined
    let rejectLookup: ((error: Error) => void) | undefined
    const abort = () => {
      rejectLookup?.(aborted)
      socket?.destroy(aborted)
    }
    signal.addEventListener?.('abort', abort)
    try {
      if (signal.aborted) throw aborted
      let { host } = opts
      if (!host) throw new Error('No host defined')
      const hostname = host
      if (this.shouldLookup) {
        host = await new Promise<string>((resolve, reject) => {
          rejectLookup = reject
          ;(opts.lookup ?? lookup)(hostname, {}, (error, address) => {
            if (error) reject(error)
            else resolve(typeof address === 'string' ? address : address[0].address)
          })
        })
        rejectLookup = undefined
      }
      if (signal.aborted) throw aborted
      socket = new Socket()
      const connected = once(socket, 'connect')
      socket.connect({ ...this.socketOptions, host: this.proxy.host, port: this.proxy.port })
      await connected
      await SocksClient.createConnection({
        proxy: this.proxy,
        destination: { host, port: Number(opts.port) },
        command: 'connect',
        timeout: this.timeout ?? undefined,
        existing_socket: socket,
      })
      if (signal.aborted) throw aborted
      if (!opts.secureEndpoint) return socket
      const tlsSocket = connectTls({
        ...opts,
        host: undefined,
        port: undefined,
        path: undefined,
        socket,
        servername: opts.servername ?? (isIP(hostname) ? undefined : hostname),
      })
      tlsSocket.once('error', () => socket?.destroy())
      return tlsSocket
    } catch (error) {
      socket?.destroy()
      throw error
    } finally {
      signal.removeEventListener?.('abort', abort)
    }
  }
}
