import {
  getPaystackSecretKey,
  PACKAGE_PRICING_KES,
  parseUpstreamJson,
  readJsonBody,
  requireAuth,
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
    sendJson(res, 503, { error: 'PAYSTACK_SECRET_KEY is not configured.' });
    return;
  }

  const body = await readJsonBody(req);
  const rawReference = String(body?.reference || '').trim();
  const packageType = String(body?.packageType || '').trim();

  if (!rawReference || !/^[a-zA-Z0-9_.-]+$/.test(rawReference)) {
    sendJson(res, 400, { error: 'Invalid Paystack reference.' });
    return;
  }
  if (!packageType || !(packageType in PACKAGE_PRICING_KES)) {
    sendJson(res, 400, { error: 'Invalid package tier.' });
    return;
  }

  const expectedKes = PACKAGE_PRICING_KES[packageType];
  const expectedSubunits = expectedKes * 100;

  try {
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(rawReference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
      }
    );

    const { data: payload, isHtml } = await parseUpstreamJson(response);
    if (isHtml || !payload) {
      sendJson(res, 502, {
        error: `Paystack verification returned an unexpected response (HTTP ${response.status}). Retry in a moment.`,
      });
      return;
    }

    if (!response.ok || !payload.status || !payload.data) {
      sendJson(res, 400, {
        error: payload.message || 'Paystack verification failed.',
      });
      return;
    }

    const tx = payload.data;
    if (tx.status !== 'success') {
      sendJson(res, 402, {
        error: `Transaction status is "${tx.status || 'incomplete'}", not success.`,
      });
      return;
    }

    if (tx.currency && String(tx.currency).toUpperCase() !== 'KES') {
      sendJson(res, 400, {
        error: `Unexpected currency "${tx.currency}". Expected KES.`,
      });
      return;
    }

    if (Number(tx.amount || 0) < expectedSubunits) {
      sendJson(res, 400, {
        error: 'Paid amount is less than the selected package fee.',
      });
      return;
    }

    if (tx.metadata?.userID && tx.metadata.userID !== user.uid) {
      sendJson(res, 403, { error: 'Payment metadata user mismatch.' });
      return;
    }

    if (tx.metadata?.packageType && tx.metadata.packageType !== packageType) {
      sendJson(res, 400, { error: 'Payment metadata package mismatch.' });
      return;
    }

    sendJson(res, 200, {
      verified: true,
      reference: tx.reference || rawReference,
      channel: tx.channel || 'mobile_money',
      amountKes: expectedKes,
      packageType,
    });
  } catch {
    sendJson(res, 502, { error: 'Failed to contact Paystack verification API.' });
  }
}
