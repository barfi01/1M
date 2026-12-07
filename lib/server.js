import crypto from 'node:crypto';
import { put, get, del, list, BlobPreconditionFailedError } from '@vercel/blob';

export const GROUPS = new Set(['leads', 'quotes', 'tasks']);
export const PIPELINE = ['New', 'Contacted', 'Qualified', 'Quoted', 'Won', 'Lost'];
const ROLES = new Set(['owner', 'admin', 'member']);
const COOKIE = 'lp_session';
const SESSION_AGE_SECONDS = 60 * 60 * 24 * 7;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const sha = s => crypto.createHash('sha256').update(s).digest('hex');
export const cleanEmail = v => String(v || '').trim().toLowerCase();
export function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 160; }
export const userPath = email => `users/${sha(cleanEmail(email))}.json`;
export const orgPath = (org, type, id) => `organizations/${org}/${type}/${id}.json`;
export const safeText = (v, max = 200) => String(v ?? '').trim().slice(0, max);
export const randomId = () => crypto.randomUUID();
export const timestamp = () => new Date().toISOString();

export function hashPassword(password, salt = crypto.randomBytes(24).toString('hex')) {
  const digest = crypto.scryptSync(password, Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, digest };
}
export function verifyPassword(password, salt, digest) {
  if (!salt || !digest) return false;
  const result = hashPassword(password, salt).digest;
  return crypto.timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(result, 'hex'));
}

