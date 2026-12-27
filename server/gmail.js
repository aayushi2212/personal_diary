/**
 * Gmail REST API email sender for Forgot Password OTP verification.
 *
 * NOTE: Gmail's `users.messages.send` endpoint requires OAuth 2.0 credentials
 * (Google does not permit sending Gmail solely with a bare API key).
 * Configure these environment variables in production (e.g., Render):
 *   - GMAIL_CLIENT_ID
 *   - GMAIL_CLIENT_SECRET
 *   - GMAIL_REFRESH_TOKEN
 *   - GMAIL_SENDER_EMAIL   (the Gmail address sending the OTP)
 *   - GMAIL_API_KEY        (optional, passed as `?key=` if configured)
 *
 * When Gmail credentials are not set (local development), the OTP is logged
 * to the server console so you can test the flow immediately.
 */

function toBase64Url(input) {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function getGmailAccessToken() {
  if (process.env.GMAIL_ACCESS_TOKEN) {
    return process.env.GMAIL_ACCESS_TOKEN.trim();
  }

  const clientId = process.env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN?.trim();

  if (!clientId || !clientSecret || !refreshToken) {
    return null;
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      `Failed to refresh Gmail OAuth token: ${tokenData.error_description || tokenData.error || tokenRes.status}`
    );
  }

  return tokenData.access_token;
}

export async function sendOtpEmail({ toEmail, otp }) {
  const senderEmail = process.env.GMAIL_SENDER_EMAIL?.trim() || 'me';
  const apiKey = process.env.GMAIL_API_KEY?.trim() || '';
  const accessToken = await getGmailAccessToken();

  const subject = 'Your Hearthbound Diary Password Reset OTP';
  const textBody = [
    'Hello,',
    '',
    `Your one-time verification code (OTP) to reset your Hearthbound Diary password is:`,
    '',
    `    ${otp}`,
    '',
    `This code is strictly bound to ${toEmail} and expires in 10 minutes.`,
    'If you did not request a password reset, you can safely ignore this email.',
    '',
    '— Hearthbound Diary',
  ].join('\n');

  if (!accessToken) {
    console.log(
      `[DEV EMAIL] Gmail OAuth credentials not set. OTP for ${toEmail}: ${otp}`
    );
    return {
      sent: true,
      mode: 'console',
      toEmail,
      messageId: `dev-${Date.now()}`,
      sentAt: new Date().toISOString(),
    };
  }

  const rawMime = [
    `From: Hearthbound Diary <${senderEmail}>`,
    `To: ${toEmail}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    textBody,
  ].join('\r\n');

  const endpoint = new URL(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
  );
  if (apiKey) {
    endpoint.searchParams.set('key', apiKey);
  }

  const res = await fetch(endpoint.toString(), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: toBase64Url(rawMime),
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `Gmail API send failed (${res.status}): ${data.error?.message || 'Unknown error'}`
    );
  }

  return {
    sent: true,
    mode: 'gmail',
    toEmail,
    messageId: data.id || '',
    sentAt: new Date().toISOString(),
  };
}
