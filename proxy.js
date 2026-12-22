import { NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'

export function proxy(request) {
  const nonce = randomBytes(24).toString('base64')
  const dev = process.env.NODE_ENV === 'development'
  const rules = [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (dev ? " 'unsafe-eval'" : ''),
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', rules)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', rules)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
export const config = { matcher: ['/'] }
