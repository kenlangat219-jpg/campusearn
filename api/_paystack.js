import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export const ADMIN_EMAIL = 'kenlangat219@gmail.com';

export const PACKAGE_PRICING_KES = {
  primary: 500,
  secondary: 1000,
  premium: 2000,
};

export function getPaystackSecretKey() {
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

export function getPaystackPublicKey() {
  return (process.env.PAYSTACK_PUBLIC_KEY || process.env.VITE_PAYSTACK_PUBLIC_KEY || '').trim();
}

export function getWebhookSecret() {
  return (process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || '').trim();
}

export function loadFirebaseProjectId() {
  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  if (envProjectId) return envProjectId;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    new URL('../firebase-applet-config.json', import.meta.url).pathname,
  ];
  for (const configPath of candidates) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (raw?.projectId && raw.projectId !== 'remixed-project-id') {
        return String(raw.projectId).trim();
      }
    } catch {
      // try next path
    }
  }
  return null;
}

function getFirebaseAdminApp() {
  const projectId = loadFirebaseProjectId();
  if (!projectId) return null;
  if (getApps().length > 0) return getApp();
  return initializeApp({ projectId });
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function readRawBody(req) {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  const raw = await readRawBody(req);
  const text = raw.toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

export async function requireAuth(req, res) {
  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    sendJson(res, 503, { error: 'Firebase project is not configured on the server.' });
    return null;
  }

  const authHeader = String(req.headers?.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    sendJson(res, 401, { error: 'Missing Authorization Bearer token.' });
    return null;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(match[1]);
    if (!decoded.email_verified) {
      sendJson(res, 403, { error: 'Please verify your email address before continuing.' });
      return null;
    }
    return decoded;
  } catch {
    sendJson(res, 401, { error: 'Invalid or expired authentication token.' });
    return null;
  }
}

export function requireAdmin(user, res) {
  if (!user || user.email !== ADMIN_EMAIL || !user.email_verified) {
    sendJson(res, 403, { error: 'Admin access required.' });
    return false;
  }
  return true;
}

export function resolveOrigin(req) {
  const envOrigin = (process.env.APP_URL || '').trim();
  if (envOrigin && envOrigin !== 'MY_APP_URL') {
    return envOrigin.replace(/\/+$/, '');
  }

  const headerOrigin = String(req.headers?.origin || '').trim();
  if (/^https?:\/\/[^/\s]+$/i.test(headerOrigin)) {
    return headerOrigin.replace(/\/+$/, '');
  }

  const protoHeader = String(req.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const hostHeader = String(
    req.headers?.['x-forwarded-host'] || req.headers?.host || process.env.VERCEL_URL || ''
  )
    .split(',')[0]
    .trim();

  if (hostHeader) {
    const protocol = protoHeader === 'http' ? 'http' : 'https';
    return `${protocol}://${hostHeader}`.replace(/\/+$/, '');
  }

  return 'https://campusearn.vercel.app';
}

export function normalizeKenyanMpesaNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) return digits;
  if (/^254[17]\d{8}$/.test(digits)) return '0' + digits.slice(3);
  if (/^[17]\d{8}$/.test(digits)) return '0' + digits;
  return null;
}

export async function parseUpstreamJson(response) {
  const text = await response.text();
  const trimmed = text.trim();
  const isHtml =
    trimmed.startsWith('<') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html');

  if (!trimmed || isHtml) {
    return { data: null, isHtml, rawSnippet: trimmed.slice(0, 120) };
  }

  try {
    return { data: JSON.parse(trimmed), isHtml: false, rawSnippet: '' };
  } catch {
    return { data: null, isHtml: false, rawSnippet: trimmed.slice(0, 120) };
  }
}
