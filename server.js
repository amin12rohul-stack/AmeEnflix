ludes('@') || String(b.password || '').length < 6)
        return send(res, 400, { ok: false, error: 'Correct email and password (6+) required' });
      if (email === OWNER_EMAIL) return send(res, 400, { ok: false, error: 'Owner email cannot be admin' });
      const h = makeHash(String(b.password));
      const rec = { name: String(b.name || 'Admin').slice(0, 60), email, salt: h.salt, hash: h.hash, enabled: b.enabled !== false };
      const idx = db.admins.findIndex((a) => a.email === email);
      if (idx >= 0) db.admins[idx] = rec; else db.admins.push(rec);
      save(); return send(res, 200, { ok: true });
    }
    const admMatch = p.match(/^\/api\/admins\/(.+)$/);
    if (admMatch && req.method === 'PATCH') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      const email = decodeURIComponent(admMatch[1]).toLowerCase();
      const b = await readBody(req);
      const adm = db.admins.find((a) => a.email === email);
      if (!adm) return send(res, 404, { ok: false, error: 'Admin not found' });
      if (typeof b.enabled === 'boolean') adm.enabled = b.enabled;
      if (b.password && String(b.password).length >= 6) { const h = makeHash(String(b.password)); adm.salt = h.salt; adm.hash = h.hash; }
      save(); return send(res, 200, { ok: true });
    }
    if (admMatch && req.method === 'DELETE') {
      if (!isOwner) return send(res, 403, { ok: false, error: 'Owner only' });
      const email = decodeURIComponent(admMatch[1]).toLowerCase();
      db.admins = db.admins.filter((a) => a.email !== email); save();
      return send(res, 200, { ok: true });
    }

    return send(res, 404, { ok: false, error: 'Not found' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { ok: false, error: 'Server error' });
  }
});
server.listen(PORT, () => console.log('AmeEnFlix server listening on port ' + PORT));
