# LeadPilot AI — full-stack pilot CRM

LeadPilot AI is a live SaaS pilot for small home-service businesses. It includes a marketing page, sign-up and password login, protected organization-scoped lead/quote/task CRUD, kanban pipeline, team invitation links and account settings.

## Stack
- HTML/CSS/vanilla JS frontend; Vercel Node.js serverless APIs
- `@vercel/blob` **private** storage; one object per account/record
- Signed, secure, HttpOnly session cookies; scrypt password hashes

## Deploy
1. Create a **Private** Vercel Blob store and connect it to the project, provisioning `BLOB_READ_WRITE_TOKEN`.
2. Set a cryptographically random `SESSION_SECRET` (32+ bytes as hex) in Vercel Environment Variables for production.
3. Deploy all files from repo root to Vercel. Vercel installs `@vercel/blob` automatically.

## Security notes and limits
- Each request verifies its session on the server and derives the tenant identifier from the server-side user record.
- Team invitation links expire after 3 days and use random codes.
- Uses optimistic concurrency control on record updates; conflicts return 409.
- No demo/fictitious contacts are inserted. New workspaces start empty.
- **Pilot software, not an audited enterprise service**. No password recovery email, email verification, audit logs, 2FA, transactional relational queries, financial-grade payments or SMTP/SMS integrations. Plan a database migration, security review, backup plan and customer support before high-volume paid commercial use.
- Session revocation is handled via a `sessionVersion` field in the user record.
- Blob storage is object-based, suited to early-stage pilot usage, not high-concurrency analytics. Database migration is needed for large teams.
- No payment checkout is connected. Pricing is labeled proposed and requests early access instead.

## Run checks
`npm install && npm run check && npm test`

## License
Private project work; no license grant implied.

## Paddle recurring subscription billing

The Billing page and backend integrate Paddle hosted checkout, server-created transactions, signed workspace checkout metadata, verified subscription webhooks, and a customer billing portal. **No real money can be charged before a merchant connects approved Paddle credentials and prices in Vercel.**

1. Create and verify a Paddle merchant account (business approval and payout eligibility are decided by Paddle). Use Paddle Sandbox first.
2. Create monthly recurring USD prices for Starter ($99), Growth ($299), Agency ($999). Set up your approved website as the default payment link.
3. In Vercel → LeadPilot AI → Settings → Environment Variables, configure: `PADDLE_ENVIRONMENT` (`sandbox` or `live`), `PADDLE_API_KEY`, `PADDLE_CLIENT_TOKEN`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_STARTER`, and optionally `PADDLE_PRICE_GROWTH` and `PADDLE_PRICE_AGENCY`. Use encrypted provider credentials; never post them to GitHub or ChatGPT.
4. In Paddle Events → Notifications, add `https://leadpilot-ai-lac-chi.vercel.app/api/paddle-webhook` and enable subscription lifecycle events (created, activated, updated, trialing, past_due, paused, canceled). Enable webhook retries.
5. Redeploy Vercel after setting the variables. Use a sandbox card to test checkout, webhook status updates, invoice portal and cancellation. After Paddle authorizes your business and domain, switch credentials and price IDs to live.
6. Public customer-facing pages are published at `/terms`, `/privacy`, `/refunds`, and `/contact`, with links in the website footer. The support email currently shown is the existing account email and should be replaced with a dedicated business address when available. Have legal, payment compliance and security reviews before charging real customers.

The Billing page displays "Not available yet" until configuration is complete, and does not fabricate purchase success. Paid subscription state is set only by Paddle's verified signed webhooks. LeadPilot remains an **early-access pilot**; paid-only feature gates are not enabled until entitlement and billing lifecycle tests are complete.

Tests: `npm test` and `npm run check`.
