import { Resend } from 'resend';

export const CONTACT_RECIPIENT_EMAIL = 'nadilnandinuuni@gmail.com';
export const DEFAULT_FROM_EMAIL = 'Portfolio Contact <contact@nadil.tech>';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_FORM_FILL_MS = 1500;
const MAX_URLS_IN_MESSAGE = 10;

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function stripHeaderChars(value) {
  return String(value ?? '').replace(/[\r\n\0]+/g, ' ').trim();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isAllowedOrigin(originHeader, env = process.env) {
  if (!originHeader) return true;
  let parsed;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'nadil.tech'
    || host === 'www.nadil.tech'
    || host === 'localhost'
    || host === '127.0.0.1'
    || host.endsWith('.vercel.app')
  ) {
    return true;
  }

  const extraOrigins = String(env.CONTACT_ALLOWED_ORIGINS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return extraOrigins.includes(parsed.origin.toLowerCase());
}

function formatSubmissionTimestamp(date) {
  const iso = date.toISOString();
  try {
    const colombo = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'full',
      timeStyle: 'long',
      timeZone: 'Asia/Colombo',
    }).format(date);
    return { display: `${colombo} (${iso})`, iso };
  } catch {
    return { display: iso, iso };
  }
}

export function buildContactEmail({ name, email, message, submittedAt }) {
  const safeSubjectName = stripHeaderChars(name).slice(0, 80);
  const subject = `Portfolio Contact: ${safeSubjectName}`;
  const { display: timestampDisplay } = formatSubmissionTimestamp(submittedAt);

  const text = [
    'New Contact Form Submission — nadil.tech',
    '========================================',
    `Visitor Name: ${name}`,
    `Visitor Email: ${email}`,
    `Submitted At: ${timestampDisplay}`,
    '',
    'Message:',
    message,
  ].join('\n');

  const escapedName = escapeHtml(name);
  const escapedEmail = escapeHtml(email);
  const escapedMessage = escapeHtml(message).replace(/\r?\n/g, '<br />');
  const escapedTime = escapeHtml(timestampDisplay);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#101010;color:#eef3f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#1a1a1a;border:1px solid #2b2b2b;border-radius:14px;overflow:hidden;">
      <div style="padding:20px 24px;border-bottom:1px solid #2b2b2b;background:#151515;">
        <p style="margin:0 0 4px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#7cf03d;font-weight:700;">nadil.tech Portfolio</p>
        <h1 style="margin:0;font-size:20px;color:#ffffff;">New Contact Message</h1>
      </div>
      <div style="padding:24px;">
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:14px;">
          <tr>
            <td style="padding:8px 0;color:#9aa49e;width:130px;vertical-align:top;">Visitor Name</td>
            <td style="padding:8px 0;color:#ffffff;font-weight:600;">${escapedName}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#9aa49e;vertical-align:top;">Visitor Email</td>
            <td style="padding:8px 0;"><a href="mailto:${escapedEmail}" style="color:#7cf03d;text-decoration:none;">${escapedEmail}</a></td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#9aa49e;vertical-align:top;">Submitted At</td>
            <td style="padding:8px 0;color:#d2dbd5;">${escapedTime}</td>
          </tr>
        </table>
        <div style="padding:16px 18px;background:#121212;border:1px solid #2a2a2a;border-left:3px solid #7cf03d;border-radius:10px;">
          <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.1em;text-transform:uppercase;color:#9aa49e;">Message</p>
          <p style="margin:0;font-size:14px;line-height:1.65;color:#eef3f0;">${escapedMessage}</p>
        </div>
        <p style="margin:18px 0 0;font-size:12px;color:#8f9993;">Reply directly to this email to respond to ${escapedName}.</p>
      </div>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}

export async function handleContactRequest(
  request,
  {
    env = process.env,
    createResendClient = (apiKey) => new Resend(apiKey),
    now = () => Date.now(),
  } = {},
) {
  const originHeader = request.headers.get('origin');
  if (!isAllowedOrigin(originHeader, env)) {
    return jsonResponse({ success: false, error: 'Forbidden request origin.' }, 403);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ success: false, error: 'Invalid request payload.' }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse({ success: false, error: 'Invalid request payload.' }, 400);
  }

  // Honeypot spam trap: silently accept without delivering email.
  if (typeof body._honey === 'string' && body._honey.trim().length > 0) {
    return jsonResponse({ success: true }, 200);
  }

  // Minimum human form-fill time check when client timestamp is provided.
  if (body._startedAt !== undefined && body._startedAt !== null && body._startedAt !== '') {
    const startedAt = Number(body._startedAt);
    const elapsed = now() - startedAt;
    if (Number.isFinite(startedAt) && elapsed >= 0 && elapsed < MIN_FORM_FILL_MS) {
      return jsonResponse(
        { success: false, error: 'Submission was too fast. Please wait a moment and try again.' },
        400,
      );
    }
  }

  const name = stripHeaderChars(body.name);
  const emailRaw = String(body.email ?? '').trim();
  const message = String(body.message ?? '').trim();

  if (!name || name.length > 120) {
    return jsonResponse({ success: false, error: 'Please enter your name (1–120 characters).' }, 400);
  }

  if (
    !emailRaw
    || emailRaw.length > 254
    || /[\r\n\0]/.test(emailRaw)
    || !EMAIL_REGEX.test(emailRaw)
  ) {
    return jsonResponse({ success: false, error: 'Please enter a valid email address.' }, 400);
  }

  if (!message || message.length > 10000) {
    return jsonResponse({ success: false, error: 'Please enter your message (1–10,000 characters).' }, 400);
  }

  const urlCount = (message.match(/https?:\/\//gi) || []).length;
  if (urlCount > MAX_URLS_IN_MESSAGE) {
    return jsonResponse({ success: false, error: 'Message contains too many links.' }, 400);
  }

  const apiKey = String(env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    console.error('Contact API error: RESEND_API_KEY is not configured.');
    return jsonResponse(
      { success: false, error: 'Contact email delivery is not configured yet. Please email me directly.' },
      503,
    );
  }

  const fromEmail = stripHeaderChars(env.CONTACT_FROM_EMAIL || DEFAULT_FROM_EMAIL) || DEFAULT_FROM_EMAIL;
  const submittedAt = new Date(now());
  const { subject, text, html } = buildContactEmail({
    name,
    email: emailRaw,
    message,
    submittedAt,
  });

  try {
    const resend = createResendClient(apiKey);
    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to: [CONTACT_RECIPIENT_EMAIL],
      replyTo: emailRaw,
      subject,
      text,
      html,
    });

    if (error || !data?.id) {
      console.error('Contact API Resend delivery error:', error?.message || error || 'Missing email ID');
      return jsonResponse(
        { success: false, error: 'Unable to deliver your message right now. Please try again later or email me directly.' },
        502,
      );
    }

    return jsonResponse({ success: true, id: data.id }, 200);
  } catch (err) {
    console.error('Contact API unexpected error:', err?.message || err);
    return jsonResponse(
      { success: false, error: 'Unable to deliver your message right now. Please try again later or email me directly.' },
      502,
    );
  }
}

export async function POST(request) {
  return handleContactRequest(request);
}
