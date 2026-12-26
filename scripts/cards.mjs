import { readdir, readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { deflateSync, inflateSync, crc32 } from 'node:zlib'

const colors = ['yellow', 'red', 'blue', 'green', 'black']
const faces = [...'0123456789', 'draw_2', 'reverse', 'skip', 'wild_draw_4', 'wild']
const cards = []
await mkdir('public/cards', { recursive: true })
// Only repack IDAT. Preserve IHDR, pixel depth, scanlines, metadata and all ancillary chunks.
function repack(file) {
  const chunks = [],
    data = []
  for (let i = 8; i < file.length;) {
    const end = i + 12 + file.readUInt32BE(i),
      chunk = file.subarray(i, end)
    if (chunk.toString('ascii', 4, 8) === 'IDAT') {
      if (!data.length) chunks.push(null)
      data.push(chunk.subarray(8, -4))
    } else chunks.push(chunk)
    i = end
  }
  const scanlines = inflateSync(Buffer.concat(data))
  const packed = deflateSync(scanlines, { level: 6 })
  if (!inflateSync(packed).equals(scanlines)) throw Error('Scanline mismatch')
  const idat = Buffer.alloc(12 + packed.length)
  idat.writeUInt32BE(packed.length)
  idat.write('IDAT', 4)
  packed.copy(idat, 8)
  idat.writeUInt32BE(crc32(idat.subarray(4, -4)), idat.length - 4)
  return Buffer.concat([file.subarray(0, 8), ...chunks.map((chunk) => chunk ?? idat)])
}
for (const color of colors)
  for (const face of faces) {
    const folder = face.length === 1 ? 'Numbered' : 'Special'
    const name = (await readdir('Individual/' + folder)).find((f) =>
      new RegExp('^' + color + '_' + face + '[.](png|webp|svg)$', 'i').test(f),
    )
    if (!name) throw Error('Missing art for ' + color + ' ' + face)
    const source = 'Individual/' + folder + '/' + name,
      url = '/cards/' + name
    cards.push({ id: cards.length + 1, color, face, source, url })
    const newer = (await stat('public' + url).catch(() => null))?.mtimeMs >= (await stat(source)).mtimeMs
    if (!newer || process.argv.includes('--verify')) {
      const file = await readFile(source)
      const output = /\.png$/i.test(name) ? repack(file) : file
      await writeFile('public' + url, output)
    }
  }
await writeFile('src/cards.json', JSON.stringify(cards, null, 2) + '\n')
console.log(cards.length, 'assets ready')
