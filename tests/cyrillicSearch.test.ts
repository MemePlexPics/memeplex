jest.mock('../constants', () => ({ ELASTIC_INDEX: 'memes', ELASTIC_FUZZINESS: 'AUTO' }))
jest.mock('../services/servers/utils', () => ({
  getMemeResponseEntity: jest.requireActual('../services/servers/utils/getMemeResponseEntity')
    .getMemeResponseEntity,
}))

import type { Client } from '@elastic/elasticsearch'
import { containsCyrillic } from '../utils/containsCyrillic'
import { backfillMemeLanguage } from '../utils/backfillMemeLanguage'
import { getNewDoc } from '../services/ocr/utils/getNewDoc'
import { searchMemes } from '../services/servers/utils/searchMemes'
import { getLatestMemes } from '../services/servers/utils/getLatestMemes'

const languageCases: [string | null | undefined, boolean][] = [
  ['English café 123', false],
  ['Ελληνικά 日本語', false],
  ['Русский', true],
  ['Українська Єє Іі Її Ґґ', true],
  ['Беларуская Ўў', true],
  ['English with русский text', true],
  ['aаa', true],
  ['\u0500', true],
  ['\uA640', true],
  ['\u{1E030}', true],
  ['a'.repeat(40_000) + 'я', true],
  ['a'.repeat(40_000), false],
  ['', false],
  [null, false],
  [undefined, false],
]

const payload = {
  fileName: 'meme.jpg',
  channelName: 'channel',
  messageId: 1,
  photoId: 2,
  date: 100,
}

describe('Cyrillic classification', () => {
  test.each(languageCases.map(([text, expected], index) => ({ index, text, expected })))(
    'detects the complete Unicode script in case $index',
    ({ text, expected }) => {
      expect(containsCyrillic(text)).toBe(expected)
      expect(containsCyrillic(text)).toBe(expected)
    },
  )

  test.each([
    ['English caption', 'Русский OCR', true],
    ['Український caption', 'English OCR', true],
    ['ў', '', true],
    ['a'.repeat(40_000) + '\u{1E030}', 'English OCR', true],
    ['English caption', 'English OCR', false],
    [undefined, '', false],
  ] as const)('classifies the full caption and OCR combination %#', (sourceText, eng, expected) => {
    const document = getNewDoc({ ...payload, sourceText }, { eng })
    expect(document.hasCyrillic).toBe(expected)
    expect(document.eng).toBe(sourceText ? [sourceText, eng].filter(Boolean).join('\n') : eng)
  })
})

const hit = (id: string, timestamp: number) => ({
  _id: id,
  _source: { ...payload, eng: `English meme ${id}`, hasCyrillic: false, timestamp },
})
const searchClient = (hits = [hit('third', 300), hit('fourth', 400)], total = 5) => {
  const search = jest
    .fn()
    .mockResolvedValue({ hits: { hits, total: { value: total, relation: 'eq' } } })
  return { search, client: { search } as unknown as Client }
}

