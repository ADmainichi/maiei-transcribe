'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Film, Lock, Eye, EyeOff } from 'lucide-react'

export default function LoginPage() {
  const router = useRouter()
  const [pw,      setPw]      = useState('')
  const [show,    setShow]    = useState(false)
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw }),
      })
      if (res.ok) { router.push('/'); router.refresh() }
      else setError('パスワードが正しくありません')
    } catch {
      setError('接続エラー。しばらくしてから再試行してください')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-slate-100 px-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-brand flex items-center justify-center shadow-lg shadow-blue-200 mb-3">
            <Film className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-xl font-bold text-slate-800">毎映AD専用</h1>
          <p className="text-sm text-slate-500 mt-1">文字起こしツール</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block text-sm font-medium text-slate-700">
              <Lock className="inline w-3.5 h-3.5 mr-1 mb-0.5" />パスワード
            </label>
            <div className="relative">
              <input
                type={show ? 'text' : 'password'}
                value={pw}
                onChange={e => setPw(e.target.value)}
                placeholder="合言葉を入力"
                autoFocus required
                className={`w-full px-4 py-2.5 pr-10 rounded-xl border text-sm outline-none transition
                  ${error
                    ? 'border-red-400 bg-red-50 focus:ring-2 ring-red-200'
                    : 'border-slate-300 focus:border-brand focus:ring-2 ring-blue-100'}`}
              />
              <button type="button" onClick={() => setShow(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <button type="submit" disabled={!pw || loading}
              className="w-full py-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-50
                         text-white font-semibold text-sm transition-all shadow-sm shadow-blue-200">
              {loading ? '確認中...' : 'ログイン'}
            </button>
          </form>
        </div>
        <p className="text-center text-xs text-slate-400 mt-5">毎映AD専用 — 外部共有禁止</p>
      </div>
    </main>
  )
}