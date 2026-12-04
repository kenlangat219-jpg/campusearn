import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_EMAIL = 'kenlangat219@gmail.com';

const PACKAGE_PRICING_KES = {
  primary: 500,
  secondary: 1000,
  premium: 2000,
} as const;

type PackageKey = keyof typeof PACKAGE_PRICING_KES;

function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (!raw.projectId || raw.projectId === 'remixed-project-id') return null;
    return raw.projectId;
  } catch {
    return null;
  }
}

const projectId = loadFirebaseProjectId();
const adminApp = projectId
  ? getApps().length > 0
    ? getApp()
    : initializeApp({ projectId })
  : null;

interface AuthedRequest extends Request {
  user?: DecodedIdToken;
  rawBody?: Buffer;
}

interface VerifiedWebhookEvent {
  event: string;
  reference: string;
  amountKes: number;
  status: string;
  receivedAt: string;
}

const verifiedReferences = new Map<string, { userID: string; packageType: PackageKey; channel: string; amountKes: number }>();
const recentWebhookEvents: VerifiedWebhookEvent[] = [];

function getPaystackSecretKey(): string {
  return (process.env.PAYSTACK_SECRET_KEY || '').trim();
}

function getPaystackPublicKey(): string {
  return (process.env.PAYSTACK_PUBLIC_KEY || '').trim();
}

function getWebhookSecret(): string {
  return (process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY || '').trim();
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!adminApp) {
    res.status(503).json({ error: 'Firebase project is not configured on the server.' });
    return;
  }
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  try {
    const decoded = await getAuth(adminApp).verifyIdToken(match[1]);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Please verify your email address before continuing.' });
      return;
    }
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.email !== ADMIN_EMAIL || !req.user.email_verified) {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}

function normalizeKenyanMpesaNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^0[17]\d{8}$/.test(digits)) {
    return digits;
  }
  if (/^254[17]\d{8}$/.test(digits)) {
    return '0' + digits.slice(3);
  }
  if (/^[17]\d{8}$/.test(digits)) {
    return '0' + digits;
  }
  return null;
}

async function parseUpstreamJson<T>(
  response: globalThis.Response
): Promise<{ data: T | null; isHtml: boolean; rawSnippet: string }> {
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
    return { data: JSON.parse(trimmed) as T, isHtml: false, rawSnippet: '' };
  } catch {
    return { data: null, isHtml: false, rawSnippet: trimmed.slice(0, 120) };
  }
}

