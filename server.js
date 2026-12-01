import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/** Minimal .env reader so the project needs no dotenv dependency. */
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const rawLine of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && !(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT || 3000);
const CONTACT_TO = process.env.CONTACT_TO || 'yao1mqz@gmail.com';
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_SECURE = process.env.SMTP_SECURE
  ? process.env.SMTP_SECURE === 'true'
  : SMTP_PORT === 465;
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const MAIL_FROM = process.env.MAIL_FROM || SMTP_USER || CONTACT_TO;
const MAIL_CONFIGURED = Boolean(process.env.SMTP_URL || (SMTP_USER && SMTP_PASS));

const PROJECT_LABELS = {
  residential: 'Residential Construction',
  commercial: 'Commercial Building',
  renovation: 'Renovation Project',
  electric: 'Electrical',
  other: 'Other'
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  if (process.env.SMTP_URL) {
    transporter = nodemailer.createTransport(process.env.SMTP_URL);
  } else if (SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: { user: SMTP_USER, pass: SMTP_PASS }
    });
  }
  return transporter;
}

/* Simple per-IP throttle: 5 submissions per 10 minutes. */
const submissions = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (submissions.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  submissions.set(ip, recent);
  return recent.length > MAX_PER_WINDOW;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('payload_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseBody(raw, contentType) {
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(raw || '{}');
    } catch {
      return null;
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

function buildMessage(data) {
  const name = data.name.trim().slice(0, 100);
  const email = data.email.trim().slice(0, 254);
  const phone = (data.phone || '').trim().slice(0, 30);
  const project = PROJECT_LABELS[data.project] || 'Not specified';
  const message = data.message.trim().slice(0, 5000);

  const subject = `Website inquiry: ${project} | ${name}`;
  const text = [
    `Name: ${name}`,
    `Email: ${email}`,
    `Phone: ${phone || '(not given)'}`,
    `Project type: ${project}`,
    '',
    message
  ].join('\n');

  const html = `
    <h2 style="margin:0 0 16px">New website inquiry</h2>
    <table cellpadding="6" style="border-collapse:collapse;font-family:Segoe UI,Arial,sans-serif;font-size:14px">
      <tr><td><strong>Name</strong></td><td>${escapeHtml(name)}</td></tr>
      <tr><td><strong>Email</strong></td><td>${escapeHtml(email)}</td></tr>
      <tr><td><strong>Phone</strong></td><td>${escapeHtml(phone || '(not given)')}</td></tr>
      <tr><td><strong>Project</strong></td><td>${escapeHtml(project)}</td></tr>
    </table>
    <p style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;white-space:pre-wrap">${escapeHtml(message)}</p>
  `;

  return { name, email, subject, text, html };
}

async function handleContact(req, res) {
  const ip =
    (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket.remoteAddress ||
    'unknown';

  if (isRateLimited(ip)) {
    sendJson(res, 429, { ok: false, error: 'Too many messages. Please try again later.' });
    return;
  }

  const raw = await readBody(req);
  const data = parseBody(raw, req.headers['content-type'] || '');
  if (!data || typeof data !== 'object') {
    sendJson(res, 400, { ok: false, error: 'Malformed request.' });
    return;
  }

  // Honeypot: real visitors never fill the hidden "company" field.
  if (typeof data.company === 'string' && data.company.trim() !== '') {
    sendJson(res, 200, { ok: true });
    return;
  }

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const message = typeof data.message === 'string' ? data.message.trim() : '';

  if (name.length < 1 || name.length > 100) {
    sendJson(res, 400, { ok: false, error: 'Please enter your name.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
    return;
  }
  if (message.length < 1 || message.length > 5000) {
    sendJson(res, 400, { ok: false, error: 'Please include a message (up to 5000 characters).' });
    return;
  }

  const mailer = getTransporter();
  if (!mailer) {
    console.warn('[contact] SMTP is not configured; refusing to drop the message.');
    sendJson(res, 503, { ok: false, error: 'The email sender is not configured yet.' });
    return;
  }

  const { subject, text, html } = buildMessage({ ...data, name, email, message });

  try {
    await mailer.sendMail({
      from: `"HomeStead Remodeling website" <${MAIL_FROM}>`,
      to: CONTACT_TO,
      replyTo: `"${name}" <${email}>`,
      subject,
      text,
      html
    });
    console.log(`[contact] sent inquiry from ${email} to ${CONTACT_TO}`);
    sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('[contact] send failed:', error.message);
    sendJson(res, 502, { ok: false, error: 'The message could not be sent right now.' });
  }
}

/* Files that belong to the server, not to the website. */
const PRIVATE_FILES = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'EMAIL_SETUP.md'
]);

function serveStatic(req, res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  let decoded;
  try {
    decoded = decodeURIComponent(requested);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (decoded.split('/').includes('..')) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  const relative = decoded.replace(/^\/+/, '');
  const filePath = path.resolve(ROOT, relative);
  if (
    !filePath.startsWith(ROOT + path.sep) ||
    relative.startsWith('node_modules/') ||
    PRIVATE_FILES.has(relative)
  ) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile() || path.basename(filePath).startsWith('.')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (pathname === '/api/contact') {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
      return;
    }
    handleContact(req, res).catch((error) => {
      console.error('[contact] unexpected error:', error.message);
      if (!res.headersSent) {
        sendJson(res, error.message === 'payload_too_large' ? 413 : 500, {
          ok: false,
          error: 'The message could not be processed.'
        });
      }
    });
    return;
  }

  if (pathname === '/healthz') {
    sendJson(res, 200, { ok: true, mail: MAIL_CONFIGURED, recipient: CONTACT_TO });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Site running on http://localhost:${PORT}`);
  console.log(
    MAIL_CONFIGURED
      ? `Contact form will email ${CONTACT_TO} through ${process.env.SMTP_URL ? 'SMTP_URL' : SMTP_HOST}`
      : 'Contact form email is NOT configured yet — set SMTP_USER and SMTP_PASS (see EMAIL_SETUP.md)'
  );
});
