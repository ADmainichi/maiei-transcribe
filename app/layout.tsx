import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '毎映AD専用 文字起こしツール',
  description: '毎映AD専用 — Whisper Large v3 Turbo + pyannote 話者分離',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  )
}