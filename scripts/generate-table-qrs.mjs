/**
 * Generates print-ready QR PNGs for tables 1–30 + front-desk takeaway.
 * Each QR opens the live menu with that service context locked in.
 *
 * Run: npm run generate:table-qrs
 * Optional: npm run generate:table-qrs -- 40   (tables 1…40)
 */
import QRCode from 'qrcode'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { menuSiteUrl } from './print-qr-config.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')
const outDir = join(root, 'public', 'print-qr', 'tables')

const argCount = Number.parseInt(process.argv[2] || '', 10)
const TABLE_COUNT = Number.isFinite(argCount) && argCount > 0 ? Math.min(argCount, 99) : 30
const SIZE = 2048

const qrOptions = {
  width: SIZE,
  margin: 3,
  errorCorrectionLevel: 'H',
  color: { dark: '#0f172a', light: '#FFFFFF' },
  type: 'png',
}

function normalizeMenuUrl(url) {
  const u = String(url).trim().replace(/\/$/, '')
  if (!u.startsWith('http://') && !u.startsWith('https://')) {
    throw new Error(`menuSiteUrl must start with https:// (got: ${url})`)
  }
  return u
}

function tableUrl(base, n) {
  return `${base}/t/${n}`
}

async function main() {
  const base = normalizeMenuUrl(menuSiteUrl)
  await mkdir(outDir, { recursive: true })

  const manifest = []

  for (let n = 1; n <= TABLE_COUNT; n++) {
    const url = tableUrl(base, n)
    const fileName = `table-${String(n).padStart(2, '0')}.png`
    const path = join(outDir, fileName)
    const buffer = await QRCode.toBuffer(url, qrOptions)
    await writeFile(path, buffer)
    manifest.push({ table: n, url, file: `print-qr/tables/${fileName}` })
    console.log(`Table ${n} → ${url}`)
  }

  const takeawayUrl = `${base}/t/takeaway`
  const takeawayFile = 'takeaway.png'
  await writeFile(join(outDir, takeawayFile), await QRCode.toBuffer(takeawayUrl, qrOptions))
  manifest.push({ table: null, type: 'takeaway', url: takeawayUrl, file: `print-qr/tables/${takeawayFile}` })
  console.log(`Takeaway → ${takeawayUrl}`)

  await writeFile(
    join(outDir, 'manifest.json'),
    JSON.stringify(
      { base, generatedAt: new Date().toISOString(), tables: manifest, takeaway: takeawayUrl },
      null,
      2
    )
  )

  console.log(`\nWrote ${TABLE_COUNT} table QRs + takeaway QR to ${outDir}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
