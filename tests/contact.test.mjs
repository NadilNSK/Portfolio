import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTACT_EMAIL,
  CONTACT_ENDPOINT,
  isValidEmail,
  sendContactMessage,
  validateContactFields,
} from '../src/lib/contact.js';

const fields = Object.freeze({
  name: '  Portfolio Visitor  ',
  email: '  visitor@example.com  ',
  message: '  Please contact me about a project.  ',
  _honey: '',
  _startedAt: 1700000000000,
});

const reply = (body, { ok = true, status = 200 } = {}) => ({
  ok,
  status,
  json: async () => body,
});

test('validates required contact fields and email format', () => {
  assert.equal(isValidEmail('visitor@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail('bad@nodomain'), false);
  assert.equal(isValidEmail('a@b.com\r\nBcc:evil@example.com'), false);

  assert.equal(validateContactFields(fields).valid, true);
  assert.equal(validateContactFields({ ...fields, name: '   ' }).valid, false);
  assert.equal(validateContactFields({ ...fields, email: 'not-an-email' }).valid, false);
  assert.equal(validateContactFields({ ...fields, message: '' }).valid, false);
});

test('posts sanitized payload to /api/contact and leaves input unchanged', async () => {
  const original = { ...fields };
  const controller = new AbortController();
  let calls = 0;

  const result = await sendContactMessage(fields, {
    signal: controller.signal,
    fetchImpl: async (url, options) => {
      calls++;
      assert.equal(CONTACT_EMAIL, 'nadilnandinuuni@gmail.com');
      assert.equal(CONTACT_ENDPOINT, '/api/contact');
      assert.equal(url, '/api/contact');
      assert.equal(options.method, 'POST');
      assert.deepEqual(options.headers, { 'Content-Type': 'application/json', Accept: 'application/json' });
      assert.equal(options.signal, controller.signal);
      assert.deepEqual(JSON.parse(options.body), {
        name: 'Portfolio Visitor',
        email: 'visitor@example.com',
        message: 'Please contact me about a project.',
        _honey: '',
        _startedAt: 1700000000000,
      });
      return reply({ success: true, id: 'email_123' });
    },
  });

  assert.equal(calls, 1);
  assert.deepEqual(result, { success: true, id: 'email_123' });
  assert.deepEqual(fields, original);
});

test('rejects non-2xx, unconfirmed payloads, and malformed JSON', async (t) => {
  await t.test('non-2xx surfaces server error message', async () => {
    await assert.rejects(
      sendContactMessage(fields, {
        fetchImpl: async () => reply({ success: false, error: 'Unable to deliver right now.' }, { ok: false, status: 502 }),
      }),
      /Unable to deliver right now/,
    );
  });

  await t.test('non-2xx even with claimed success', async () => {
    await assert.rejects(
      sendContactMessage(fields, { fetchImpl: async () => reply({ success: true }, { ok: false, status: 500 }) }),
      /could not be submitted/i,
    );
  });

  await t.test('invalid JSON is rejected', async () => {
    await assert.rejects(
      sendContactMessage(fields, {
        fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('Not JSON'); } }),
      }),
      /unexpected response/i,
    );
  });

  for (const body of [{}, { success: false }, { success: 'true' }, { success: 1 }, null]) {
    await t.test(`rejects unconfirmed payload ${JSON.stringify(body)}`, async () => {
      await assert.rejects(
        sendContactMessage(fields, { fetchImpl: async () => reply(body) }),
        /could not be submitted/i,
      );
    });
  }
});

test('network errors propagate unchanged and abort signal reaches fetch', async (t) => {
  await t.test('network failure propagates', async () => {
    const failure = new TypeError('Network unavailable');
    await assert.rejects(
      sendContactMessage(fields, { fetchImpl: async () => { throw failure; } }),
      (error) => error === failure,
    );
  });

  await t.test('abort signal cancels pending request', async () => {
    const controller = new AbortController();
    let receivedSignal;
    const pending = sendContactMessage(fields, {
      signal: controller.signal,
      fetchImpl: (url, options) => new Promise((resolve, reject) => {
        receivedSignal = options.signal;
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      }),
    });
    const rejection = assert.rejects(pending, (error) => error.name === 'AbortError');
    controller.abort();
    await rejection;
    assert.equal(receivedSignal, controller.signal);
  });
});
