import {
  getPaystackPublicKey,
  getPaystackSecretKey,
  PACKAGE_PRICING_KES,
  parseUpstreamJson,
  readJsonBody,
  requireAuth,
  resolveOrigin,
  sendJson,
} from './_paystack.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const user = await requireAuth(req, res);
  if (!user) return;

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    sendJson(res, 503, {
      error: 'PAYSTACK_SECRET_KEY is not configured on the server.',
    });
    return;
  }

  const body = await readJsonBody(req);
  const packageType = String(body?.packageType || '').trim();
  if (!packageType || !(packageType in PACKAGE_PRICING_KES)) {
    sendJson(res, 400, { error: 'Invalid package tier selected.' });
    return;
  }

  const email = String(user.email || '').trim();
  if (!email) {
    sendJson(res, 400, {
      error: 'Authenticated account email is required for Paystack checkout.',
    });
    return;
  }

  const amountKes = PACKAGE_PRICING_KES[packageType];
  const amountSubunits = amountKes * 100;
  const origin = resolveOrigin(req);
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

    const { data: payload, isHtml } = await parseUpstreamJson(response);
    if (isHtml || !payload) {
      sendJson(res, 502, {
        error: `Paystack initialize returned an unexpected response (HTTP ${response.status}). Check your PAYSTACK_SECRET_KEY and retry.`,
      });
      return;
    }

    if (!response.ok || !payload.status || !payload.data) {
      sendJson(res, 400, {
        error: payload.message || 'Failed to initialize Paystack checkout.',
      });
      return;
    }

    sendJson(res, 200, {
      publicKey: getPaystackPublicKey(),
      reference: payload.data.reference,
      access_code: payload.data.access_code,
      authorization_url: payload.data.authorization_url,
      amountKes,
      amountSubunits,
      packageType,
    });
  } catch {
    sendJson(res, 502, { error: 'Unable to reach Paystack API right now.' });
  }
}
