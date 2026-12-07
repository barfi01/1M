import { guard, respond } from '../lib/server.js';
export default guard(async (_req, res) => {
  return respond(res, 200, { ok: true, app: 'leadpilot-ai', storageConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN), authConfigured: Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 48) });
});
