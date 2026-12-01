'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const {
  listDesignatedPlayers,
  listScopedContent,
  isContentInAgencyScope,
  getAgencyReport,
} = require('../lib/agency-targets');

function setupDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE api_token_targets (token_id TEXT, playlist_id TEXT, PRIMARY KEY(token_id, playlist_id));
    CREATE TABLE playlists (id TEXT PRIMARY KEY, name TEXT, status TEXT, workspace_id TEXT);
    CREATE TABLE devices (
      id TEXT PRIMARY KEY, name TEXT, status TEXT, last_heartbeat INTEGER,
      screen_width INTEGER, screen_height INTEGER, orientation TEXT, location_label TEXT,
      playlist_id TEXT, scheduled_playlist_id TEXT, sort_order INTEGER DEFAULT 0, workspace_id TEXT
    );
    CREATE TABLE content_folders (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, workspace_id TEXT);
    CREATE TABLE content (
      id TEXT PRIMARY KEY, filename TEXT, mime_type TEXT, file_size INTEGER,
      duration_sec REAL, width INTEGER, height INTEGER, thumbnail_path TEXT,
      folder_id TEXT, created_at INTEGER DEFAULT 1000, workspace_id TEXT
    );
    CREATE TABLE playlist_items (id INTEGER PRIMARY KEY AUTOINCREMENT, playlist_id TEXT, content_id TEXT);
    CREATE TABLE play_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, device_id TEXT, content_id TEXT,
      content_name TEXT, started_at INTEGER, duration_sec REAL, workspace_id TEXT
    );

    INSERT INTO playlists VALUES
      ('p1', 'Loja Centro', 'published', 'wsA'),
      ('p2', 'Outro Cliente', 'published', 'wsA'),
      ('pX', 'Cross WS', 'published', 'wsB');

    INSERT INTO api_token_targets VALUES
      ('tokA', 'p1'),
      ('tokA', 'pX'),
      ('tokB', 'p2');

    INSERT INTO devices (id, name, status, last_heartbeat, screen_width, screen_height, playlist_id, scheduled_playlist_id, workspace_id) VALUES
      ('d1', 'TV Vitrine', 'online', 1700000000, 1920, 1080, 'p1', NULL, 'wsA'),
      ('d2', 'TV Caixa', 'offline', 1699990000, 1080, 1920, NULL, 'p1', 'wsA'),
      ('d3', 'TV Outro Cliente', 'online', 1700000000, 1920, 1080, 'p2', NULL, 'wsA'),
      ('d4', 'TV Sem Grade', 'online', 1700000000, 1920, 1080, NULL, NULL, 'wsA'),
      ('dX', 'TV Cross WS', 'online', 1700000000, 1920, 1080, 'pX', NULL, 'wsB');

    INSERT INTO content_folders VALUES
      ('fA', 'Cliente A', NULL, 'wsA'),
      ('fA_sub', 'Campanhas', 'fA', 'wsA'),
      ('fB', 'Cliente B', NULL, 'wsA'),
      ('fX', 'Cross', NULL, 'wsB');

    INSERT INTO content (id, filename, mime_type, duration_sec, folder_id, created_at, workspace_id) VALUES
      ('c1', 'promo1.mp4', 'video/mp4', 15, 'fA', 1001, 'wsA'),
      ('c2', 'banner2.jpg', 'image/jpeg', 10, 'fA_sub', 1002, 'wsA'),
      ('c3', 'outro_cliente.mp4', 'video/mp4', 15, 'fB', 1003, 'wsA'),
      ('c4', 'raiz.mp4', 'video/mp4', 15, NULL, 1004, 'wsA'),
      ('cX', 'cross.mp4', 'video/mp4', 15, 'fX', 1005, 'wsB');

    INSERT INTO playlist_items (playlist_id, content_id) VALUES
      ('p1', 'c1'),
      ('p2', 'c3');

    INSERT INTO play_logs (device_id, content_id, content_name, started_at, duration_sec, workspace_id) VALUES
      ('d1', 'c1', 'promo1.mp4', 1000, 15, 'wsA'),
      ('d1', 'c1', 'promo1.mp4', 2000, 15, 'wsA'),
      ('d2', 'c2', 'banner2.jpg', 3000, 10, 'wsA'),
      ('d3', 'c3', 'outro_cliente.mp4', 2000, 30, 'wsA'),
      ('d1', 'c3', 'outro_cliente.mp4', 2000, 30, 'wsA');
  `);
  return db;
}

test('AC-02 listDesignatedPlayers: returns ONLY designated in-workspace players', () => {
  const db = setupDb();
  const players = listDesignatedPlayers(db, 'tokA', 'wsA').map(d => d.id);
  assert.deepEqual(players, ['d2', 'd1'], 'sorted by name: TV Caixa (d2), TV Vitrine (d1)');
});

test('AC-03 listScopedContent & isContentInAgencyScope: confines to folder subtree', () => {
  const db = setupDb();
  const ids = listScopedContent(db, 'tokA', 'fA', 'wsA').map(c => c.id);
  assert.deepEqual(ids, ['c2', 'c1']);
  assert.equal(isContentInAgencyScope(db, 'c1', 'tokA', 'fA', 'wsA'), true);
  assert.equal(isContentInAgencyScope(db, 'c2', 'tokA', 'fA', 'wsA'), true);
  assert.equal(isContentInAgencyScope(db, 'c3', 'tokA', 'fA', 'wsA'), false);
  assert.equal(isContentInAgencyScope(db, 'c4', 'tokA', 'fA', 'wsA'), false);
  assert.equal(isContentInAgencyScope(db, 'cX', 'tokA', 'fA', 'wsA'), false);
});

test('AC-03 legacy null uploadFolderId: confines to content in designated playlists', () => {
  const db = setupDb();
  const ids = listScopedContent(db, 'tokA', null, 'wsA').map(c => c.id);
  assert.deepEqual(ids, ['c1']);
  assert.equal(isContentInAgencyScope(db, 'c1', 'tokA', null, 'wsA'), true);
  assert.equal(isContentInAgencyScope(db, 'c4', 'tokA', null, 'wsA'), false);
});

test('AC-05 getAgencyReport: scopes plays to designated players + scoped content and respects date range', () => {
  const db = setupDb();
  const full = getAgencyReport(db, 'tokA', 'fA', 'wsA', {});
  assert.equal(full.totals.plays, 3);
  assert.equal(full.totals.duration_sec, 40);
  assert.deepEqual(full.by_content.map(r => r.content_id), ['c1', 'c2']);
  assert.deepEqual(full.by_player.map(r => r.device_id), ['d1', 'd2']);

  const filtered = getAgencyReport(db, 'tokA', 'fA', 'wsA', { startSec: 1500, endSec: 2500 });
  assert.equal(filtered.totals.plays, 1);
  assert.equal(filtered.totals.duration_sec, 15);
});

test('AC-01..AC-07 E2E HTTP: portal routes, confinement, sub-user 403, and parent revocation cascade', async () => {
  const { spawn } = require('node:child_process');
  const path = require('node:path');
  const os = require('node:os');
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const { freePort } = require('./helpers/free-port');

  const PORT = await freePort();
  const BASE = `http://127.0.0.1:${PORT}`;
  const DATA_DIR = path.join(os.tmpdir(), 'st-portal-' + crypto.randomBytes(4).toString('hex'));
  const proc = spawn('node', ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATA_DIR, SELF_HOSTED: 'true', PORT: String(PORT), NODE_ENV: 'test' },
    stdio: 'ignore',
  });

  try {
    for (let i = 0; i < 80; i++) {
      try { const r = await fetch(BASE + '/api/status'); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 200));
    }

    const jfetch = async (p, opts = {}) => {
      const res = await fetch(BASE + p, opts);
      let body = null; try { body = await res.json(); } catch {}
      return { status: res.status, body };
    };
    const jpost = (tok, o) => ({ method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(o || {}) });

    const email = 'portal' + crypto.randomBytes(4).toString('hex') + '@x.local';
    const jwt = (await jfetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'Passw0rd123' }) })).body.token;
    const pl1 = (await jfetch('/api/playlists', jpost(jwt, { name: 'Grade Cliente' }))).body;

    // Cria token agency com auto_publish = true
    const tokRes = await jfetch('/api/tokens', jpost(jwt, {
      name: 'Cliente Master',
      scope: 'agency',
      target_playlist_ids: [pl1.id],
      auto_publish: true,
    }));
    assert.equal(tokRes.status, 201);
    const masterId = tokRes.body.id;
    const masterTok = tokRes.body.token;

    // 1. Summary & Players & Reports
    const sum = await jfetch('/api/agency/summary', { headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(sum.status, 200);
    assert.equal(sum.body.is_master, true);
    assert.equal(sum.body.auto_publish, true);

    const pls = await jfetch('/api/agency/players', { headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(pls.status, 200);
    assert.ok(Array.isArray(pls.body));

    const badRep = await jfetch('/api/agency/reports?start=2026-99-99', { headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(badRep.status, 400);

    // 2. Upload PNG + Add item + List items + Delete item + Delete content
    const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    const fd = new FormData();
    fd.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'arte.png');
    const up = await jfetch('/api/agency/content', { method: 'POST', headers: { Authorization: 'Bearer ' + masterTok }, body: fd });
    assert.equal(up.status, 201);
    const contentId = up.body.id;

    const listC = await jfetch('/api/agency/content', { headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(listC.status, 200);
    assert.ok(listC.body.some(c => c.id === contentId));

    const addItem = await jfetch(`/api/agency/playlists/${pl1.id}/items`, jpost(masterTok, { content_id: contentId }));
    assert.equal(addItem.status, 201);
    assert.equal(addItem.body.published, true);

    const items = await jfetch(`/api/agency/playlists/${pl1.id}/items`, { headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(items.status, 200);
    assert.equal(items.body.length, 1);

    const delItem = await jfetch(`/api/agency/playlists/${pl1.id}/items/${addItem.body.id}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(delItem.status, 200);

    const delContent = await jfetch(`/api/agency/content/${contentId}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + masterTok } });
    assert.equal(delContent.status, 200);

    // 3. Sub-users: empty playlist_ids -> 400; duplicate IDs -> 201; sub-token -> 403 on POST/DELETE /users
    const emptySub = await jfetch('/api/agency/users', jpost(masterTok, { name: 'Vazio', playlist_ids: [] }));
    assert.equal(emptySub.status, 400);

    const subRes = await jfetch('/api/agency/users', jpost(masterTok, { name: 'Equipe Maria', playlist_ids: [pl1.id, pl1.id] }));
    assert.equal(subRes.status, 201);
    const subTok = subRes.body.token;

    const subSum = await jfetch('/api/agency/summary', { headers: { Authorization: 'Bearer ' + subTok } });
    assert.equal(subSum.status, 200);
    assert.equal(subSum.body.is_master, false);

    const subCreate = await jfetch('/api/agency/users', jpost(subTok, { name: 'Escalation' }));
    assert.equal(subCreate.status, 403);

    // 4. Revoking master token cascades to sub-token immediately (401)
    const revMaster = await jfetch(`/api/tokens/${masterId}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + jwt } });
    assert.equal(revMaster.status, 200);

    const subAfterRevoke = await jfetch('/api/agency/summary', { headers: { Authorization: 'Bearer ' + subTok } });
    assert.equal(subAfterRevoke.status, 401);

    // 5. /gestao auth gate + SaaS client creation + /api/agency/login with email & password
    const unauthGestao = await jfetch('/gestao/api/saas/dashboard');
    assert.equal(unauthGestao.status, 401, '/gestao/api/saas/* must require admin JWT');

    const clientEmail = 'loja' + crypto.randomBytes(4).toString('hex') + '@cliente.com';
    const createdClient = await jfetch('/gestao/api/saas/clients', jpost(jwt, {
      name: 'Loja Teste',
      whatsapp: '51999999999',
      email: clientEmail,
      portal_password: 'SenhaSegura123',
      auto_publish: true,
      device_ids: [],
    }));
    assert.equal(createdClient.status, 201);

    const badLogin = await jfetch('/api/agency/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clientEmail, password: 'wrong' }),
    });
    assert.equal(badLogin.status, 401);

    const okLogin = await jfetch('/api/agency/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: clientEmail, password: 'SenhaSegura123' }),
    });
    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.body.token && okLogin.body.token.startsWith('st_'));

    const clientSum = await jfetch('/api/agency/summary', { headers: { Authorization: 'Bearer ' + okLogin.body.token } });
    assert.equal(clientSum.status, 200);
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch {}
  }
});
