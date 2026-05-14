// ⑧ Web Crypto API (Edge + Node.js 20+ 両対応) で HMAC-SHA256
export const AUTH_COOKIE = 'maiei_auth'

function bufToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

async function computeToken(password: string, secret: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false, ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(password))
  return bufToHex(sig)
}

/** ログイン: パスワードが正しければ Cookie 用トークンを返す */
export async function createAuthToken(input: string): Promise<string | null> {
  if (input !== process.env.APP_PASSWORD) return null
  const secret = process.env.AUTH_SECRET ?? 'maiei-default-secret'
  return computeToken(input, secret)
}