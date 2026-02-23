import { Context, Next } from 'hono'
import { AppContext } from '../types'

interface JwkKey {
  kty: string
  crv: string
  x: string
  y: string
  kid: string
  alg: string
}

// Module-level JWKS cache (per Worker isolate, ~1 hod)
let jwksCache: Map<string, CryptoKey> | null = null
let jwksCacheTime = 0
const JWKS_TTL = 60 * 60 * 1000

async function getPublicKeys(supabaseUrl: string): Promise<Map<string, CryptoKey>> {
  const now = Date.now()
  if (jwksCache && now - jwksCacheTime < JWKS_TTL) return jwksCache

  const res = await fetch(`${supabaseUrl}/auth/v1/.well-known/jwks.json`)
  if (!res.ok) throw new Error('Failed to fetch JWKS')
  const { keys } = await res.json() as { keys: JwkKey[] }

  const map = new Map<string, CryptoKey>()
  for (const jwk of keys) {
    if (jwk.alg === 'ES256') {
      const key = await crypto.subtle.importKey(
        'jwk',
        jwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      )
      map.set(jwk.kid, key)
    }
  }

  jwksCache = map
  jwksCacheTime = now
  return map
}

function base64UrlDecode(str: string): Uint8Array {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function verifyJWT(token: string, supabaseUrl: string): Promise<string | null> {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return null
    const [header, payload, signature] = parts

    const headerJson = JSON.parse(new TextDecoder().decode(base64UrlDecode(header))) as { alg: string; kid: string }
    if (headerJson.alg !== 'ES256') return null

    const keys = await getPublicKeys(supabaseUrl)
    const publicKey = keys.get(headerJson.kid)
    if (!publicKey) return null

    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      base64UrlDecode(signature),
      new TextEncoder().encode(`${header}.${payload}`)
    )
    if (!valid) return null

    const decoded = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as Record<string, unknown>
    if (decoded.exp && (decoded.exp as number) < Math.floor(Date.now() / 1000)) return null

    return decoded.sub as string
  } catch {
    return null
  }
}

export async function authMiddleware(c: Context<AppContext>, next: Next) {
  const authorization = c.req.header('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  const sub = await verifyJWT(authorization.slice(7), c.env.SUPABASE_URL)
  if (!sub) return c.json({ error: 'Invalid token' }, 401)

  c.set('userId', sub)
  await next()
}
