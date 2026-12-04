import { getPaystackPublicKey, getPaystackSecretKey, sendJson } from './_paystack.js';

export default function handler(req, res) {
  if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }

  const secretKey = getPaystackSecretKey();
  const publicKey = getPaystackPublicKey();
  const configured = Boolean(secretKey);
  const mode = !configured
    ? 'unconfigured'
    : secretKey.startsWith('sk_live_') || publicKey.startsWith('pk_live_')
      ? 'live'
      : 'test';

  sendJson(res, 200, {
    configured,
    mode,
    channels: ['mobile_money', 'card', 'bank'],
    currency: 'KES',
  });
}
