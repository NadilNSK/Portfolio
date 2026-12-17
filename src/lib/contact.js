export const CONTACT_EMAIL = 'nadilnandinuuni@gmail.com';
export const CONTACT_ENDPOINT = '/api/contact';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email) {
  const clean = String(email ?? '').trim();
  return clean.length > 0 && clean.length <= 254 && !/[\r\n\0]/.test(clean) && EMAIL_REGEX.test(clean);
}

export function validateContactFields(fields) {
  const name = String(fields?.name ?? '').trim();
  const email = String(fields?.email ?? '').trim();
  const message = String(fields?.message ?? '').trim();

  if (!name) {
    return { valid: false, error: 'Please enter your name.' };
  }
  if (name.length > 120) {
    return { valid: false, error: 'Name must be 120 characters or fewer.' };
  }
  if (!isValidEmail(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!message) {
    return { valid: false, error: 'Please enter your message.' };
  }
  if (message.length > 10000) {
    return { valid: false, error: 'Message must be 10,000 characters or fewer.' };
  }

  return { valid: true, error: '' };
}

export async function sendContactMessage(fields, { signal, fetchImpl = fetch } = {}) {
  const clean = (value) => String(value ?? '').trim();
  const validation = validateContactFields(fields);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const payload = {
    name: clean(fields.name),
    email: clean(fields.email),
    message: clean(fields.message),
    _honey: String(fields._honey ?? ''),
  };

  if (fields._startedAt !== undefined && fields._startedAt !== null) {
    payload._startedAt = Number(fields._startedAt);
  }

  const response = await fetchImpl(CONTACT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    signal,
    body: JSON.stringify(payload),
  });

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The message service returned an unexpected response. Please try again later.');
  }

  if (!response.ok || result?.success !== true) {
    throw new Error(
      result?.error || 'Your message could not be submitted. Please try again later or email me directly.',
    );
  }

  return result;
}
