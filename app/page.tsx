'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { Film, Mic, ChevronRight } from 'lucide-react'
import UploadZone from '@/components/UploadZone'
import QueueStatus, { type ProcessStep } from '@/components/QueueStatus'
import ResultCards from '@/components/ResultCards'
import {
  diarize, mergeWithDiarization,
  type WordStamp, type Segment, type DiarSegment,
} from '@/lib/diarize'

const CHUNK_SEC   = 600
const TARGET_KBPS = 32
const SS_JOB_ID   = 'maiei_jobId'    // ⑤
const SS_FILENAME = 'maiei_filename' // ⑤

export default function MainPage() {
  const [step,       setStep]       = useState<ProcessStep>('idle')
  const [filename,   setFilename]   = useState('')
  const [progress,   setProgress]   = useState(0)
  const [chunkInfo,  setChunkInfo]  = useState<{ done: number; total: number } | undefined>()
  const [queuePos,   setQueuePos]   = useState<number | undefined>()
  const [estWait,    setEstWait]    = useState<number | undefined>()
  const [segments,   setSegments]   = useState<Segment[]>([])
  const [errorMsg,   setErrorMsg]   = useState('')
  const [showResume, setShowResume] = useState(false)

  const jobIdRef     = useRef('')
  const cancelledRef = useRef(false)
  const pollRef      = useRef<ReturnType<typeof setInterval> | null>(null)
  const audioBufRef  = useRef<AudioBuffer | null>(null)

  // ⑤ 起動時: sessionStorage から前回ジョブを復元
  useEffect(() => {
    const savedId   = sessionStorage.getItem(SS_JOB_ID)
    const savedName = sessionStorage.getItem(SS_FILENAME)
    if (savedId && savedName) {
      jobIdRef.current = savedId
      setFilename(savedName)
      setShowResume(true)
    }
  }, [])

  function clearSession() {
    sessionStorage.removeItem(SS_JOB_ID)
    sessionStorage.removeItem(SS_FILENAME)
  }

  function reset() {
    if (pollRef.current) clearInterval(pollRef.current)
    cancelledRef.current = false
    setStep('idle'); setProgress(0); setFilename('')
    setChunkInfo(undefined); setQueuePos(undefined); setEstWait(undefined)
    setSegments([]); setErrorMsg(''); setShowResume(false)
    jobIdRef.current = ''
    audioBufRef.current = null
    clearSession()
  }

  // ⑥ キャンセル: interval 解放 + Redis ロック解放
  function handleCancel() {
    cancelledRef.current = true
    if (pollRef.current) clearInterval(pollRef.current)
    const jobId = jobIdRef.current
    if (jobId) {
      fetch('/api/queue/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId }),
      }).catch(() => {})
    }
    reset()
  }

  function fail(msg: string) {
    if (pollRef.current) clearInterval(pollRef.current)
    setErrorMsg(msg); setStep('error')
    clearSession()
  }

  // ffmpeg.wasm 変換 — ⑦ NEXT_PUBLIC_FFMPEG_BASE でローカル優先
  async function convertAudio(file: File): Promise<Uint8Array> {
    const { FFmpeg }               = await import('@ffmpeg/ffmpeg')
    const { fetchFile, toBlobURL } = await import('@ffmpeg/util')
    const ffmpeg = new FFmpeg()
    const base   = process.env.NEXT_PUBLIC_FFMPEG_BASE
      ?? 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/umd'
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`,   'text/javascript'),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm'),
    })
    const inExt = file.name.split('.').pop()?.toLowerCase() ?? 'mp4'
    await ffmpeg.writeFile(`input.${inExt}`, await fetchFile(file))
    await ffmpeg.exec([
      '-i', `input.${inExt}`, '-vn',
      '-acodec', 'libmp3lame', '-ar', '16000', '-ac', '1',
      '-b:a', `${TARGET_KBPS}k`, 'output.mp3',
    ])
    return ffmpeg.readFile('output.mp3') as Promise<Uint8Array>
  }

  function splitChunks(data: Uint8Array): Uint8Array[] {
    const bpc = Math.floor((TARGET_KBPS * 1000 / 8) * CHUNK_SEC)
    const out: Uint8Array[] = []
    for (let o = 0; o < data.length; o += bpc) out.push(data.slice(o, o + bpc))
    return out.length > 0 ? out : [data]
  }

  // ① 修正: waitForTurn — すべての reject パスで clearInterval
  async function waitForTurn(jobId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      pollRef.current = setInterval(async () => {
        if (cancelledRef.current) {
          clearInterval(pollRef.current!)   // ① リーク修正
          reject(new Error('cancelled'))
          return
        }
        try {
          const res  = await fetch(`/api/queue/status?jobId=${jobId}`)
          const info = await res.json() as {
            position: number; estimatedWait: number; canStart: boolean
          }
          if (info.position === -1) {
            clearInterval(pollRef.current!) // ① リーク修正
            reject(new Error('ジョブがキューから消えました'))
            return
          }
          setQueuePos(info.position)
          setEstWait(info.estimatedWait)
          if (info.canStart) {
            clearInterval(pollRef.current!) // ① リーク修正
            resolve()
          }
        } catch (e) {
          clearInterval(pollRef.current!)   // ① リーク修正
          reject(e)
        }
      }, 3000)
    })
  }

  // ② 修正: 423 Locked → 指数バックオフでリトライ
  async function transcribeChunk(
    chunk: Uint8Array, jobId: string,
    offsetSec: number, isLastChunk: boolean,
    retries = 5,
  ): Promise<WordStamp[]> {
    for (let attempt = 0; attempt < retries; attempt++) {
      if (cancelledRef.current) throw new Error('cancelled')
      const form = new FormData()
      form.append('audio',         new Blob([chunk], { type: 'audio/mpeg' }))
      form.append('jobId',         jobId)
      form.append('offsetSeconds', String(offsetSec))
      form.append('isLastChunk',   String(isLastChunk))

      const res = await fetch('/api/transcribe', { method: 'POST', body: form })

      if (res.status === 423) {
        // ② 423 はリトライ（指数バックオフ: 3s, 4.5s, 6.75s, ...）
        await new Promise(r => setTimeout(r, 3000 * Math.pow(1.5, attempt)))
        continue
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: res.statusText }))
        throw new Error(body.error ?? res.statusText)
      }
      return (await res.json()).words as WordStamp[]
    }
    throw new Error('ロック取得リトライ上限に達しました')
  }

  const handleFile = useCallback(async (file: File) => {
    reset()
    cancelledRef.current = false
    setFilename(file.name)

    try {
      // 1. 音声変換
      setStep('converting'); setProgress(5)
      const mp3Data = await convertAudio(file)
      if (cancelledRef.current) return

      // 2. AudioBuffer デコード（フォールバック話者分離用）
      const audioCtx = new AudioContext()
      audioBufRef.current = await audioCtx.decodeAudioData(mp3Data.buffer.slice(0))
      setProgress(15)

      // 3. キュー登録
      setStep('joining'); setProgress(20)
      const joinRes = await fetch('/api/queue/join', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name }),
      })
      const { jobId, position } = await joinRes.json() as { jobId: string; position: number }
      jobIdRef.current = jobId

      // ⑤ sessionStorage に保存（リフレッシュ耐性）
      sessionStorage.setItem(SS_JOB_ID,   jobId)
      sessionStorage.setItem(SS_FILENAME, file.name)

      setQueuePos(position); setProgress(25)

      // 4. キュー待機
      if (position > 1) {
        setStep('waiting')
        await waitForTurn(jobId)
      }
      if (cancelledRef.current) return

      // 5. 文字起こし（チャンク）
      setStep('transcribing'); setProgress(30)
      const chunks = splitChunks(mp3Data)
      setChunkInfo({ done: 0, total: chunks.length })
      const allWords: WordStamp[] = []
      for (let i = 0; i < chunks.length; i++) {
        if (cancelledRef.current) return
        const words = await transcribeChunk(chunks[i], jobId, i * CHUNK_SEC, i === chunks.length - 1)
        allWords.push(...words)
        setChunkInfo({ done: i + 1, total: chunks.length })
        setProgress(30 + Math.floor(((i + 1) / chunks.length) * 40))
      }
      if (cancelledRef.current) return

      // 6. ④ 話者分離（pyannote → フォールバック）
      setStep('diarizing'); setProgress(75)
      let segs: Segment[]
      try {
        const diarForm = new FormData()
        diarForm.append('audio', new Blob([mp3Data], { type: 'audio/mpeg' }))
        let diarRes = await fetch('/api/diarize', { method: 'POST', body: diarForm })
        if (diarRes.status === 503) {
          const { retryAfter = 35 } = await diarRes.json() as { retryAfter?: number }
          await new Promise(r => setTimeout(r, retryAfter * 1000))
          if (cancelledRef.current) return
          diarRes = await fetch('/api/diarize', { method: 'POST', body: diarForm })
        }
        if (diarRes.ok) {
          const { segments: ds } = await diarRes.json() as { segments: DiarSegment[] }
          segs = mergeWithDiarization(allWords, ds)
        } else throw new Error(`HF ${diarRes.status}`)
      } catch (e) {
        console.warn('HF diarize failed → VAD fallback:', e)
        segs = await diarize(allWords, audioBufRef.current!, 2)
      }

      if (cancelledRef.current) return
      clearSession()
      setSegments(segs); setProgress(100); setStep('done')

    } catch (e) {
      if (cancelledRef.current) return
      fail(e instanceof Error ? e.message : '予期しないエラーが発生しました')
    }
  }, [])

  const basename = filename.replace(/\.[^/.]+$/, '') || 'transcript'

  if (step === 'idle') return (
    <IdlePage
      onFile={handleFile}
      showResume={showResume}
      resumeFilename={filename}
      onResumeDismiss={() => { clearSession(); setShowResume(false); jobIdRef.current = '' }}
    />
  )

  if (step === 'done') return (
    <AppShell><ResultCards segments={segments} basename={basename} onReset={reset} /></AppShell>
  )

  return (
    <AppShell>
      <QueueStatus
        step={step} filename={filename} progress={progress}
        chunkInfo={chunkInfo} queuePosition={queuePos}
        estimatedWait={estWait} errorMsg={errorMsg}
        onCancel={handleCancel} // ⑥
      />
      {step === 'error' && (
        <div className="flex justify-center mt-6">
          <button onClick={reset}
            className="px-6 py-2.5 bg-brand text-white rounded-xl font-semibold hover:bg-brand-dark transition-all">
            もう一度試す
          </button>
        </div>
      )}
    </AppShell>
  )
}

function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50">
      <Header />
      <div className="max-w-3xl mx-auto px-4 py-12">{children}</div>
    </main>
  )
}

function Header() {
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-50">
      <div className="max-w-5xl mx-auto px-4 h-14 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-brand flex items-center justify-center">
          <Film className="w-4 h-4 text-white" />
        </div>
        <span className="font-bold text-slate-800 text-sm">毎映AD専用</span>
        <span className="ml-2 text-xs text-slate-400">文字起こしツール</span>
        <span className="ml-auto text-xs font-mono text-slate-300 hidden sm:block">
          Whisper v3 Turbo + pyannote 3.1
        </span>
      </div>
    </header>
  )
}

function IdlePage({ onFile, showResume, resumeFilename, onResumeDismiss }: {
  onFile: (f: File) => void
  showResume: boolean; resumeFilename: string; onResumeDismiss: () => void
}) {
  const HOW_TO = [
    { n: '01', title: 'ファイルを選択',     body: '音声・動画をドロップ。動画は自動で音声を抽出。' },
    { n: '02', title: 'AIが自動処理',       body: 'Whisper で文字起こし、pyannote で話者分離。'    },
    { n: '03', title: '3形式でDL',          body: 'TXT / DOCX / XLSX から選んでダウンロード。'      },
  ]
  return (
    <main className="min-h-screen bg-slate-50">
      <Header />
      <section className="max-w-3xl mx-auto px-4 pt-14 pb-8 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-light border border-blue-200 text-brand text-xs font-semibold mb-4">
          <Mic className="w-3.5 h-3.5" /> 毎映AD専用ツール
        </div>
        <h1 className="font-bold text-4xl sm:text-5xl text-slate-900 leading-tight mb-4">
          音声を、一瞬で<br /><span className="text-brand">テキストに。</span>
        </h1>
        <p className="text-slate-500 text-lg max-w-md mx-auto mb-10">
          Whisper Large v3 Turbo × pyannote 話者分離。<br />
          TXT・DOCX・XLSXで即ダウンロード。
        </p>
        {showResume && (
          <div className="mb-6 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 flex items-center justify-between text-left max-w-lg mx-auto">
            <div>
              <p className="text-sm font-semibold text-amber-800">前回の処理が中断されています</p>
              <p className="text-xs text-amber-700 mt-0.5 truncate max-w-xs">{resumeFilename}</p>
            </div>
            <button onClick={onResumeDismiss}
              className="ml-4 text-xs text-amber-600 underline hover:text-amber-800 flex-shrink-0">
              無視して新規開始
            </button>
          </div>
        )}
        <UploadZone onFile={onFile} />
      </section>
      <section className="max-w-3xl mx-auto px-4 py-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {HOW_TO.map(s => (
            <div key={s.n} className="bg-white rounded-2xl border border-slate-200 p-6">
              <span className="font-bold text-3xl text-blue-100">{s.n}</span>
              <div className="flex items-center gap-1 mt-2 mb-1">
                <ChevronRight className="w-3.5 h-3.5 text-brand" />
                <h3 className="font-semibold text-slate-800 text-sm">{s.title}</h3>
              </div>
              <p className="text-xs text-slate-500">{s.body}</p>
            </div>
          ))}
        </div>
      </section>
      <footer className="border-t border-slate-200 mt-8">
        <div className="max-w-3xl mx-auto px-4 py-5 text-center text-xs text-slate-400">
          毎映AD専用 — 外部への共有・転用禁止
        </div>
      </footer>
    </main>
  )
}