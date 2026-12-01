/**
 * HomeStead Remodeling — contact form receiver for GitHub Pages.
 *
 * Sends every inquiry to CONTACT_TO with the visitor's address in Reply-To,
 * so replying goes straight back to them. Runs on the recipient's own Google
 * account (no form service, no server to maintain, no extra signup).
 *
 * Deploy:
 *   1. Open https://script.new (signed in as yao1mqz@gmail.com).
 *   2. Replace the starter code with this file and save.
 *   3. Deploy > New deployment > gear icon > Web app.
 *        Execute as: Me
 *        Who has access: Anyone
 *   4. Copy the /exec URL and paste it into MAIL_ENDPOINT in index.html.
 *
 * "Anyone" is required because the page is public. That means the URL can be
 * used by strangers too — the honeypot below plus Google's daily mail quota
 * (100 recipients/day for consumer accounts) keeps the damage small. Rotate
 * the deployment if the URL is ever abused.
 */

var CONTACT_TO = 'yao1mqz@gmail.com';

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return respond({ ok: false, error: 'empty request' });
    }

    var data = JSON.parse(e.postData.contents);

    // Honeypot: the real form never fills this in.
    if (data.company) {
      return respond({ ok: true });
    }

    var name = clean(data.name, 100);
    var email = clean(data.email, 254);
    var phone = clean(data.phone, 30);
    var project = clean(data.project, 60);
    var message = clean(data.message, 5000);

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !message) {
      return respond({ ok: false, error: 'invalid submission' });
    }

    var lines = [
      'Name: ' + name,
      'Email: ' + email,
      'Phone: ' + (phone || '(not given)'),
      'Project type: ' + (project || 'Not specified'),
      '',
      message
    ];

    MailApp.sendEmail({
      to: CONTACT_TO,
      replyTo: email,
      name: 'HomeStead Remodeling website',
      subject: 'Website inquiry: ' + (project || 'General') + ' | ' + name,
      body: lines.join('\n'),
      htmlBody:
        '<h2 style="margin:0 0 16px">New website inquiry</h2>' +
        '<table cellpadding="6" style="border-collapse:collapse;font-family:Segoe UI,Arial,sans-serif;font-size:14px">' +
        '<tr><td><strong>Name</strong></td><td>' + escapeHtml(name) + '</td></tr>' +
        '<tr><td><strong>Email</strong></td><td>' + escapeHtml(email) + '</td></tr>' +
        '<tr><td><strong>Phone</strong></td><td>' + escapeHtml(phone || '(not given)') + '</td></tr>' +
        '<tr><td><strong>Project</strong></td><td>' + escapeHtml(project || 'Not specified') + '</td></tr>' +
        '</table>' +
        '<p style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;white-space:pre-wrap">' +
        escapeHtml(message) + '</p>'
    });

    return respond({ ok: true });
  } catch (error) {
    return respond({ ok: false, error: String(error) });
  }
}

/** Visiting the URL in a browser confirms the deployment is live. */
function doGet() {
  return respond({ ok: true, note: 'POST contact form submissions here.' });
}

function clean(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function respond(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
