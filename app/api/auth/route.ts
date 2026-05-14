import { NextRequest, NextResponse } from 'next/server'
import { createAuthToken, AUTH_COOKIE } from '@/lib/auth'

export async function POST(req: NextRequest) {
  const { password } = await req.json() as { password: string }
  const token = await createAuthToken(password) // ⑧ 非同期 HMAC

  if (!token) {
    return NextResponse.json({ error: 'Invalid password' }, { status: 401 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path:     '/',
    maxAge:   60 * 60 * 24 * 7,
  })
  return res
}