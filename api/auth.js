import {
  HttpError, guard, ensureMethod, checkOrigin, bodyJSON, cleanEmail, validEmail,
  assertString, sha, randomId, timestamp, hashPassword, verifyPassword,
  readBlob, writeBlob, removeBlob, userPath, orgPath, getCurrentUser,
  requireUser, publicUser, cookieFor, clearCookie, respond
} from '../lib/server.js';

export default guard(async (req, res) => {
  if (req.method === 'GET') {
    const user = await getCurrentUser(req);
    return respond(res, 200, { user: user ? publicUser(user) : null });
  }
  ensureMethod(req, 'POST');
  checkOrigin(req);
  const b = await bodyJSON(req);
  const action = String(b.action || '');

  if (action === 'register') {
    const email = cleanEmail(b.email);
    if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address');
    const password = String(b.password || '');
    if (password.length < 12 || password.length > 128) throw new HttpError(400, 'Password must be 12 to 128 characters');
    const name = assertString(b.name, 'Name', 120);
    if (await readBlob(userPath(email))) throw new HttpError(409, 'Account already exists');
    let orgId, orgName, role = 'owner', invitePath = null;
    if (b.inviteCode) {
      const code = String(b.inviteCode);
      if (!/^[a-zA-Z0-9_-]{30,130}$/.test(code)) throw new HttpError(400, 'Invalid invitation');
      invitePath = `invites/${sha(code)}.json`;
      const invite = await readBlob(invitePath);
      if (!invite || invite.value.email !== email || Date.now() > invite.value.expiresAt || invite.value.revoked) throw new HttpError(400, 'Invitation expired or email does not match');
      orgId = invite.value.orgId; orgName = invite.value.orgName; role = invite.value.role;
    } else {
      orgId = randomId(); orgName = assertString(b.orgName, 'Business name', 140);
    }
    const pw = hashPassword(password);
    const user = {
      email, name, orgId, orgName, role, salt: pw.salt,
      passwordDigest: pw.digest, sessionVersion: 1, createdAt: timestamp(),
      failedAttempts: 0, lockUntil: 0, disabled: false
    };
    await writeBlob(userPath(email), user);
    await writeBlob(orgPath(orgId, 'members', sha(email)), { email, name, role, createdAt: user.createdAt });
    if (invitePath) await removeBlob(invitePath);
    res.setHeader('Set-Cookie', cookieFor(req, user));
    return respond(res, 201, { user: publicUser(user) });
  }

  if (action === 'login') {
    const email = cleanEmail(b.email);
    const password = String(b.password || '');
    if (!validEmail(email) || !password || password.length > 128) throw new HttpError(401, 'Invalid email or password');
    const info = await readBlob(userPath(email));
    if (!info) { hashPassword(password); throw new HttpError(401, 'Invalid email or password'); }
    const user = info.value;
    if (user.disabled) throw new HttpError(403, 'Account disabled. Contact your workspace administrator');
    if (user.lockUntil && Date.now() < user.lockUntil) throw new HttpError(429, 'Too many attempts. Try again in a few minutes');
    if (!verifyPassword(password, user.salt, user.passwordDigest)) {
      const failed = (user.failedAttempts || 0) + 1;
      try { await writeBlob(userPath(email), { ...user, failedAttempts: failed, lockUntil: failed >= 6 ? Date.now() + 5*60*1000 : 0 }, info.etag); } catch (e) { if (!(e instanceof HttpError && e.status === 409)) throw e; }
      throw new HttpError(401, 'Invalid email or password');
    }
    if (user.failedAttempts || user.lockUntil) {
      try { await writeBlob(userPath(email), { ...user, failedAttempts: 0, lockUntil: 0 }, info.etag); } catch { /* session still valid; conflict on concurrent login */ }
    }
    res.setHeader('Set-Cookie', cookieFor(req, user));
    return respond(res, 200, { user: publicUser(user) });
  }

  if (action === 'logout') {
    res.setHeader('Set-Cookie', clearCookie());
    return respond(res, 200, { ok: true });
  }

  if (action === 'profile') {
    const user = await requireUser(req);
    const name = assertString(b.name, 'Name', 120);
    const newUser = { ...user, name };
    delete newUser._etag;
    await writeBlob(userPath(user.email), newUser, user._etag);
    const memberPath = orgPath(user.orgId, 'members', sha(user.email));
    const member = await readBlob(memberPath);
    if (member) await writeBlob(memberPath, { ...member.value, name }, member.etag);
    return respond(res, 200, { user: publicUser(newUser) });
  }

  if (action === 'password') {
    const user = await requireUser(req);
    const oldPassword = String(b.oldPassword || '');
    const newPassword = String(b.newPassword || '');
    if (!verifyPassword(oldPassword, user.salt, user.passwordDigest)) throw new HttpError(403, 'Current password is incorrect');
    if (newPassword.length < 12 || newPassword.length > 128) throw new HttpError(400, 'New password must be 12 to 128 characters');
    const pw = hashPassword(newPassword);
    const next = { ...user, salt: pw.salt, passwordDigest: pw.digest, sessionVersion: (user.sessionVersion || 1) + 1 };
    delete next._etag;
    await writeBlob(userPath(user.email), next, user._etag);
    res.setHeader('Set-Cookie', cookieFor(req, next));
    return respond(res, 200, { ok: true });
  }
  throw new HttpError(400, 'Unknown action');
});
