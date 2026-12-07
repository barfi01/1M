import {
  HttpError, guard, ensureMethod, checkOrigin, bodyJSON, GROUPS,
  getCurrentUser, requireUser, requireAdmin, orgPath, readBlob, writeBlob,
  removeBlob, listJson, cleanRecord, respond
} from '../lib/server.js';

export default guard(async (req, res) => {
  ensureMethod(req, 'GET', 'POST', 'PATCH', 'DELETE');
  checkOrigin(req);
  const user = await requireUser(req);
  const u = new URL(req.url, `https://${req.headers.host}`);
  const type = String(u.searchParams.get('type') || '');
  if (!GROUPS.has(type)) throw new HttpError(400, 'Invalid record type');
  if (req.method === 'GET') {
    const data = await listJson(`organizations/${user.orgId}/${type}/`, 500);
    data.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return respond(res, 200, { records:data, truncated: data.length >= 500 });
  }
  const b = await bodyJSON(req);
  if (req.method === 'POST') {
    const record = cleanRecord(type, b);
    const path = orgPath(user.orgId, type, record.id);
    await writeBlob(path, record);
    return respond(res, 201, { record });
  }
  const id = String(b.id || '');
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new HttpError(400, 'Invalid record ID');
  const path = orgPath(user.orgId, type, id);
  const existing = await readBlob(path);
  if (!existing) throw new HttpError(404, 'Record not found');
  if (req.method === 'PATCH') {
    if (b.updatedAt && b.updatedAt !== existing.value.updatedAt) throw new HttpError(409, 'This record was updated in another session. Refresh the page.');
    const record = cleanRecord(type, b, existing.value);
    await writeBlob(path, record, existing.etag);
    return respond(res, 200, { record });
  }
  requireAdmin(user);
  await removeBlob(path, existing.etag);
  return respond(res, 200, { ok:true });
});