describe('English-only Elasticsearch helper consumers', () => {
  test('filters before scoring, pagination and totals while keeping ranked search and cancellation', async () => {
    const { client, search } = searchClient()
    const controller = new AbortController()
    const response = await searchMemes(client, 'English', 2, 2, controller, true)
    const [request, options] = search.mock.calls[0]
    expect(request.from).toBe(2)
    expect(request.size).toBe(2)
    expect(request.query.bool.filter).toEqual({ term: { hasCyrillic: false } })
    expect(request.query.bool.must_not).toEqual([{ match: { state: 1 } }])
    expect(request.query.bool.minimum_should_match).toBe(1)
    expect(request.query.bool.should).toEqual([
      {
        function_score: {
          query: { match_phrase_prefix: { eng: { query: 'English' } } },
          boost: 100,
          boost_mode: 'sum',
        },
      },
      { function_score: { query: { match: { eng: { query: 'English', fuzziness: 'AUTO' } } } } },
      {
        function_score: {
          query: { match: { eng: { query: 'English' } } },
          boost: 50,
          boost_mode: 'sum',
        },
      },
    ])
    expect(options.signal).toBe(controller.signal)
    expect(response.total).toBe(5)
    expect(response.totalPages).toBe(3)
    expect(response.result.map(meme => meme.id)).toEqual(['third', 'fourth'])
    expect(response.result[0].text.eng).toBe('English meme third')
  })

  test.each([undefined, false])(
    'keeps Telegram and explicit all-language search unfiltered (%s)',
    async englishOnly => {
      const { client, search } = searchClient()
      await searchMemes(client, 'мем', 1, 10, undefined, englishOnly)
      expect(search.mock.calls[0][0].query.bool.filter).toBeUndefined()
    },
  )

  test('combines English-only with channel, time and hidden filters before latest-page boundaries', async () => {
    const { client, search } = searchClient([hit('newer', 400), hit('older', 300)], 7)
    const response = await getLatestMemes(
      client,
      100,
      500,
      2,
      JSON.stringify({ channel: ['Channel'] }),
      true,
    )
    expect(search.mock.calls[0][0]).toEqual({
      index: 'memes',
      size: 2,
      query: {
        bool: {
          must: { terms: { channelName: ['channel'] } },
          must_not: { term: { state: 1 } },
          filter: [
            { range: { timestamp: { gt: '100', lt: '500' } } },
            { term: { hasCyrillic: false } },
          ],
        },
      },
      sort: { timestamp: 'desc' },
    })
    expect(response.from).toBe(300)
    expect(response.to).toBe(400)
    expect(response.total).toBe(7)
    expect(response.totalPages).toBe(4)
    expect(response.result.map(meme => meme.id)).toEqual(['newer', 'older'])
  })

  test('keeps the language constraint when hidden records are requested and polling moves forward', async () => {
    const { client, search } = searchClient()
    await getLatestMemes(client, 100, undefined, 2, JSON.stringify({ not: { state: null } }), true)
    const request = search.mock.calls[0][0]
    expect(request.query.bool.must_not).toBeUndefined()
    expect(request.query.bool.filter).toEqual([
      { range: { timestamp: { gt: '100', lt: undefined } } },
      { term: { hasCyrillic: false } },
    ])
    expect(request.sort).toEqual({ timestamp: 'asc' })
  })

  test.each([undefined, false])(
    'keeps latest Telegram and explicit all-language results unfiltered (%s)',
    async englishOnly => {
      const { client, search } = searchClient([], 0)
      const response = await getLatestMemes(
        client,
        undefined,
        undefined,
        10,
        undefined,
        englishOnly,
      )
      expect(search.mock.calls[0][0].query.bool.filter).toEqual([
        { range: { timestamp: { gt: undefined, lt: undefined } } },
      ])
      expect(response).toEqual({
        result: [],
        from: undefined,
        to: undefined,
        total: 0,
        totalPages: 0,
      })
    },
  )
})