function ensureStorage() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new HttpError(503, 'Storage is not configured. Please contact support.');
}
export async function readBlob(path) {
  ensureStorage();
  const result = await get(path, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  const text = await new Response(result.stream).text();
  return { value: JSON.parse(text), etag: result.blob?.etag };
}
export async function writeBlob(path, data, etag = undefined) {
  ensureStorage();
  const options = { access: 'private', addRandomSuffix: false, allowOverwrite: Boolean(etag), contentType: 'application/json', cacheControlMaxAge: 60 };
  if (etag) options.ifMatch = etag;
  try { return await put(path, JSON.stringify(data), options); }
  catch (e) {
    if (e instanceof BlobPreconditionFailedError || /already exists|precondition|conflict|BlobAlreadyExistsError/i.test(String(e?.message))) throw new HttpError(409, 'The record changed in another session. Refresh and try again.');
    throw e;
  }
}
export async function removeBlob(path, etag = undefined) {
  ensureStorage();
  try { await del(path, etag ? { ifMatch: etag } : undefined); }
  catch (e) { if (e instanceof BlobPreconditionFailedError) throw new HttpError(409, 'This record changed. Refresh and try again.'); throw e; }
}
export async function listBlobs(prefix, max = 500) {
  ensureStorage();
  let cursor, blobs = [];
  do {
    const r = await list({ prefix, cursor, limit: Math.min(1000, Math.max(max - blobs.length, 1)) });
    blobs.push(...r.blobs);
    if (!r.hasMore || blobs.length >= max) return blobs;
    cursor = r.cursor;
  } while (cursor);
  return blobs;
}
export async function listJson(prefix, max = 500) {
  const entries = await listBlobs(prefix, max);
  const items = await Promise.all(entries.map(async b => {
    try { return await readBlob(b.pathname); } catch { return null; }
  }));
  return items.filter(Boolean).map(x => ({ ...x.value, _etag: x.etag }));
}

export function respond(res, status, object) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(object));
}
export function fail(res, error) {
  const status = error instanceof HttpError ? error.status : 500;
  if (status === 500) console.error('LeadPilot server error:', error?.message ?? error);
  respond(res, status, { error: status === 500 ? 'Server error. Please try again.' : error.message });
}
export function guard(handler) {
  return async (req, res) => { try { await handler(req, res); } catch (error) { fail(res, error); } };
}
export function ensureMethod(req, ...methods) {
  if (!methods.includes(req.method)) throw new HttpError(405, 'Method not allowed');
}
export function checkOrigin(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !host) throw new HttpError(403, 'Origin header required');
  try {
    const url = new URL(origin);
    if (url.host !== host || !['https:', 'http:'].includes(url.protocol)) throw new HttpError(403, 'Invalid request origin');
  } catch { throw new HttpError(403, 'Invalid request origin'); }
}
export async function bodyJSON(req) {
  const max = 16000;
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (JSON.stringify(req.body).length > max) throw new HttpError(413, 'Request is too large');
    return req.body;
  }
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > max) throw new HttpError(413, 'Request is too large'); }
  try { return JSON.parse(body || '{}'); } catch { throw new HttpError(400, 'Invalid JSON'); }
}

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 48) throw new HttpError(503, 'Authentication is not configured. Please contact support.');
  return secret;
}
const b64 = value => Buffer.from(value).toString('base64url');
function signature(payload) { return crypto.createHmac('sha256', sessionSecret()).update(payload).digest('base64url'); }
export function cookieFor(req, user) {
  const payload = b64(JSON.stringify({ u: sha(user.email), v: user.sessionVersion || 1, exp: Date.now() + SESSION_AGE_SECONDS * 1000 }));
  const secure = req.headers['x-forwarded-proto'] === 'https' || !String(req.headers.host).includes('localhost');
  return `${COOKIE}=${payload}.${signature(payload)}; Max-Age=${SESSION_AGE_SECONDS}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
export function clearCookie() { return `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax; Secure`; }
function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(p => p.trim()).filter(Boolean).map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
}
export async function getCurrentUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return null;
  const validMac = signature(payload);
  if (mac.length !== validMac.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(validMac))) return null;
  let d;
  try { d = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!d.u || !/^[0-9a-f]{64}$/.test(d.u) || !d.exp || Date.now() > d.exp) return null;
  const stored = await readBlob(`users/${d.u}.json`);
  if (!stored || stored.value.disabled || (stored.value.sessionVersion || 1) !== d.v) return null;
  const user = stored.value;
  if (!user.orgId || !ROLES.has(user.role)) return null;
  return { ...user, _etag: stored.etag };
}
export async function requireUser(req) {
  const user = await getCurrentUser(req);
  if (!user) throw new HttpError(401, 'Please sign in again');
  return user;
}
export function requireAdmin(user) { if (!['owner', 'admin'].includes(user.role)) throw new HttpError(403, 'Admin access required'); }
export function publicUser(user) {
  return { email: user.email, name: user.name, orgId: user.orgId, orgName: user.orgName, role: user.role, createdAt: user.createdAt };
}
export function assertString(value, label, max=200, required=true) {
  const s = safeText(value,max);
  if (required && !s) throw new HttpError(400, `${label} is required`);
  return s;
}
export function assertAmount(value) {
  const v=Number(value || 0); if (!Number.isFinite(v)||v<0||v>1e9) throw new HttpError(400,'Invalid amount'); return Math.round(v*100)/100;
}
export function cleanRecord(type, data, old=null) {
  if (!GROUPS.has(type)) throw new HttpError(400,'Invalid record type');
  const now=timestamp();
  const common = { id: old?.id || randomId(), createdAt: old?.createdAt || now, updatedAt:now };
  if(type==='leads') {
    const status = safeText(data.status || old?.status || 'New',30);
    if (!PIPELINE.includes(status)) throw new HttpError(400,'Invalid pipeline status');
    const email=cleanEmail(data.email); if(email&&!validEmail(email)) throw new HttpError(400,'Invalid customer email');
    return {...common,name:assertString(data.name,'Name',140),company:safeText(data.company,140),email,phone:safeText(data.phone,50),service:safeText(data.service,150),source:safeText(data.source,100),value:assertAmount(data.value),status,notes:safeText(data.notes,3000),nextFollowup:safeText(data.nextFollowup,12)};
  }
  if(type==='quotes') {
    const status=safeText(data.status||'Draft',25);
    if(!['Draft','Sent','Accepted','Declined'].includes(status)) throw new HttpError(400,'Invalid quote status');
    return {...common,title:assertString(data.title,'Quote title',150),customer:assertString(data.customer,'Customer',140),leadId:safeText(data.leadId,40),amount:assertAmount(data.amount),status,validUntil:safeText(data.validUntil,12),notes:safeText(data.notes,3000)};
  }
  const status=safeText(data.status||'Open',25);
  if(!['Open','In Progress','Done'].includes(status)) throw new HttpError(400,'Invalid task status');
  return {...common,title:assertString(data.title,'Task title',150),leadId:safeText(data.leadId,40),due:safeText(data.due,12),status,notes:safeText(data.notes,3000)};
}
