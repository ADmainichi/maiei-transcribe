import { NextRequest, NextResponse } from 'next/server'

export const AUTH_COOKIE   = 'maiei_auth'
const PUBLIC_PATHS         = ['/login', '/api/auth']

// ⑧ Edge Runtime 対応の Web Crypto API で HMAC-SHA256 を計算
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

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    PUBLIC_PATHS.some(p => pathname.startsWith(p))
  ) {
    return NextResponse.next()
  }

  const token    = request.cookies.get(AUTH_COOKIE)?.value
  const password = process.env.APP_PASSWORD ?? ''
  const secret   = process.env.AUTH_SECRET  ?? 'maiei-default-secret'
  const expected = await computeToken(password, secret)

  if (!token || token !== expected) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.redirect(new URL('/login', request.url))
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}