async function createServer() {
  const app = express();
  app.set('trust proxy', true);

  // Capture rawBody specifically for Paystack HMAC-SHA512 webhook signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req: AuthedRequest, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // Public Paystack configuration status (never leaks secret key)
  app.get(['/api/paystack-config', '/api/paystack/config'], (_req, res) => {
    const publicKey = getPaystackPublicKey();
    const secretKey = getPaystackSecretKey();
    const configured = Boolean(secretKey);
    const mode = !configured
      ? 'unconfigured'
      : secretKey.startsWith('sk_live_') || publicKey.startsWith('pk_live_')
        ? 'live'
        : 'test';

    res.json({
      configured,
      mode,
      channels: ['mobile_money', 'card', 'bank'],
      currency: 'KES',
    });
  });

  // Initialize Paystack transaction (/transaction/initialize)
  app.post(['/api/paystack-initialize', '/api/paystack/initialize'], requireAuth, async (req: AuthedRequest, res: Response) => {
    const secretKey = getPaystackSecretKey();
    const publicKey = getPaystackPublicKey();
    if (!secretKey) {
      res.status(503).json({
        error: 'PAYSTACK_SECRET_KEY is not configured yet. Add it in Vercel Environment Variables or Settings -> Secrets.',
      });
      return;
    }

    const packageType = req.body?.packageType as PackageKey;
    if (!packageType || !(packageType in PACKAGE_PRICING_KES)) {
      res.status(400).json({ error: 'Invalid package tier selected.' });
      return;
    }

    const amountKes = PACKAGE_PRICING_KES[packageType];
    const amountSubunits = amountKes * 100; // Paystack KES expects subunits (cents/kobo)
    const user = req.user!;
    const email = user.email || '';
    if (!email) {
      res.status(400).json({ error: 'Authenticated account email is required for Paystack checkout.' });
      return;
    }

    const rawOrigin =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : `${req.protocol}://${req.get('host')}`;
    const origin = rawOrigin.replace(/\/+$/, '');
    const reference = `ce_${packageType}_${user.uid.slice(0, 8)}_${Date.now()}`;

    try {
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          amount: amountSubunits,
          currency: 'KES',
          reference,
          callback_url: `${origin}/packages?reference=${encodeURIComponent(reference)}`,
          channels: ['mobile_money', 'card', 'bank'],
          metadata: {
            userID: user.uid,
            packageType,
            platform: 'CampusEarn',
          },
        }),
      });

      const { data: payload, isHtml } = await parseUpstreamJson<{
        status?: boolean;
        message?: string;
        data?: {
          authorization_url: string;
          access_code: string;
          reference: string;
        };
      }>(response);

      if (isHtml || !payload) {
        res.status(502).json({
          error: `Paystack initialize returned an unexpected response (HTTP ${response.status}). Check your Paystack API key and retry.`,
        });
        return;
      }

      if (!response.ok || !payload.status || !payload.data) {
        res.status(400).json({ error: payload.message || 'Failed to initialize Paystack checkout.' });
        return;
      }

      res.json({
        publicKey,
        reference: payload.data.reference,
        access_code: payload.data.access_code,
        authorization_url: payload.data.authorization_url,
        amountKes,
        amountSubunits,
        packageType,
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Paystack API right now.' });
    }
  });

  // Verify Paystack transaction (/transaction/verify/:reference)
  app.post(['/api/paystack-verify', '/api/paystack/verify'], requireAuth, async (req: AuthedRequest, res: Response) => {
    const secretKey = getPaystackSecretKey();
    if (!secretKey) {
      res.status(503).json({ error: 'PAYSTACK_SECRET_KEY is not configured.' });
      return;
    }

    const rawReference = String(req.body?.reference || '').trim();
    const packageType = req.body?.packageType as PackageKey;
    if (!rawReference || !/^[a-zA-Z0-9_.\-]+$/.test(rawReference)) {
      res.status(400).json({ error: 'Invalid Paystack reference.' });
      return;
    }
    if (!packageType || !(packageType in PACKAGE_PRICING_KES)) {
      res.status(400).json({ error: 'Invalid package tier.' });
      return;
    }

    const expectedKes = PACKAGE_PRICING_KES[packageType];
    const expectedSubunits = expectedKes * 100;
    const uid = req.user!.uid;

    const cached = verifiedReferences.get(rawReference);
    if (cached) {
      if (cached.userID !== uid) {
        res.status(403).json({ error: 'Reference belongs to a different account.' });
        return;
      }
      res.json({ verified: true, reference: rawReference, ...cached });
      return;
    }

    try {
      const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(rawReference)}`, {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      });
      const { data: payload, isHtml } = await parseUpstreamJson<{
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          channel?: string;
          reference?: string;
          metadata?: { userID?: string; packageType?: string };
        };
      }>(response);

      if (isHtml || !payload) {
        res.status(502).json({
          error: `Paystack verification returned an unexpected response (HTTP ${response.status}). Retry in a moment.`,
        });
        return;
      }

      if (!response.ok || !payload.status || !payload.data) {
        res.status(400).json({ error: payload.message || 'Paystack verification failed.' });
        return;
      }

      const tx = payload.data;
      if (tx.status !== 'success') {
        res.status(402).json({ error: `Transaction status is "${tx.status || 'incomplete'}", not success.` });
        return;
      }
      if (tx.currency && String(tx.currency).toUpperCase() !== 'KES') {
        res.status(400).json({ error: `Unexpected currency "${tx.currency}". Expected KES.` });
        return;
      }
      if ((tx.amount || 0) < expectedSubunits) {
        res.status(400).json({ error: 'Paid amount is less than the selected package fee.' });
        return;
      }
      if (tx.metadata?.userID && tx.metadata.userID !== uid) {
        res.status(403).json({ error: 'Payment metadata user mismatch.' });
        return;
      }
      if (tx.metadata?.packageType && tx.metadata.packageType !== packageType) {
        res.status(400).json({ error: 'Payment metadata package mismatch.' });
        return;
      }

      const result = {
        userID: uid,
        packageType,
        channel: tx.channel || 'mobile_money',
        amountKes: expectedKes,
      };
      verifiedReferences.set(rawReference, result);

      res.json({
        verified: true,
        reference: tx.reference || rawReference,
        channel: result.channel,
        amountKes: result.amountKes,
        packageType: result.packageType,
      });
    } catch {
      res.status(502).json({ error: 'Failed to contact Paystack verification API.' });
    }
  });

  // Paystack Webhook endpoint (/api/paystack-webhook) verifying x-paystack-signature
  app.post('/api/paystack-webhook', (req: AuthedRequest, res: Response) => {
    const secret = getWebhookSecret();
    if (!secret) {
      res.status(503).json({ error: 'Webhook secret not configured.' });
      return;
    }

    const signature = String(req.headers['x-paystack-signature'] || '');
    if (!signature || !req.rawBody) {
      res.status(400).json({ error: 'Missing x-paystack-signature header.' });
      return;
    }

    const expectedHex = crypto
      .createHmac('sha512', secret)
      .update(req.rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedHex, 'utf8');

    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
      return;
    }

    const eventName = String(req.body?.event || 'unknown');
    const data = req.body?.data || {};
    const reference = String(data.reference || '');
    const amountKes = Math.round(Number(data.amount || 0) / 100);
    const status = String(data.status || '');

    if (eventName === 'charge.success' && reference && data.metadata?.userID && data.metadata?.packageType) {
      const pkg = data.metadata.packageType as PackageKey;
      if (pkg in PACKAGE_PRICING_KES && amountKes >= PACKAGE_PRICING_KES[pkg]) {
        verifiedReferences.set(reference, {
          userID: String(data.metadata.userID),
          packageType: pkg,
          channel: String(data.channel || 'mobile_money'),
          amountKes: PACKAGE_PRICING_KES[pkg],
        });
      }
    }

    recentWebhookEvents.unshift({
      event: eventName,
      reference,
      amountKes,
      status,
      receivedAt: new Date().toISOString(),
    });
    if (recentWebhookEvents.length > 50) {
      recentWebhookEvents.pop();
    }

    res.status(200).json({ received: true });
  });

  // Admin M-Pesa Payout via Paystack Transfers (Create Recipient -> Transfer)
  app.post(['/api/paystack-payout', '/api/paystack/payout'], requireAuth, requireAdmin, async (req: AuthedRequest, res: Response) => {
    const secretKey = getPaystackSecretKey();
    if (!secretKey) {
      res.status(503).json({
        error: 'PAYSTACK_SECRET_KEY is not configured. Add it in Settings -> Secrets to send M-Pesa transfers.',
      });
      return;
    }

    const userName = String(req.body?.userName || 'CampusEarn Student').trim().slice(0, 80);
    const mpesaRaw = String(req.body?.mpesaNumber || '').trim();
    const amountKes = Number(req.body?.amount || 0);
    const payoutID = String(req.body?.payoutID || '').trim();

    const normalizedPhone = normalizeKenyanMpesaNumber(mpesaRaw);
    if (!normalizedPhone) {
      res.status(400).json({ error: 'Invalid Kenyan M-Pesa number. Use 07XXXXXXXX or 2547XXXXXXXX.' });
      return;
    }
    if (!Number.isFinite(amountKes) || amountKes < 100 || amountKes > 100000) {
      res.status(400).json({ error: 'Payout amount must be between KSh 100 and KSh 100,000.' });
      return;
    }

    try {
      // Step 1: Create Mobile Money Transfer Recipient in Kenya (KES, M-PESA)
      const recipientRes = await fetch('https://api.paystack.co/transferrecipient', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'mobile_money',
          name: userName,
          account_number: normalizedPhone,
          bank_code: 'MPESA',
          currency: 'KES',
        }),
      });

      const { data: recipientJson, isHtml: recipientHtml } = await parseUpstreamJson<{
        status?: boolean;
        message?: string;
        data?: { recipient_code?: string };
      }>(recipientRes);

      if (recipientHtml || !recipientJson) {
        res.status(502).json({
          error: `Paystack transferrecipient returned an unexpected response (HTTP ${recipientRes.status}).`,
        });
        return;
      }

      if (!recipientRes.ok || !recipientJson.status || !recipientJson.data?.recipient_code) {
        res.status(400).json({ error: recipientJson.message || 'Failed to create Paystack M-Pesa recipient.' });
        return;
      }

      const recipientCode = recipientJson.data.recipient_code;

      // Step 2: Initiate Transfer
      const transferRes = await fetch('https://api.paystack.co/transfer', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: 'balance',
          amount: Math.round(amountKes * 100),
          recipient: recipientCode,
          currency: 'KES',
          reference: payoutID ? `ce_po_${payoutID}_${Date.now()}` : `ce_po_${Date.now()}`,
          reason: `CampusEarn payout to ${userName}`,
        }),
      });

      const { data: transferJson, isHtml: transferHtml } = await parseUpstreamJson<{
        status?: boolean;
        message?: string;
        data?: {
          transfer_code?: string;
          status?: string;
          reference?: string;
        };
      }>(transferRes);

      if (transferHtml || !transferJson) {
        res.status(502).json({
          error: `Paystack transfer returned an unexpected response (HTTP ${transferRes.status}).`,
        });
        return;
      }

      if (!transferRes.ok || !transferJson.status || !transferJson.data) {
        res.status(400).json({ error: transferJson.message || 'Paystack transfer initiation failed.' });
        return;
      }

      res.json({
        success: true,
        recipientCode,
        transferCode: transferJson.data.transfer_code || `TRF_${Date.now()}`,
        transferStatus: transferJson.data.status || 'pending',
        reference: transferJson.data.reference || '',
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Paystack Transfers API.' });
    }
  });

  // Admin: Inspect recent verified Paystack webhook events
  app.get('/api/paystack/webhook-events', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ events: recentWebhookEvents });
  });

  // Always return JSON for unmatched /api/* routes and /api/* errors (never HTML)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(status).json({ error: message });
  });

  // Vite middleware for dev / static serving for prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusEarn server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
