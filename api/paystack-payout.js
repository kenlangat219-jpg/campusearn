import {
  getPaystackSecretKey,
  normalizeKenyanMpesaNumber,
  parseUpstreamJson,
  readJsonBody,
  requireAdmin,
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
  if (!requireAdmin(user, res)) return;

  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    sendJson(res, 503, {
      error: 'PAYSTACK_SECRET_KEY is not configured on the server.',
    });
    return;
  }

  const body = await readJsonBody(req);
  const userName = String(body?.userName || 'CampusEarn Student').trim().slice(0, 80);
  const mpesaRaw = String(body?.mpesaNumber || '').trim();
  const amountKes = Number(body?.amount || 0);
  const payoutID = String(body?.payoutID || '').trim();

  const normalizedPhone = normalizeKenyanMpesaNumber(mpesaRaw);
  if (!normalizedPhone) {
    sendJson(res, 400, {
      error: 'Invalid Kenyan M-Pesa number. Use 07XXXXXXXX or 2547XXXXXXXX.',
    });
    return;
  }

  if (!Number.isFinite(amountKes) || amountKes < 100 || amountKes > 100000) {
    sendJson(res, 400, {
      error: 'Payout amount must be between KSh 100 and KSh 100,000.',
    });
    return;
  }

  try {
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

    const { data: recipientJson, isHtml: recipientHtml } = await parseUpstreamJson(recipientRes);
    if (recipientHtml || !recipientJson) {
      sendJson(res, 502, {
        error: `Paystack transferrecipient returned an unexpected response (HTTP ${recipientRes.status}).`,
      });
      return;
    }

    if (!recipientRes.ok || !recipientJson.status || !recipientJson.data?.recipient_code) {
      sendJson(res, 400, {
        error: recipientJson.message || 'Failed to create Paystack M-Pesa recipient.',
      });
      return;
    }

    const recipientCode = recipientJson.data.recipient_code;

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

    const { data: transferJson, isHtml: transferHtml } = await parseUpstreamJson(transferRes);
    if (transferHtml || !transferJson) {
      sendJson(res, 502, {
        error: `Paystack transfer returned an unexpected response (HTTP ${transferRes.status}).`,
      });
      return;
    }

    if (!transferRes.ok || !transferJson.status || !transferJson.data) {
      sendJson(res, 400, {
        error: transferJson.message || 'Paystack transfer initiation failed.',
      });
      return;
    }

    sendJson(res, 200, {
      success: true,
      recipientCode,
      transferCode: transferJson.data.transfer_code || `TRF_${Date.now()}`,
      transferStatus: transferJson.data.status || 'pending',
      reference: transferJson.data.reference || '',
    });
  } catch {
    sendJson(res, 502, { error: 'Unable to reach Paystack Transfers API.' });
  }
}
