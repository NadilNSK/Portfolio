import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { sendContactMessage } from '../src/lib/contact.js';

test('Contact renders two-column form + info card with working links', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  try {
    const { default: Contact } = await server.ssrLoadModule('/src/components/Contact.jsx');
    const { heroData } = await server.ssrLoadModule('/src/data/portfolioData.js');
    const html = renderToStaticMarkup(React.createElement(Contact));

    assert.equal((html.match(/<section\b/g) || []).length, 1);
    assert.match(html, /<section class="contact" id="contact"/);
    assert.match(html, /Contact <span>Me<\/span>/);
    assert.match(html, /Have a project in mind or want to connect\? Feel free to reach out\./);

    for (const id of ['contact-name', 'contact-email', 'contact-message']) {
      assert.ok(html.includes(`id="${id}"`), `form includes #${id}`);
      assert.ok(html.includes(`for="${id}"`), `form labels #${id}`);
    }
    assert.match(html, /name="_honey"/);
    assert.match(html, /Send Message/);
    assert.match(html, /class="contact-info-wrap"/);

    assert.match(html, /href="mailto:nadilnandinuuni@gmail\.com"/);
    assert.match(html, /href="tel:\+94766734044"/);
    assert.match(html, />0766734044</);
    assert.match(html, /href="https:\/\/github\.com\/NadilNSK\/Portfolio" target="_blank" rel="noopener noreferrer"/);

    const linkedIn = heroData.socials.find((s) => s.icon.includes('linkedin')).link;
    const escaped = linkedIn.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    assert.match(html, new RegExp(`href="${escaped}" target="_blank" rel="noopener noreferrer"`));

    assert.doesNotMatch(html, /location|working hours|09:00/i);
  } finally {
    await server.close();
  }
});

test('sendContactMessage submits trimmed Name, Email, Message to /api/contact', async () => {
  let body;
  await sendContactMessage(
    { name: ' Visitor ', email: ' v@example.com ', message: ' Hello ', _honey: '' },
    {
      fetchImpl: async (url, options) => {
        assert.equal(url, '/api/contact');
        body = JSON.parse(options.body);
        return { ok: true, json: async () => ({ success: true, id: 'msg_1' }) };
      },
    },
  );
  assert.deepEqual(body, {
    name: 'Visitor',
    email: 'v@example.com',
    message: 'Hello',
    _honey: '',
  });
});
