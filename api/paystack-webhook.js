import crypto from 'node:crypto';
import { getWebhookSecret, readRawBody, sendJson } from './_paystack.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return;
  }

  const secret = getWebhookSecret();
  if (!secret) {
    sendJson(res, 503, { error: 'Webhook secret not configured.' });
    return;
  }

  const signature = String(req.headers?.['x-paystack-signature'] || '');
  const rawBody = await readRawBody(req);
  if (!signature || !rawBody.length) {
    sendJson(res, 400, { error: 'Missing x-paystack-signature header or body.' });
    return;
  }

  const expectedHex = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');

  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    sendJson(res, 401, { error: 'Invalid Paystack webhook signature.' });
    return;
  }

  sendJson(res, 200, { received: true });
}
