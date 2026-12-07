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
