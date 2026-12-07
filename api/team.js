import crypto from 'node:crypto';
import {
  HttpError, guard, ensureMethod, checkOrigin, bodyJSON, cleanEmail,
  validEmail, safeText, sha, orgPath, readBlob, writeBlob, listJson,
  requireUser, requireAdmin, publicUser, userPath, respond
} from '../lib/server.js';

export default guard(async (req, res) => {
  ensureMethod(req, 'GET', 'POST');
  checkOrigin(req);
  const current = await requireUser(req);
  const basePath = `organizations/${current.orgId}/members/`;
  if (req.method === 'GET') {
    const members = await listJson(basePath, 100);
    return respond(res, 200, { members: members.map(({email,name,role,createdAt,disabled})=>({email,name,role,createdAt,disabled})) });
  }
  requireAdmin(current);
  const b = await bodyJSON(req);
  const action = String(b.action || '');
  if (action === 'invite') {
    const email = cleanEmail(b.email);
    if (!validEmail(email)) throw new HttpError(400, 'Invalid invitation email');
    const role = safeText(b.role,20);
    if (!['admin','member'].includes(role)) throw new HttpError(400, 'Invalid role');
    if (await readBlob(userPath(email))) throw new HttpError(409, 'An account already exists for this email');
    const code = crypto.randomBytes(32).toString('base64url');
    const expiresAt=Date.now()+3*24*60*60*1000;
    await writeBlob(`invites/${sha(code)}.json`, { email, role, orgId: current.orgId, orgName: current.orgName, expiresAt });
    return respond(res, 201, { inviteCode: code, email, expiresAt });
  }
  if (action === 'disable') {
    if (current.role !== 'owner') throw new HttpError(403, 'Only the owner can manage members');
    const email = cleanEmail(b.email);
    if (!validEmail(email) || email === current.email) throw new HttpError(400, 'Invalid member');
    const info = await readBlob(userPath(email));
    if (!info || info.value.orgId !== current.orgId || info.value.role === 'owner') throw new HttpError(404, 'Team member not found');
    await writeBlob(userPath(email), { ...info.value, disabled: true, sessionVersion: (info.value.sessionVersion || 1) + 1 }, info.etag);
    const path=orgPath(current.orgId,'members',sha(email));
    const member=await readBlob(path);
    if(member) await writeBlob(path,{...member.value,disabled:true},member.etag);
    return respond(res, 200, { ok:true });
  }
  throw new HttpError(400, 'Unknown team action');
});
