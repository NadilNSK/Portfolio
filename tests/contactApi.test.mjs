import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTACT_RECIPIENT_EMAIL,
  DEFAULT_FROM_EMAIL,
  handleContactRequest,
} from '../api/contact.js';

function makeRequest(body, { origin = 'https://nadil.tech' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (origin !== null) headers.origin = origin;
  return new Request('https://nadil.tech/api/contact', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

test('sends email via Resend to fixed recipient with Reply-To, timestamp, and HTML escaping', async () => {
  const sentPayloads = [];
  const fixedNow = Date.UTC(2026, 11, 17, 6, 30, 0);

  const response = await handleContactRequest(
    makeRequest({
      name: 'Alice <script>alert(1)</script>',
      email: 'alice@example.com',
      message: 'Hello Nadil,\nLet us build something & deploy!',
      to: 'attacker@evil.com',
      _honey: '',
      _startedAt: fixedNow - 5000,
    }),
    {
      env: {
        RESEND_API_KEY: 're_test_key',
        CONTACT_FROM_EMAIL: 'Portfolio Contact <contact@nadil.tech>',
      },
      now: () => fixedNow,
      createResendClient: (apiKey) => {
        assert.equal(apiKey, 're_test_key');
        return {
          emails: {
            async send(payload) {
              sentPayloads.push(payload);
              return { data: { id: 're_msg_001' }, error: null };
            },
          },
        };
      },
    },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, id: 're_msg_001' });
  assert.equal(sentPayloads.length, 1);

  const email = sentPayloads[0];
  assert.equal(email.from, DEFAULT_FROM_EMAIL);
  assert.deepEqual(email.to, [CONTACT_RECIPIENT_EMAIL]);
  assert.equal(email.replyTo, 'alice@example.com');
  assert.match(email.subject, /Portfolio Contact: Alice/);
  assert.match(email.text, /Visitor Name: Alice/);
  assert.match(email.text, /Visitor Email: alice@example\.com/);
  assert.match(email.text, /2026-12-17T06:30:00\.000Z/);
  assert.doesNotMatch(email.html, /<script>/);
  assert.match(email.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(email.html, /Let us build something &amp; deploy!/);
});

test('spam protection: honeypot drops silently without sending, fast submits and link floods are rejected', async () => {
  let sendCalled = false;
  const fixedNow = 1700000010000;
  const deps = {
    env: { RESEND_API_KEY: 're_test_key' },
    now: () => fixedNow,
    createResendClient: () => ({
      emails: {
        async send() {
          sendCalled = true;
          return { data: { id: 'should_not_send' }, error: null };
        },
      },
    }),
  };

  // Honeypot filled
  const honeyRes = await handleContactRequest(
    makeRequest({ name: 'Bot', email: 'bot@example.com', message: 'Buy now', _honey: 'spam-value' }),
    deps,
  );
  assert.equal(honeyRes.status, 200);
  assert.deepEqual(await honeyRes.json(), { success: true });
  assert.equal(sendCalled, false);

  // Too-fast submission (< 1.5s)
  const fastRes = await handleContactRequest(
    makeRequest({ name: 'Bot', email: 'bot@example.com', message: 'Fast', _startedAt: fixedNow - 200 }),
    deps,
  );
  assert.equal(fastRes.status, 400);
  assert.equal(sendCalled, false);

  // Excessive URLs
  const spamLinks = Array.from({ length: 11 }, (_, i) => `https://spam${i}.example.com`).join(' ');
  const linksRes = await handleContactRequest(
    makeRequest({ name: 'Bot', email: 'bot@example.com', message: spamLinks, _startedAt: fixedNow - 5000 }),
    deps,
  );
  assert.equal(linksRes.status, 400);
  assert.equal(sendCalled, false);

  // Disallowed external origin
  const originRes = await handleContactRequest(
    makeRequest(
      { name: 'Visitor', email: 'v@example.com', message: 'Hi', _startedAt: fixedNow - 5000 },
      { origin: 'https://evil-site.example' },
    ),
    deps,
  );
  assert.equal(originRes.status, 403);
  assert.equal(sendCalled, false);
});

test('validates required fields, email format, missing API key, and Resend failure cleanly', async () => {
  const fixedNow = 1700000010000;

  const badEmail = await handleContactRequest(
    makeRequest({ name: 'Visitor', email: 'not-valid', message: 'Hello', _startedAt: fixedNow - 5000 }),
    { env: { RESEND_API_KEY: 're_test_key' }, now: () => fixedNow },
  );
  assert.equal(badEmail.status, 400);

  const missingKey = await handleContactRequest(
    makeRequest({ name: 'Visitor', email: 'v@example.com', message: 'Hello', _startedAt: fixedNow - 5000 }),
    { env: {}, now: () => fixedNow },
  );
  assert.equal(missingKey.status, 503);
  const missingBody = await missingKey.json();
  assert.equal(missingBody.success, false);
  assert.doesNotMatch(missingBody.error, /RESEND_API_KEY/);

  const resendError = await handleContactRequest(
    makeRequest({ name: 'Visitor', email: 'v@example.com', message: 'Hello', _startedAt: fixedNow - 5000 }),
    {
      env: { RESEND_API_KEY: 're_test_key' },
      now: () => fixedNow,
      createResendClient: () => ({
        emails: {
          async send() {
            return { data: null, error: { message: 'Domain not verified' } };
          },
        },
      }),
    },
  );
  assert.equal(resendError.status, 502);
  const errorBody = await resendError.json();
  assert.equal(errorBody.success, false);
});
