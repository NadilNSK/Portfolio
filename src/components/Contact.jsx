import { useEffect, useRef, useState } from 'react';
import { CONTACT_EMAIL, sendContactMessage, validateContactFields } from '../lib/contact';
import { heroData } from '../data/portfolioData';

const CONTACT_PHONE_DISPLAY = '0766734044';
const CONTACT_PHONE_TEL = '+94766734044';
const GITHUB_URL = 'https://github.com/NadilNSK/Portfolio';
const LINKEDIN_URL = heroData.socials.find((social) => social.icon.includes('linkedin'))?.link || '';

const contactItems = [
  {
    id: 'email',
    label: 'Email',
    value: CONTACT_EMAIL,
    href: `mailto:${CONTACT_EMAIL}`,
    icon: 'bx bx-envelope',
  },
  {
    id: 'phone',
    label: 'Phone',
    value: CONTACT_PHONE_DISPLAY,
    href: `tel:${CONTACT_PHONE_TEL}`,
    icon: 'bx bx-phone',
  },
  {
    id: 'github',
    label: 'GitHub',
    value: 'github.com/NadilNSK/Portfolio',
    href: GITHUB_URL,
    icon: 'bx bxl-github',
    external: true,
  },
  LINKEDIN_URL && {
    id: 'linkedin',
    label: 'LinkedIn',
    value: 'Nadil Nandinu',
    href: LINKEDIN_URL,
    icon: 'bx bxl-linkedin',
    external: true,
  },
].filter(Boolean);

export default function Contact() {
  const [status, setStatus] = useState({ type: 'idle', message: '' });
  const requestRef = useRef(null);
  const formStartedAtRef = useRef(0);

  useEffect(() => {
    formStartedAtRef.current = Date.now();
    return () => requestRef.current?.abort();
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (requestRef.current) return;
    const form = event.currentTarget;
    const fields = {
      ...Object.fromEntries(new FormData(form)),
      _startedAt: formStartedAtRef.current,
    };
    const validation = validateContactFields(fields);
    if (!validation.valid) {
      setStatus({ type: 'error', message: validation.error });
      return;
    }
    const request = new AbortController();
    requestRef.current = request;
    let timedOut = false;
    const timeout = window.setTimeout(() => { timedOut = true; request.abort(); }, 20000);
    setStatus({ type: 'sending', message: 'Sending your message…' });
    try {
      await sendContactMessage(fields, { signal: request.signal });
      if (request.signal.aborted) return;
      form.reset();
      formStartedAtRef.current = Date.now();
      setStatus({ type: 'success', message: 'Your message was sent successfully. Thank you for getting in touch!' });
    } catch (error) {
      if (request.signal.aborted && !timedOut) return;
      setStatus({
        type: 'error',
        message: timedOut
          ? 'The request timed out, so delivery could not be confirmed. Please email me directly.'
          : error instanceof TypeError
            ? 'Unable to connect. Please check your connection or email me directly.'
            : error.message || 'Your message could not be submitted. Please try again later.',
      });
    } finally {
      clearTimeout(timeout);
      if (requestRef.current === request) requestRef.current = null;
    }
  };

  return (
    <section className="contact" id="contact" aria-labelledby="contact-heading">
      <div className="contact-shell">
        <div className="contact-panel">
          <div className="contact-panel-inner">
            <span className="contact-eyebrow">Get In Touch</span>
            <h2 className="heading" id="contact-heading">Contact <span>Me</span></h2>
            <p className="contact-intro">
              Have a project in mind or want to connect? Feel free to reach out.
            </p>

            <form className="contact-form" onSubmit={handleSubmit} aria-busy={status.type === 'sending'}>
              <div className="contact-field">
                <label htmlFor="contact-name">Name</label>
                <input
                  id="contact-name"
                  type="text"
                  name="name"
                  placeholder="Your name"
                  autoComplete="name"
                  maxLength="120"
                  required
                />
              </div>
              <div className="contact-field">
                <label htmlFor="contact-email">Email</label>
                <input
                  id="contact-email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  maxLength="254"
                  required
                />
              </div>
              <input className="contact-honeypot" type="text" name="_honey" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <div className="contact-field">
                <label htmlFor="contact-message">Message</label>
                <textarea
                  id="contact-message"
                  name="message"
                  rows="5"
                  placeholder="Tell me about your project or idea…"
                  maxLength="10000"
                  required
                ></textarea>
              </div>
              <button type="submit" className="btn contact-submit" disabled={status.type === 'sending'}>
                <span>{status.type === 'sending' ? 'Sending…' : 'Send Message'}</span>
                <i className={status.type === 'sending' ? 'bx bx-loader-alt bx-spin' : 'bx bx-send'} aria-hidden="true" />
              </button>
              <p className={`contact-status ${status.type}`} role="status" aria-live="polite" aria-atomic="true">
                {status.message}
                {status.type === 'error' && <> <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></>}
              </p>
            </form>
          </div>
        </div>

        <div className="contact-info-wrap">
          <aside className="contact-info" aria-labelledby="contact-info-heading">
            <h3 id="contact-info-heading" className="contact-info-title">Contact <span>Info</span></h3>
            <p className="contact-info-sub">Reach me directly through any of these channels.</p>
            <ul className="contact-info-list">
              {contactItems.map((item, index) => (
                <li key={item.id} style={{ '--item-delay': `${220 + index * 90}ms` }}>
                  <a
                    className="contact-info-link"
                    href={item.href}
                    {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    aria-label={`${item.label}: ${item.value}${item.external ? ' (opens in a new tab)' : ''}`}
                  >
                    <span className="contact-info-icon" aria-hidden="true">
                      <i className={item.icon} />
                    </span>
                    <span className="contact-info-text">
                      <span className="contact-info-label">{item.label}</span>
                      <span className="contact-info-value">{item.value}</span>
                    </span>
                    <i
                      className={`contact-info-arrow bx ${item.external ? 'bx-link-external' : 'bx-right-arrow-alt'}`}
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </div>
    </section>
  );
}
