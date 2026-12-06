jest.mock('../constants', () => ({
  PROXY_TEST_TIMEOUT: 500,
  PROXY_TESTING_FILE: 'http://127.0.0.1/probe',
}))
jest.mock('../utils', () => ({
  insertProxyToRequest: jest.requireActual('../utils/insertProxyToRequest').insertProxyToRequest,
}))

import axios, { CreateAxiosDefaults } from 'axios'
import dns from 'dns'
import { once } from 'events'
import { createServer as createHttpServer } from 'http'
import { createServer as createTcpServer, Server, Socket } from 'net'
import type { LookupFunction } from 'net'
import { performance } from 'perf_hooks'
import { promisify } from 'util'
import type { Logger } from 'winston'
import * as constants from '../constants'
import { checkProxyAnonimity } from '../utils/checkProxyAnonimity'
import { getProxySpeed } from '../utils/getProxySpeed'
import { insertProxyToRequest } from '../utils/insertProxyToRequest'

const servers: Server[] = []
const sockets = new Set<Socket>()
const timers = new Set<NodeJS.Timeout>()
const logger = { verbose: jest.fn() } as unknown as Logger

async function listen(server: Server) {
  servers.push(server)
  server.on('connection', socket => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address')
  return address.port
}

function later(callback: () => void, delay: number) {
  const timer = setTimeout(() => {
    timers.delete(timer)
    callback()
  }, delay)
  timers.add(timer)
}

const checks = [
  {
    name: 'speed',
    run: (protocol: string, port: number) => getProxySpeed('127.0.0.1', port, protocol, 1, logger),
    failure: undefined,
  },
  {
    name: 'anonymity',
    run: (protocol: string, port: number) => checkProxyAnonimity('192.0.2.1', protocol, '127.0.0.1', port),
    failure: null,
  },
]

beforeEach(() => {
  jest.replaceProperty(process, 'env', { ...process.env, NO_PROXY: '*', no_proxy: '*' })
})

afterEach(async () => {
  for (const timer of timers) clearTimeout(timer)
  timers.clear()
  for (const socket of sockets) socket.destroy()
  await Promise.all(servers.splice(0).map(server => promisify(server.close).call(server)))
  sockets.clear()
  jest.restoreAllMocks()
})

it('fails and closes a SOCKS connection whose handshake never completes', async () => {
  const server = createTcpServer(socket => socket.resume())
  const port = await listen(server)
  const connected = once(server, 'connection')
  const result = getProxySpeed('127.0.0.1', port, 'socks5h', 1, logger)
  const [socket] = await connected as [Socket]
  const closed = once(socket, 'close')

  await expect(result).resolves.toBeUndefined()
  await closed
  expect(socket.destroyed).toBe(true)
}, 5_000)

it.each(checks)('$name cancels and closes an HTTP request receiving no response', async check => {
  const server = createHttpServer()
  const port = await listen(server)
  const received = once(server, 'request')
  const result = check.run('http', port)
  const [request] = await received
  const closed = once(request.socket, 'close')

  await expect(result).resolves.toBe(check.failure)
  await closed
}, 5_000)

it.each(checks.flatMap(check =>
  ['socks4', 'socks5'].map(protocol => ({ ...check, protocol })),
))('$name does not connect through $protocol when DNS completes after the deadline', async check => {
  const port = await listen(createTcpServer(socket => socket.resume()))
  const connect = jest.spyOn(Socket.prototype, 'connect')
  let finishLookup!: () => void
  const lookupStarted = new Promise<void>(resolve => {
    const heldLookup: LookupFunction = (_hostname, _options, callback) => {
      finishLookup = () => callback(null, '127.0.0.1', 4)
      resolve()
    }
    jest.spyOn(dns, 'lookup').mockImplementation(heldLookup as typeof dns.lookup)
  })

  const result = check.run(check.protocol, port)
  await lookupStarted
  await expect(result).resolves.toBe(check.failure)
  finishLookup()
  await new Promise(resolve => setImmediate(resolve))

  expect(connect).not.toHaveBeenCalled()
}, 5_000)

it.each(['socks4', 'socks5'])('cancels an in-progress %s handshake immediately', async protocol => {
  const server = createTcpServer()
  const port = await listen(server)
  const controller = new AbortController()
  const request: CreateAxiosDefaults = { timeout: 10_000, signal: controller.signal }
  insertProxyToRequest(request, protocol, '127.0.0.1', port)
  const connected = once(server, 'connection')
  const failed = expect(axios.create(request).get(constants.PROXY_TESTING_FILE))
    .rejects.toMatchObject({ code: 'ERR_CANCELED' })
  const [socket] = await connected as [Socket]
  await once(socket, 'data')
  const closed = once(socket, 'close')

  controller.abort()
  await failed
  await closed
  expect(socket.destroyed).toBe(true)
}, 5_000)

it('closes a SOCKS tunnel when the TLS handshake exceeds the deadline', async () => {
  let firstTlsByte: number | undefined
  const server = createTcpServer(socket => {
    socket.once('data', () => {
      socket.once('data', () => {
        socket.once('data', data => {
          firstTlsByte = data[0]
        })
        socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 80]))
      })
      socket.write(Buffer.from([5, 0]))
    })
  })
  const port = await listen(server)
  const connected = once(server, 'connection')
  const result = checkProxyAnonimity('192.0.2.1', 'socks5h', '127.0.0.1', port)
  const [socket] = await connected as [Socket]
  const closed = once(socket, 'close')

  await expect(result).resolves.toBeNull()
  await closed
  expect(firstTlsByte).toBe(22)
}, 5_000)

it('gives every speed request a full deadline even when their combined duration exceeds it', async () => {
  let requests = 0
  const server = createHttpServer((_request, response) => {
    requests++
    later(() => response.end('ok'), 150)
  })
  const port = await listen(server)
  const started = performance.now()

  await expect(getProxySpeed('127.0.0.1', port, 'http', 5, logger)).resolves.toEqual(expect.any(Number))
  expect(requests).toBe(5)
  expect(performance.now() - started).toBeGreaterThan(constants.PROXY_TEST_TIMEOUT)
}, 5_000)

it.each([
  { timeout: undefined, withSignal: true },
  { timeout: 0, withSignal: true },
  { timeout: undefined, withSignal: false },
])('allows a delayed SOCKS handshake with $timeout timeout and signal=$withSignal', async ({ timeout, withSignal }) => {
  const server = createTcpServer(socket => {
    socket.once('data', () => {
      later(() => {
        socket.once('data', () => {
          socket.once('data', () => {
            socket.end('HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok')
          })
          socket.write(Buffer.from([5, 0, 0, 1, 127, 0, 0, 1, 0, 80]))
        })
        socket.write(Buffer.from([5, 0]))
      }, constants.PROXY_TEST_TIMEOUT + 100)
    })
  })
  const port = await listen(server)
  const request: CreateAxiosDefaults = {
    timeout,
    signal: withSignal ? AbortSignal.timeout(4_000) : undefined,
  }
  insertProxyToRequest(request, 'socks5h', '127.0.0.1', port)

  const response = await axios.create(request).get(constants.PROXY_TESTING_FILE)

  expect(response.data).toBe('ok')
}, 5_000)