type StoredMeme = { eng?: string | null; hasCyrillic?: boolean; state?: number }
const shards = { total: 1, successful: 1, skipped: 0, failed: 0 }
const migrationClient = (documents: Map<string, StoredMeme>) => {
  let snapshot: [string, StoredMeme][] = []
  let position = 0
  let batchSize = 0
  let scrollNumber = 0
  const nextPage = () => {
    const hits = snapshot.slice(position, position + batchSize).map(([id, source]) => ({
      _index: 'memes',
      _id: id,
      _source: { ...source },
      _seq_no: 3,
      _primary_term: 1,
    }))
    position += hits.length
    return {
      _scroll_id: `scroll-${++scrollNumber}`,
      timed_out: false,
      _shards: shards,
      hits: { total: { value: snapshot.length, relation: 'eq' }, hits },
    }
  }
  const mock = {
    indices: {
      putMapping: jest.fn().mockResolvedValue({ acknowledged: true }),
      refresh: jest.fn().mockResolvedValue({ _shards: shards }),
    },
    search: jest.fn().mockImplementation(async request => {
      expect(request.query).toEqual({ bool: { must_not: { exists: { field: 'hasCyrillic' } } } })
      snapshot = [...documents].filter(([, source]) => source.hasCyrillic === undefined)
      batchSize = request.size
      return nextPage()
    }),
    scroll: jest.fn().mockImplementation(async () => nextPage()),
    bulk: jest.fn().mockImplementation(async ({ operations }) => {
      const items = []
      for (let i = 0; i < operations.length; i += 2) {
        const id = operations[i].update._id
        Object.assign(documents.get(id)!, operations[i + 1].doc)
        items.push({ update: { _id: id, status: 200 } })
      }
      return { errors: false, items }
    }),
    count: jest.fn().mockImplementation(async () => ({
      _shards: shards,
      count: [...documents.values()].filter(source => source.hasCyrillic === undefined).length,
    })),
    clearScroll: jest.fn().mockResolvedValue({ succeeded: true }),
    close: jest.fn().mockResolvedValue(undefined),
  }
  return { mock, client: mock as unknown as Client }
}

