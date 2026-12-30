# Inbound email for "reply to log hours" (free)

Reminder emails go out through Resend with a `Reply-To` of
`log+<secret token>@REPLY_EMAIL_DOMAIN`. This Cloudflare Email Worker receives
those replies and sends the plain text to `POST /api/inbound/email`, signed with
`INBOUND_EMAIL_SECRET`. Cloudflare Email Routing and Workers are free.

You need a domain (or subdomain) whose DNS is on Cloudflare, e.g. `reply.keepcover.example.org`.

1. Generate a secret: `openssl rand -hex 32`. Put it in the app's environment as
   `INBOUND_EMAIL_SECRET`, and set `REPLY_EMAIL_DOMAIN=reply.keepcover.example.org`.
2. In this folder: `npm install`, edit `KEEPCOVER_URL` in `wrangler.toml`, then
   `npx wrangler secret put INBOUND_EMAIL_SECRET` (paste the same secret) and `npm run deploy`.
3. Cloudflare dashboard → your domain → **Email → Email Routing** → enable it for the
   reply subdomain → **Routing rules → Catch-all** → action **Send to a Worker** →
   `keepcover-inbound-email`.
4. Test: send a reminder (`npm run reminders:run`), reply "2 work" from the member's mailbox,
   and check that a confirmation email arrives and the entry shows in History.

Security: the app accepts a reply only if the signature is valid (and less than
10 minutes old), the token in the To address belongs to a member, **and** the
From address is that member's email. Auto-replies are ignored. Everything else
is dropped without an answer, so the address can't be used to send mail to
other people. The raw email text is never stored.

Any other inbound service (Mailgun routes, Postmark inbound, SendGrid parse) can be
used instead: post the same signed JSON `{ from, to, messageId, text, autoSubmitted }`.
