// ⑦ npm run download-ffmpeg を実行すると public/ffmpeg/ にファイルをダウンロード
import { mkdir, writeFile } from 'fs/promises'
import { join } from 'path'

const VERSION  = '0.12.6'
const BASE_URL = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${VERSION}/dist/umd`
const OUT_DIR  = join(process.cwd(), 'public', 'ffmpeg')

async function dl(url, filename) {
  console.log(`📥 Downloading ${filename}...`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
  const buf = await res.arrayBuffer()
  await writeFile(join(OUT_DIR, filename), Buffer.from(buf))
  console.log(`✅ ${filename} (${(buf.byteLength / 1024 / 1024).toFixed(1)} MB)`)
}

await mkdir(OUT_DIR, { recursive: true })
await dl(`${BASE_URL}/ffmpeg-core.js`,   'ffmpeg-core.js')
await dl(`${BASE_URL}/ffmpeg-core.wasm`, 'ffmpeg-core.wasm')

console.log('\n🎉 完了! public/ffmpeg/ にファイルを保存しました。')
console.log('次に .env.local に以下を追記してください:')
console.log('  NEXT_PUBLIC_FFMPEG_BASE=/ffmpeg\n')