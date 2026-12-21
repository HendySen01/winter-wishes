import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exportFiles, snapshot } from './manual-files'

async function run() {
  const { WW_INPUT_MEDIA, WW_ARCHIVE, WW_PUBLIC_KEY_FILE } = process.env
  const source = process.argv[2]
  assert(source === 'production' || source === 'drill')
  assert(WW_INPUT_MEDIA && WW_ARCHIVE && WW_PUBLIC_KEY_FILE)
  assert(!process.stdin.isTTY)
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of process.stdin) {
    size += chunk.length
    assert(size <= 28 * 1024 ** 2)
    chunks.push(chunk)
  }
  const data = snapshot(
    JSON.parse(Buffer.concat(chunks).toString('utf8')),
    source,
  )
  const receipt = await exportFiles(
    data,
    WW_INPUT_MEDIA,
    WW_ARCHIVE,
    await readFile(WW_PUBLIC_KEY_FILE, 'utf8'),
  )
  console.log(JSON.stringify(receipt))
}
run().catch(() => {
  console.error(
    'Export failed. Quarantine incomplete files and retry in a fresh directory.',
  )
  process.exitCode = 1
})
