import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import sharp from 'sharp'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outPath = path.join(
  repoRoot,
  'public',
  'uploads',
  'Badges',
  'AI 101 Foundations of Artificial Intelligence by DAP.png',
)

/** Shield fill, gold border/ribbon, accent lines — not gray drop shadow. */
function isCoreShieldPixel(r, g, b, a) {
  if (a < 16) return false
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const sat = max === 0 ? 0 : (max - min) / max
  if (lum > 0.992) return false
  if (lum > 0.35 && lum < 0.93 && sat < 0.12) return false
  if (b > 48 && b > r + 12 && b > g - 8) return true
  if (r > 128 && g > 100 && b < 150 && sat > 0.18) return true
  if (r > 165 && b > 70 && g < 135 && sat > 0.2) return true
  return sat > 0.22 && lum < 0.92
}

async function renderCompletionPage() {
  const pdf =
    'C:\\Users\\Administrator\\OneDrive\\Desktop\\KYLE CERTIFICATES\\AI101_ AI 101 Completion Results (Pass) _ Linang.pdf'
  const data = new Uint8Array(await fs.readFile(pdf))
  const doc = await getDocument({ data, useSystemFonts: true }).promise
  const page = await doc.getPage(1)
  const scale = 4
  const viewport = page.getViewport({ scale })
  const canvas = createCanvas(viewport.width, viewport.height)
  const ctx = canvas.getContext('2d')
  await page.render({ canvasContext: ctx, viewport }).promise
  return canvas.toBuffer('image/png')
}

/** Centroid + square bounds from shield pixels only (ignores side drop shadow). */
async function findSquareShieldCrop(pngBuffer, { region = 'page' } = {}) {
  const meta = await sharp(pngBuffer).metadata()
  const { data, info } = await sharp(pngBuffer)
    .resize({ width: 1000, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const w = info.width
  const h = info.height
  const x0 = region === 'page' ? Math.floor(w * 0.22) : 0
  const x1 = region === 'page' ? Math.floor(w * 0.78) : w
  const y0 = region === 'page' ? Math.floor(h * 0.3) : 0
  const y1 = region === 'page' ? Math.floor(h * 0.6) : h

  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  let count = 0

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * w + x) * 4
      if (isCoreShieldPixel(data[i], data[i + 1], data[i + 2], data[i + 3])) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        count++
      }
    }
  }

  if (count === 0) throw new Error('Shield not found in PDF page')

  const scaleX = meta.width / w
  const scaleY = meta.height / h

  const contentW = (maxX - minX + 1) * scaleX
  const contentH = (maxY - minY + 1) * scaleY
  const pad = Math.max(contentW, contentH) * 0.09

  const cx = ((minX + maxX) / 2) * scaleX
  const cy = ((minY + maxY) / 2) * scaleY
  const side = Math.max(contentW, contentH) + pad * 2

  return {
    left: Math.max(0, Math.round(cx - side / 2)),
    top: Math.max(0, Math.round(cy - side / 2)),
    width: Math.min(meta.width, Math.round(side)),
    height: Math.min(meta.height, Math.round(side)),
  }
}

async function main() {
  const full = await renderCompletionPage()
  const box = await findSquareShieldCrop(full)

  await sharp(full)
    .extract(box)
    .resize(360, 360, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .png({ compressionLevel: 9 })
    .toFile(outPath)

  console.log('crop', box, '→', outPath)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})