import {
  type AuthRepository,
  DEFAULT_OWNER_ID,
  type UserRole,
} from '../db/authRepo';

export interface AuthEnv {
  APP_JWT_SECRET: string;
  APP_USER_EMAIL: string;
  ALLOWED_EMAILS?: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  APP_ORIGIN?: string;
}

export interface SessionPayload {
  sub: string;
  email: string;
  userId?: string;
  role?: UserRole;
  iat: number;
  exp: number;
  purpose?: 'session' | 'oauth_state' | 'webauthn_challenge';
  nonce?: string;
}

export interface AuthenticatedSession extends SessionPayload {
  userId: string;
  role: UserRole;
}

export interface ResolvedUser {
  id: string;
  email: string;
  role: UserRole;
  active: number;
  display_name?: string | null;
}

export const SESSION_COOKIE_NAME = 'diving_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days (sliding)
export const OAUTH_STATE_COOKIE_NAME = 'diving_oauth_state';
export const WEBAUTHN_CHALLENGE_COOKIE_NAME = 'diving_webauthn_challenge';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function signJwt(
  payload: Omit<SessionPayload, 'iat' | 'exp'>,
  secret: string,
  ttlSeconds = SESSION_TTL_SECONDS,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const headerB64 = base64UrlEncode(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(fullPayload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput)));
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export async function verifyJwt(token: string, secret: string): Promise<SessionPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const key = await importHmacKey(secret);
    const sigBytes = base64UrlDecode(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(`${headerB64}.${payloadB64}`),
    );
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(base64UrlDecode(payloadB64))) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (name) result[name] = decodeURIComponent(val);
  }
  return result;
}

export function buildCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  isSecure: boolean,
): string {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecure) attrs.push('Secure');
  return attrs.join('; ');
}

export function isAuthorizedEmail(
  email: string | undefined,
  allowlistedEmail: string,
  extraAllowedEmails?: string,
): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (allowlistedEmail && normalized === allowlistedEmail.trim().toLowerCase()) {
    return true;
  }
  if (extraAllowedEmails) {
    const extras = extraAllowedEmails
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (extras.includes(normalized)) return true;
  }
  return false;
}

/**
 * Resolves an email against APP_USER_EMAIL (always admin/'owner'), the D1 `users` table,
 * and optional `ALLOWED_EMAILS` env fallback. Returns null if unauthorized or deactivated.
 */
export async function resolveAuthorizedUser(
  email: string | undefined,
  env: AuthEnv,
  authRepo?: AuthRepository,
): Promise<ResolvedUser | null> {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;

  const ownerEmail = env.APP_USER_EMAIL?.trim().toLowerCase();
  if (ownerEmail && normalized === ownerEmail) {
    if (authRepo) {
      return authRepo.ensureOwnerUser(normalized);
    }
    return { id: DEFAULT_OWNER_ID, email: normalized, role: 'admin', active: 1 };
  }

  if (authRepo) {
    const existing = await authRepo.getUserByEmail(normalized);
    if (existing) {
      return existing.active === 1 ? existing : null;
    }
    if (isAuthorizedEmail(normalized, '', env.ALLOWED_EMAILS)) {
      return authRepo.createUser({ email: normalized, role: 'user' });
    }
    return null;
  }

  if (isAuthorizedEmail(normalized, env.APP_USER_EMAIL, env.ALLOWED_EMAILS)) {
    return { id: normalized, email: normalized, role: 'user', active: 1 };
  }
  return null;
}

export async function getAuthenticatedSession(
  request: Request,
  env: AuthEnv,
  authRepo?: AuthRepository,
): Promise<AuthenticatedSession | null> {
  const authHeader = request.headers.get('Authorization');
  let token: string | null = null;
  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(request.headers.get('Cookie'));
    token = cookies[SESSION_COOKIE_NAME] ?? null;
  }
  if (!token) return null;

  const payload = await verifyJwt(token, env.APP_JWT_SECRET);
  if (!payload || payload.purpose !== 'session') return null;

  const user = await resolveAuthorizedUser(payload.email, env, authRepo);
  if (!user) return null;

  return {
    ...payload,
    email: user.email,
    userId: user.id,
    role: user.role,
  };
}

export async function requireAuth(
  request: Request,
  env: AuthEnv,
  authRepo?: AuthRepository,
): Promise<{ session: AuthenticatedSession } | { response: Response }> {
  const session = await getAuthenticatedSession(request, env, authRepo);
  if (!session) {
    return { response: Response.json({ error: 'Unauthorized' }, { status: 401 }) };
  }
  return { session };
}
