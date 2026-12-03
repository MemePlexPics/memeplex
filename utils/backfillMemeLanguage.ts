import type { Client } from '@elastic/elasticsearch'
import type { BulkOperationContainer, BulkUpdateAction } from '@elastic/elasticsearch/lib/api/types'
import { ELASTIC_INDEX } from '../constants'
import { containsCyrillic } from './containsCyrillic'

const SCROLL_KEEP_ALIVE = '2m'
const missingClassification = { bool: { must_not: { exists: { field: 'hasCyrillic' } } } }

const assertComplete = (response: { timed_out?: boolean; _shards: { failed: number } }) => {
  if (response.timed_out || response._shards.failed) {
    throw new Error('Elasticsearch returned an incomplete meme language scan')
  }
}

const clearBackfillScroll = async (client: Client, scrollId: string) => {
  const cleared = await client.clearScroll({ scroll_id: scrollId })
  if (!cleared.succeeded) throw new Error('Failed to clear the meme language backfill scroll')
}

// This one-shot migration owns and closes its client, including on failure.
export const backfillMemeLanguage = async (client: Client, batchSize = 500): Promise<number> => {
  let scrollId: string | undefined
  try {
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 10_000) {
      throw new Error('Backfill batch size must be an integer between 1 and 10000')
    }
    const mapping = await client.indices.putMapping({
      index: ELASTIC_INDEX,
      properties: { hasCyrillic: { type: 'boolean' } },
    })
    if (!mapping.acknowledged) throw new Error('Meme language mapping was not acknowledged')
    assertComplete(await client.indices.refresh({ index: ELASTIC_INDEX }))

    let response = await client.search<{ eng?: string | null }>({
      index: ELASTIC_INDEX,
      size: batchSize,
      scroll: SCROLL_KEEP_ALIVE,
      sort: ['_doc'],
      _source: ['eng'],
      seq_no_primary_term: true,
      track_total_hits: true,
      allow_partial_search_results: false,
      query: missingClassification,
    })
    scrollId = response._scroll_id
    assertComplete(response)
    const total = response.hits.total
    if (typeof total !== 'object' || total.relation !== 'eq') {
      throw new Error('Elasticsearch did not return an exact backfill document count')
    }
    let updated = 0
    while (response.hits.hits.length) {
      if (!response._scroll_id) throw new Error('Elasticsearch did not return a backfill scroll ID')
      const operations: (BulkOperationContainer | BulkUpdateAction)[] = []
      for (const hit of response.hits.hits) {
        if (
          !hit._id ||
          !hit._source ||
          hit._seq_no === undefined ||
          hit._primary_term === undefined
        ) {
          throw new Error(
            'Elasticsearch returned a backfill document without source or version metadata',
          )
        }
        const text = hit._source.eng
        if (text != null && typeof text !== 'string') {
          throw new Error(`Meme ${hit._id} has non-text OCR/caption data`)
        }
        operations.push(
          {
            update: {
              _index: hit._index,
              _id: hit._id,
              if_seq_no: hit._seq_no,
              if_primary_term: hit._primary_term,
            },
          },
          { doc: { hasCyrillic: containsCyrillic(text) } },
        )
      }
      const bulk = await client.bulk({ operations })
      const failure = bulk.items.find(
        item => !item.update || item.update.error || item.update.status >= 300,
      )
      if (bulk.errors || failure || bulk.items.length !== response.hits.hits.length) {
        throw new Error(
          `Meme language bulk update failed: ${JSON.stringify(failure ?? bulk.items)}`,
        )
      }
      updated += response.hits.hits.length
      response = await client.scroll<{ eng?: string | null }>({
        scroll_id: scrollId!,
        scroll: SCROLL_KEEP_ALIVE,
      })
      scrollId = response._scroll_id ?? scrollId
      assertComplete(response)
    }
    if (updated !== total.value) {
      throw new Error(
        `Incomplete meme language backfill: updated ${updated} of ${total.value} documents`,
      )
    }
    assertComplete(await client.indices.refresh({ index: ELASTIC_INDEX }))
    const remaining = await client.count({ index: ELASTIC_INDEX, query: missingClassification })
    assertComplete(remaining)
    if (remaining.count) {
      throw new Error(
        `${remaining.count} memes remain unclassified; stop legacy writers and rerun the backfill`,
      )
    }
    return updated
  } finally {
    try {
      if (scrollId) await clearBackfillScroll(client, scrollId)
    } finally {
      await client.close()
    }
  }
}
