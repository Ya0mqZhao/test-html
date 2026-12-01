# Contact form email

The contact form posts to `POST /api/contact` on this project's own server. That server
sends the message over SMTP directly to **yao1mqz@gmail.com** (or `CONTACT_TO`), with the
visitor's address in `Reply-To` so a reply goes straight back to them.

No form service, no third-party endpoint, no signup. The only account involved is the
mailbox that sends the message.

## Why this exists

The original page posted to `formspree.io/f/xykzkokp`. That endpoint answers `200 {"ok":true}`,
so it is still live, but it belongs to a Formspree account: the destination address is
wherever that account is registered, the `_cc` field was a placeholder (`abc@123.com`), and
the free plan has a monthly submission cap. Nothing in the repository controls delivery.

## 1. Pick the sending mailbox

Any mailbox that allows SMTP works. The simplest is a Gmail account:

1. Turn on 2-Step Verification for the account.
2. Open <https://myaccount.google.com/apppasswords>.
3. Create an app password named "HomeStead website" and copy the 16 characters.

Google shows this password once. Do not put it in the repository, in chat, or in a commit.

## 2. Configure and run

```bash
cp .env.example .env      # then edit .env
npm install
npm start                 # http://localhost:3000
```

`.env` values:

| Variable | Meaning |
| --- | --- |
| `CONTACT_TO` | Inbox that receives inquiries. Defaults to `yao1mqz@gmail.com`. |
| `SMTP_USER` | The sending mailbox. |
| `SMTP_PASS` | App password for that mailbox. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Default to `smtp.gmail.com` / `465` / `true`. |
| `MAIL_FROM` | Optional From address. Defaults to `SMTP_USER`. |
| `PORT` | HTTP port, default `3000`. |

Check the configuration without sending anything:

```bash
curl -s localhost:3000/healthz
# {"ok":true,"mail":true,"recipient":"yao1mqz@gmail.com"}
```

If `mail` is `false`, the form returns HTTP 503 and the page offers a pre-filled email link
instead of pretending the message was delivered.

## 3. Hosting

GitHub Pages only serves static files, so it cannot send mail. The site still works there:
submitting the form opens a ready-to-send draft to `CONTACT_TO` in the visitor's mail app,
with their name, address, phone, project type and message already filled in. For automatic
delivery the folder needs a Node process:

- a small VPS or an always-on home machine (`npm start`, reverse-proxy ports 80/443), or
- any Node host that sets environment variables (Render, Railway, Fly.io, etc.).

Put the SMTP values in the host's environment settings, never in a committed file.

## Changing the destination

Set `CONTACT_TO` in `.env` (or the host's environment). The footer's public address is
separate: it is the `mailto:` link inside `index.html`.

## Testing the relay locally

Point the server at a throwaway SMTP sink and post a message:

```bash
PORT=3111 SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_SECURE=false \
SMTP_USER=test@example.com SMTP_PASS=secret node server.js

curl -s -X POST localhost:3111/api/contact \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test","email":"visitor@example.com","phone":"555","project":"renovation","message":"Hello"}'
# {"ok":true}
```
