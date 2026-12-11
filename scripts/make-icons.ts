/**
 * Generates the PWA icons without any image dependency: a PNG encoder plus a
 * tiny polygon rasteriser for the zellige octagon of the visual identity.
 *
 * Run with `npm run icons` after changing the brand colours.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

type Rgb = [number, number, number]

const PINE: Rgb = [15, 61, 46]
const SAND: Rgb = [245, 239, 225]
const AMBER: Rgb = [217, 164, 65]

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const length = new Uint8Array(4)
  new DataView(length.buffer).setUint32(0, data.length)
  const body = new Uint8Array(type.length + data.length)
  body.set(new TextEncoder().encode(type), 0)
  body.set(data, type.length)
  const crc = new Uint8Array(4)
  new DataView(crc.buffer).setUint32(0, crc32(body))
  const out = new Uint8Array(4 + body.length + 4)
  out.set(length, 0)
  out.set(body, 4)
  out.set(crc, 4 + body.length)
  return out
}

function encodePng(width: number, height: number, pixels: Uint8Array): Uint8Array {
  const stride = width * 4
  const raw = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = 8 // bit depth
  header[9] = 6 // RGBA
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ]
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const png = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    png.set(part, offset)
    offset += part.length
  }
  return png
}

function regularPolygon(sides: number, radius: number, rotation = 0): [number, number][] {
  const vertices: [number, number][] = []
  for (let index = 0; index < sides; index += 1) {
    const angle = (2 * Math.PI * index) / sides + rotation
    vertices.push([Math.cos(angle) * radius, Math.sin(angle) * radius])
  }
  return vertices
}

function insidePolygon(x: number, y: number, polygon: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i]!
    const [xj, yj] = polygon[j]!
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function render(size: number, options: { maskable: boolean }): Uint8Array {
  const pixels = new Uint8Array(size * size * 4)
  const scale = options.maskable ? 0.62 : 0.9
  // Regular octagon, flat top: the same lattice found in the interface.
  const outerOctagon = regularPolygon(8, 0.62 * scale, Math.PI / 8)
  const innerOctagon = regularPolygon(8, 0.55 * scale, Math.PI / 8)
  const corner = size * 0.18
  const samples = 3
  const sub = 1 / (samples * samples)

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples
          const py = y + (sy + 0.5) / samples
          const dx = (px - size / 2) / (size / 2)
          const dy = (py - size / 2) / (size / 2)
          const radius = Math.hypot(dx, dy)
          let rgb: Rgb = PINE
          let alpha = 1

          if (!options.maskable) {
            const inCornerX = px < corner || px > size - corner
            const inCornerY = py < corner || py > size - corner
            if (inCornerX && inCornerY) {
              const cx = px < corner ? corner : size - corner
              const cy = py < corner ? corner : size - corner
              if (Math.hypot(px - cx, py - cy) > corner) alpha = 0
            }
          }

          const inRing =
            insidePolygon(dx, dy, outerOctagon) && !insidePolygon(dx, dy, innerOctagon)
          if (inRing) rgb = SAND
          if (Math.abs(dx) <= 0.09 * scale && Math.abs(dy) <= 0.09 * scale) rgb = AMBER

          r += rgb[0] * alpha
          g += rgb[1] * alpha
          b += rgb[2] * alpha
          a += alpha
        }
      }
      const index = (y * size + x) * 4
      const coverage = a * sub
      pixels[index] = coverage === 0 ? 0 : Math.round(r / a)
      pixels[index + 1] = coverage === 0 ? 0 : Math.round(g / a)
      pixels[index + 2] = coverage === 0 ? 0 : Math.round(b / a)
      pixels[index + 3] = Math.round(coverage * 255)
    }
  }
  return pixels
}

const directory = fileURLToPath(new URL('../public/icons', import.meta.url))
mkdirSync(directory, { recursive: true })

const targets: { name: string; size: number; maskable: boolean }[] = [
  { name: 'icon-192.png', size: 192, maskable: false },
  { name: 'icon-512.png', size: 512, maskable: false },
  { name: 'maskable-512.png', size: 512, maskable: true },
]

for (const target of targets) {
  const png = encodePng(target.size, target.size, render(target.size, { maskable: target.maskable }))
  writeFileSync(join(directory, target.name), png)
  console.log(`${target.name} — ${png.length} octets`)
}
