import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import sharp from 'sharp'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const uploads = path.join(repoRoot, 'public', 'uploads')

const BADGE_NAME = 'AI 101 Foundations of Artificial Intelligence by DAP.png'
const CERT_NAME = 'AI 101 Foundation of Artificial Intelligence by Development Academy of the Philippines.png'

async function renderPdfPage(pdfPath, scale) {
  const data = new Uint8Array(await fs.readFile(pdfPath))
  const doc = await getDocument({ data, useSystemFonts: true }).promise
  const page = await doc.getPage(1)
  const viewport = page.getViewport({ scale })
  const canvas = createCanvas(viewport.width, viewport.height)
  const ctx = canvas.getContext('2d')
  await page.render({ canvasContext: ctx, viewport }).promise
  return canvas.toBuffer('image/png')
}

/** Find bounding box of non-background ink on a downscaled page. */
async function findContentBox(
  pngBuffer,
  { xPad = 0.12, xEnd = 1 - 0.12, yPad = 0.08, yEnd = 1 - 0.08 } = {},
) {
  const meta = await sharp(pngBuffer).metadata()
  const probe = await sharp(pngBuffer)
    .resize({ width: 800, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const { data, info } = probe
  const w = info.width
  const h = info.height
  const xMin = Math.floor(w * xPad)
  const xMax = Math.floor(w * xEnd)
  const yMin = Math.floor(h * yPad)
  const yMax = Math.floor(h * yEnd)

  let minX = w
  let minY = h
  let maxX = 0
  let maxY = 0
  let found = false

  for (let y = yMin; y < yMax; y++) {
    for (let x = xMin; x < xMax; x++) {
      const i = (y * w + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const a = data[i + 3]
      if (a < 20) continue
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      if (lum < 235) {
        found = true
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }

  if (!found) throw new Error('Could not detect content bounds')

  const scaleX = meta.width / w
  const scaleY = meta.height / h
  const pad = Math.round(12 * Math.max(scaleX, scaleY))

  return {
    left: Math.max(0, Math.floor(minX * scaleX) - pad),
    top: Math.max(0, Math.floor(minY * scaleY) - pad),
    width: Math.min(meta.width, Math.ceil((maxX - minX + 1) * scaleX) + pad * 2),
    height: Math.min(meta.height, Math.ceil((maxY - minY + 1) * scaleY) + pad * 2),
  }
}

async function main() {
  const completionPdf =
    'C:\\Users\\Administrator\\OneDrive\\Desktop\\KYLE CERTIFICATES\\AI101_ AI 101 Completion Results (Pass) _ Linang.pdf'
  const certPdf =
    'C:\\Users\\Administrator\\OneDrive\\Desktop\\KYLE CERTIFICATES\\AI 101_ Foundations of Artificial Intelligence - ALVARO.pdf'

  const completionPng = await renderPdfPage(completionPdf, 3)
  const certPng = await renderPdfPage(certPdf, 3)

  const badgeBox = await findContentBox(completionPng, {
    xPad: 0.28,
    xEnd: 0.72,
    yPad: 0.36,
    yEnd: 0.6,
  })
  const certBox = await findContentBox(certPng, { xPad: 0.06, xEnd: 0.94, yPad: 0.04, yEnd: 0.96 })

  await fs.mkdir(path.join(uploads, 'Badges'), { recursive: true })
  await fs.mkdir(path.join(uploads, 'Certificates'), { recursive: true })

  const badgeOut = path.join(uploads, 'Badges', BADGE_NAME)
  const certOut = path.join(uploads, 'Certificates', CERT_NAME)

  await sharp(completionPng).extract(badgeBox).png({ compressionLevel: 9 }).toFile(badgeOut)
  await sharp(certPng).extract(certBox).png({ compressionLevel: 9 }).toFile(certOut)

  console.log('Badge box', badgeBox, '→', badgeOut)
  console.log('Cert box', certBox, '→', certOut)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})