describe('bounded, restartable meme language backfill', () => {
  test('classifies all legacy text in bounded batches, preserves fields, and is idempotent', async () => {
    const documents = new Map<string, StoredMeme>([
      ['latin', { eng: 'English', state: 1 }],
      ['mixed', { eng: 'English я' }],
      ['caption', { eng: 'Caption ў\nEnglish OCR' }],
      ['long', { eng: 'a'.repeat(40_000) + '\u{1E030}' }],
      ['empty', { eng: '' }],
      ['missing', {}],
      ['null', { eng: null }],
      ['classified', { eng: 'Русский', hasCyrillic: true }],
      ['classified-latin', { eng: 'English', hasCyrillic: false }],
    ])
    const { client, mock } = migrationClient(documents)
    await expect(backfillMemeLanguage(client, 2)).resolves.toBe(7)
    expect(documents.get('latin')).toEqual({ eng: 'English', state: 1, hasCyrillic: false })
    for (const id of ['mixed', 'caption', 'long', 'classified']) {
      expect(documents.get(id)?.hasCyrillic).toBe(true)
    }
    for (const id of ['empty', 'missing', 'null', 'classified-latin']) {
      expect(documents.get(id)?.hasCyrillic).toBe(false)
    }
    expect(mock.indices.putMapping).toHaveBeenCalledWith({
      index: 'memes',
      properties: { hasCyrillic: { type: 'boolean' } },
    })
    expect(mock.search).toHaveBeenCalledWith(
      expect.objectContaining({
        size: 2,
        _source: ['eng'],
        seq_no_primary_term: true,
        track_total_hits: true,
        allow_partial_search_results: false,
      }),
    )
    expect(mock.bulk.mock.calls.map(([request]) => request.operations.length)).toEqual([4, 4, 4, 2])
    expect(mock.bulk.mock.calls[0][0].operations[0]).toEqual({
      update: { _index: 'memes', _id: 'latin', if_seq_no: 3, if_primary_term: 1 },
    })
    expect(mock.clearScroll).toHaveBeenCalledWith({ scroll_id: 'scroll-5' })
    expect(mock.close).toHaveBeenCalledTimes(1)

    const again = migrationClient(documents)
    await expect(backfillMemeLanguage(again.client, 2)).resolves.toBe(0)
    expect(again.mock.bulk).not.toHaveBeenCalled()
    expect(again.mock.close).toHaveBeenCalledTimes(1)
  })

  test.each(['timeout', 'shard failure', 'early end', 'missing scroll', 'missing source'])(
    'fails visibly and cleans up an incomplete scan: %s',
    async failure => {
      const { client, mock } = migrationClient(new Map([['one', { eng: 'English' }]]))
      const hits = [
        {
          _id: 'one',
          _index: 'memes',
          _seq_no: 3,
          _primary_term: 1,
          _source: failure === 'missing source' ? undefined : { eng: 'English' },
        },
      ]
      const response = {
        _scroll_id: failure === 'missing scroll' ? undefined : 'incomplete-scroll',
        timed_out: failure === 'timeout',
        _shards: { ...shards, failed: failure === 'shard failure' ? 1 : 0 },
        hits: {
          total: { value: 1, relation: 'eq' },
          hits: failure === 'early end' ? [] : hits,
        },
      }
      mock.search.mockResolvedValueOnce(response)
      await expect(backfillMemeLanguage(client)).rejects.toThrow()
      expect(mock.bulk).not.toHaveBeenCalled()
      if (response._scroll_id) {
        expect(mock.clearScroll).toHaveBeenCalledWith({ scroll_id: response._scroll_id })
      }
      expect(mock.close).toHaveBeenCalledTimes(1)
    },
  )

  test('cleans the latest scroll when a later page has shard failures', async () => {
    const { client, mock } = migrationClient(new Map([['one', { eng: 'English' }]]))
    mock.scroll.mockResolvedValueOnce({
      _scroll_id: 'failed-next-page',
      timed_out: false,
      _shards: { ...shards, failed: 1 },
      hits: { total: { value: 1, relation: 'eq' }, hits: [] },
    })
    await expect(backfillMemeLanguage(client)).rejects.toThrow('incomplete')
    expect(mock.clearScroll).toHaveBeenCalledWith({ scroll_id: 'failed-next-page' })
    expect(mock.close).toHaveBeenCalledTimes(1)
  })

  test.each([
    {
      errors: true,
      items: [{ update: { status: 409, error: { type: 'version_conflict_engine_exception' } } }],
    },
    { errors: false, items: [{ update: { status: 500 } }] },
    { errors: false, items: [] },
  ])('rejects failed or incomplete bulk writes %#', async bulk => {
    const { client, mock } = migrationClient(new Map([['one', { eng: 'я' }]]))
    mock.bulk.mockResolvedValueOnce(bulk)
    await expect(backfillMemeLanguage(client)).rejects.toThrow('bulk update failed')
    expect(mock.clearScroll).toHaveBeenCalledWith({ scroll_id: 'scroll-1' })
    expect(mock.close).toHaveBeenCalledTimes(1)
  })

  test('propagates transport failures and closes the client even if scroll cleanup fails', async () => {
    const { client, mock } = migrationClient(new Map([['one', { eng: 'я' }]]))
    mock.bulk.mockRejectedValueOnce(new Error('transport failed'))
    await expect(backfillMemeLanguage(client)).rejects.toThrow('transport failed')
    expect(mock.clearScroll).toHaveBeenCalledTimes(1)
    expect(mock.close).toHaveBeenCalledTimes(1)

    const cleanup = migrationClient(new Map())
    cleanup.mock.clearScroll.mockRejectedValueOnce(new Error('cleanup failed'))
    await expect(backfillMemeLanguage(cleanup.client)).rejects.toThrow('cleanup failed')
    expect(cleanup.mock.close).toHaveBeenCalledTimes(1)
  })

  test('fails rather than declaring success when legacy writers leave unclassified memes', async () => {
    const { client, mock } = migrationClient(new Map())
    mock.count.mockResolvedValueOnce({ _shards: shards, count: 1 })
    await expect(backfillMemeLanguage(client)).rejects.toThrow('remain unclassified')
    expect(mock.close).toHaveBeenCalledTimes(1)
  })

  test('closes the client on mapping failure without attempting a scan', async () => {
    const { client, mock } = migrationClient(new Map())
    mock.indices.putMapping.mockRejectedValueOnce(new Error('mapping failed'))
    await expect(backfillMemeLanguage(client)).rejects.toThrow('mapping failed')
    expect(mock.search).not.toHaveBeenCalled()
    expect(mock.close).toHaveBeenCalledTimes(1)
  })
})
