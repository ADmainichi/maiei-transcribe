// ③ 修正: serverActions.bodySizeLimit は /api/* ルートに効かない。
//    Vercel 無料プランの上限 4.5 MB はプラットフォーム制約のため
//    Next.js 設定では変更不可。チャンク分割 (10分 ≈ 2.4 MB) で対処済み。
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // ffmpeg.wasm の動的 import を許可
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = { ...config.resolve.fallback, fs: false }
    }
    return config
  },
}

export default nextConfig