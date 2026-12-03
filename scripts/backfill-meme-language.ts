#!/usr/bin/env -S npx tsx
import 'dotenv/config'
import { getElasticClient } from '../utils/getElasticClient'
import { backfillMemeLanguage } from '../utils/backfillMemeLanguage'

const main = async () => {
  const updated = await backfillMemeLanguage(await getElasticClient())
  console.log(`Classified ${updated} memes; no unclassified documents remain`)
}

main().catch(error => {
  console.error('Meme language backfill failed:', error)
  process.exitCode = 1
})
