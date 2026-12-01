# Contact form email

The form supports three delivery paths, checked in this order:

1. **`MAIL_ENDPOINT`** in `index.html` — a URL that receives the submission and sends the
   email. This is what makes automatic sending work on GitHub Pages.
2. **`POST /api/contact`** on this project's own server (`server.js`) — used when the page is
   served by the Node process and `MAIL_ENDPOINT` is empty.
3. **A pre-filled mail draft** — the fallback when neither of the above exists.

Every path addresses the message to **yao1mqz@gmail.com** (or `CONTACT_TO`) and puts the
visitor's address in `Reply-To`, so replying goes straight back to them.

## Option A — Google Apps Script (works on GitHub Pages)

Runs on the recipient's own Google account. No form service, no hosting bill, no extra signup.

1. Sign in as `yao1mqz@gmail.com` and open <https://script.new>.
2. Replace the starter code with [`apps-script/Code.gs`](apps-script/Code.gs) and save.
3. **Deploy → New deployment → gear icon → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Copy the deployment URL (it ends in `/exec`).
5. Open the URL in a browser once: it should answer `{"ok":true,...}`.
6. Put that URL in `index.html`:

   ```js
   const MAIL_ENDPOINT = 'https://script.google.com/macros/s/AKfy.../exec';
   ```

7. Commit and push. Submitting the form now emails the inbox automatically.

Notes:

- The page cannot read the reply (Apps Script sends no CORS headers), so a submission is
  fire-and-forget: the visitor sees the success message once the request leaves the browser.
  If the deployment URL is wrong, the page still shows success, so test the URL once in a
  browser before wiring it in.
- "Anyone" access is required for a public page, which means the URL is public too. The
  honeypot and Google's consumer quota (100 recipients/day) bound the abuse. Re-deploy to get
  a fresh URL if it is ever spammed.

## Option B — Node relay (verified delivery)

`server.js` serves the site and sends over SMTP, so the page can confirm the send.

```bash
cp .env.example .env      # then edit .env
npm install
npm start                 # http://localhost:3000
```

| Variable | Meaning |
| --- | --- |
| `CONTACT_TO` | Inbox that receives inquiries. Defaults to `yao1mqz@gmail.com`. |
| `SMTP_USER` | The sending mailbox. |
| `SMTP_PASS` | App password for that mailbox (Gmail: <https://myaccount.google.com/apppasswords>). |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Default to `smtp.gmail.com` / `465` / `true`. |
| `MAIL_FROM` | Optional From address. Defaults to `SMTP_USER`. |
| `PORT` | HTTP port, default `3000`. |

Check it without sending:

```bash
curl -s localhost:3000/healthz
# {"ok":true,"mail":true,"recipient":"yao1mqz@gmail.com"}
```

If `mail` is `false`, the form returns HTTP 503 and the page offers a pre-filled draft
instead of claiming the message was delivered.

## Testing the relay locally

Point it at a throwaway SMTP sink and post a message:

```bash
PORT=3111 SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_SECURE=false \
SMTP_USER=test@example.com SMTP_PASS=secret node server.js

curl -s -X POST localhost:3111/api/contact \
  -H 'Content-Type: application/json' \
  -d '{"name":"Test","email":"visitor@example.com","phone":"555","project":"renovation","message":"Hello"}'
# {"ok":true}
```

## Changing the destination

Set `CONTACT_TO` in `.env` (Option B) or `var CONTACT_TO` in `Code.gs` (Option A). The
footer's public address is separate: it is the `mailto:` link inside `index.html`.
