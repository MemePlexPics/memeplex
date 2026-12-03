import process from 'process'
import { getElasticClient } from '../utils/getElasticClient'
import { generateSitemaps } from '../utils/sitemap'

const main = async () => {
  const domain = process.env.MEMEPLEX_WEBSITE_DOMAIN
  if (!domain) throw new Error('MEMEPLEX_WEBSITE_DOMAIN is required')
  const client = await getElasticClient()
  try {
    await generateSitemaps(client, {
      publicPath: './frontend/src/public',
      domain,
      // Opt in to repairing historical files written by the old, truncated generator.
      rebuild: process.argv.includes('--rebuild'),
    })
    console.log('Sitemaps generated successfully.')
  } finally {
    await client.close()
  }
}

main().catch(error => {
  console.error('Sitemap generation failed:', error)
  process.exitCode = 1
})
