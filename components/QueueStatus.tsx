'use client'

import { CheckCircle2, Loader2, AlertCircle, Clock, XCircle } from 'lucide-react'

export type ProcessStep =
  | 'idle' | 'converting' | 'joining' | 'waiting'
  | 'transcribing' | 'diarizing' | 'done' | 'error'

const STEPS: { id: ProcessStep; label: string; sub: string }[] = [
  { id: 'converting',   label: '音声変換中',   sub: 'ffmpeg で動画から音声を抽出・圧縮' },
  { id: 'joining',      label: 'キュー登録',   sub: 'Upstash Redis に登録' },
  { id: 'waiting',      label: 'キュー待機中', sub: '前のジョブの処理を待っています' },
  { id: 'transcribing', label: '文字起こし中', sub: 'Whisper Large v3 Turbo' },
  { id: 'diarizing',    label: '話者分離中',   sub: 'pyannote 3.1 via HuggingFace API' },
  { id: 'done',         label: '完成',         sub: 'ダウンロードできます' },
]

const ORDER: Record<ProcessStep, number> = {
  idle: -1, converting: 0, joining: 1, waiting: 2,
  transcribing: 3, diarizing: 4, done: 5, error: 99,
}

function fmtWait(s: number) { return s < 60 ? `約 ${Math.round(s)} 秒` : `約 ${Math.round(s / 60)} 分` }

interface Props {
  step:          ProcessStep
  filename:      string
  progress:      number
  chunkInfo?:    { done: number; total: number }
  queuePosition?: number
  estimatedWait?: number
  errorMsg?:     string
  onCancel?:     () => void  // ⑥
}

export default function QueueStatus({
  step, filename, progress, chunkInfo, queuePosition, estimatedWait, errorMsg, onCancel,
}: Props) {
  const curOrd = ORDER[step]
  const canCancel = step !== 'done' && step !== 'error' && step !== 'idle'

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">
      {/* ファイル名 + キャンセルボタン */}
      <div className="bg-white border border-slate-200 rounded-2xl px-5 py-3 flex items-center gap-3">
        {step === 'done'  ? <CheckCircle2 className="w-5 h-5 text-green-500 flex-shrink-0" /> :
         step === 'error' ? <AlertCircle  className="w-5 h-5 text-red-500 flex-shrink-0"   /> :
                            <Loader2 className="w-5 h-5 text-brand animate-spin flex-shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-slate-800 truncate">{filename}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {step === 'done' ? '処理完了' : step === 'error' ? 'エラー発生' : '処理中...'}
          </p>
        </div>
        {/* ⑥ キャンセルボタン */}
        {canCancel && onCancel && (
          <button onClick={onCancel}
            className="flex-shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg
                       border border-slate-200 text-slate-500 hover:border-red-300
                       hover:text-red-600 hover:bg-red-50 text-xs font-medium transition-all">
            <XCircle className="w-3.5 h-3.5" />キャンセル
          </button>
        )}
      </div>

      {/* プログレスバー */}
      <div className="progress-bar">
        <div className="progress-bar-fill" style={{ width: `${progress}%` }} />
      </div>

      {/* キュー待機情報 */}
      {step === 'waiting' && queuePosition != null && queuePosition > 0 && (
        <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <p className="text-sm text-amber-800">
            <span className="font-semibold">待機 {queuePosition} 番目</span>
            {estimatedWait != null && estimatedWait > 0 && (
              <> — 推定待ち時間 <span className="font-semibold">{fmtWait(estimatedWait)}</span></>
            )}
          </p>
        </div>
      )}

      {/* チャンク進捗 */}
      {step === 'transcribing' && chunkInfo && (
        <p className="text-center text-sm text-slate-500">
          チャンク {chunkInfo.done} / {chunkInfo.total} 処理中
        </p>
      )}

      {/* エラー */}
      {step === 'error' && errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <p className="text-sm font-semibold text-red-700">エラー内容</p>
          <p className="text-xs text-red-600 mt-1 font-mono break-all">{errorMsg}</p>
        </div>
      )}

      {/* ステップリスト */}
      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        {STEPS.map(s => {
          const sOrd = ORDER[s.id]
          const state =
            step === 'error' ? (sOrd < curOrd ? 'done' : 'idle') :
            sOrd < curOrd    ? 'done'   :
            sOrd === curOrd  ? 'active' : 'idle'

          return (
            <div key={s.id} className="flex items-center gap-4 px-5 py-3.5">
              <div className="flex-shrink-0">
                {state === 'done'   && <CheckCircle2 className="w-5 h-5 text-brand" />}
                {state === 'active' && <Loader2 className="w-5 h-5 text-brand animate-spin" />}
                {state === 'idle'   && <div className="w-5 h-5 rounded-full border-2 border-slate-200" />}
              </div>
              <div className="flex-1">
                <p className={`text-sm font-semibold ${
                  state === 'done' ? 'text-brand' : state === 'active' ? 'text-slate-900' : 'text-slate-400'}`}>
                  {s.label}
                </p>
                <p className="text-xs text-slate-400">{s.sub}</p>
              </div>
              {state === 'active' && (
                <span className="text-xs bg-blue-50 text-brand border border-blue-200 px-2 py-0.5 rounded-full">処理中</span>
              )}
              {state === 'done' && (
                <span className="text-xs bg-green-50 text-green-700 border border-green-200 px-2 py-0.5 rounded-full">完了</span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}