'use strict';

const path = require('path');
const fs = require('fs');
const express = require('express');
const router = express.Router();
const multer = require('multer');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const { db } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { resolveTenancy } = require('../lib/tenancy');
const { generateToken, hashToken, displayPrefix } = require('../middleware/apiToken');
const { isZonedPlaylist, isGovernedPlaylist } = require('../lib/agency-targets');

const publicDirCandidates = [
  path.join(__dirname, '..', '..', 'indoor_saas', 'public'),
  path.join(__dirname, '..', 'indoor_saas', 'public'),
  path.join(__dirname, '..', '..', 'screentinker', 'indoor_saas', 'public'),
  '/opt/apps/indoor/indoor_saas/public',
];
const PUBLIC_DIR = publicDirCandidates.find(d => fs.existsSync(d)) || path.join(__dirname, '..', '..', 'indoor_saas', 'public');

const uploadDir = path.join(__dirname, '..', 'uploads', 'content');
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `ad_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});
const upload = multer({ storage, limits: { fileSize: 150 * 1024 * 1024 } });

// Garante criação e migração das tabelas saas_* na conexão principal do ScreenTinker
function ensureSaasSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company_name TEXT,
      document TEXT,
      email TEXT,
      phone TEXT,
      whatsapp TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT,
      portal_token TEXT UNIQUE,
      portal_password_hash TEXT,
      agency_token_id TEXT REFERENCES api_tokens(id) ON DELETE SET NULL,
      workspace_id TEXT,
      auto_publish INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
    CREATE TABLE IF NOT EXISTS saas_contracts (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES saas_clients(id) ON DELETE CASCADE,
      plan_name TEXT NOT NULL DEFAULT 'Spot 15s Individual',
      monthly_price REAL NOT NULL DEFAULT 100.00,
      due_day INTEGER NOT NULL DEFAULT 10,
      payment_method TEXT NOT NULL DEFAULT 'PIX',
      start_date TEXT,
      end_date TEXT,
      spot_duration_sec INTEGER NOT NULL DEFAULT 15,
      spots_per_cycle INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
    CREATE TABLE IF NOT EXISTS saas_contract_screens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contract_id TEXT NOT NULL REFERENCES saas_contracts(id) ON DELETE CASCADE,
      device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      playlist_id TEXT REFERENCES playlists(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
    CREATE TABLE IF NOT EXISTS saas_invoices (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES saas_clients(id) ON DELETE CASCADE,
      contract_id TEXT REFERENCES saas_contracts(id) ON DELETE SET NULL,
      amount REAL NOT NULL,
      due_date TEXT NOT NULL,
      paid_date TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      payment_method TEXT DEFAULT 'PIX',
      notes TEXT,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
    CREATE TABLE IF NOT EXISTS saas_media (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES saas_clients(id) ON DELETE CASCADE,
      contract_id TEXT REFERENCES saas_contracts(id) ON DELETE SET NULL,
      content_id TEXT,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER,
      mime_type TEXT,
      duration_sec REAL DEFAULT 15.0,
      status TEXT NOT NULL DEFAULT 'approved',
      target_playlist_id TEXT,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
    CREATE TABLE IF NOT EXISTS saas_devices_meta (
      device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
      ownership_type TEXT NOT NULL DEFAULT 'company',
      usage_mode TEXT NOT NULL DEFAULT 'shared',
      tv_owner TEXT NOT NULL DEFAULT 'company',
      box_owner TEXT NOT NULL DEFAULT 'company',
      asset_code TEXT,
      location_notes TEXT,
      monthly_base_price REAL,
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
    CREATE TABLE IF NOT EXISTS saas_comodatos (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES saas_clients(id) ON DELETE CASCADE,
      contract_id TEXT REFERENCES saas_contracts(id) ON DELETE SET NULL,
      items_json TEXT NOT NULL DEFAULT '[]',
      total_value REAL NOT NULL DEFAULT 0,
      terms_text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      signer_name TEXT,
      signer_document TEXT,
      signature_data TEXT,
      signed_at INTEGER,
      signed_ip TEXT,
      signed_user_agent TEXT,
      document_hash TEXT,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now')),
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
  `);

  const dmCols = new Set(db.prepare('PRAGMA table_info(saas_devices_meta)').all().map(c => c.name));
  if (!dmCols.has('usage_mode')) {
    db.exec("ALTER TABLE saas_devices_meta ADD COLUMN usage_mode TEXT NOT NULL DEFAULT 'shared'");
  }

  const cols = new Set(db.prepare('PRAGMA table_info(saas_clients)').all().map(c => c.name));
  const alters = [
    ['portal_password_hash', 'ALTER TABLE saas_clients ADD COLUMN portal_password_hash TEXT'],
    ['agency_token_id', 'ALTER TABLE saas_clients ADD COLUMN agency_token_id TEXT'],
    ['workspace_id', 'ALTER TABLE saas_clients ADD COLUMN workspace_id TEXT'],
    ['auto_publish', 'ALTER TABLE saas_clients ADD COLUMN auto_publish INTEGER NOT NULL DEFAULT 0'],
  ];
  for (const [col, sql] of alters) {
    if (!cols.has(col)) db.exec(sql);
  }
}

try { ensureSaasSchema(); } catch (e) { console.error('[SaasSchema]', e.message); }

function getAdminWorkspaceId(req) {
  if (req.workspaceId) return req.workspaceId;
  const m = db.prepare('SELECT workspace_id FROM workspace_members WHERE user_id = ? LIMIT 1').get(req.user.id);
  return m ? m.workspace_id : null;
}

// Provisiona playlists (1 por TV selecionada se a TV ainda não tiver uma playlist compatível)
// + pasta dedicada + token agency interno para o cliente acessar /agency com e-mail e senha.
function provisionClientAgencyAccess({ clientId, clientName, userId, workspaceId, deviceIds, autoPublish, existingTokenId }) {
  if (!workspaceId) return existingTokenId || null;

  const targetPlaylistIds = [];
  const screenLinks = [];

  for (const devId of deviceIds) {
    const dev = db.prepare('SELECT id, name, playlist_id FROM devices WHERE id = ? AND workspace_id = ?').get(devId, workspaceId);
    if (!dev) continue;

    let plId = dev.playlist_id;
    const usable = plId && !isZonedPlaylist(db, plId) && !isGovernedPlaylist(db, plId);
    if (!usable) {
      plId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO playlists (id, user_id, name, status, workspace_id, created_at, updated_at)
        VALUES (?, ?, ?, 'published', ?, strftime('%s','now'), strftime('%s','now'))
      `).run(plId, userId, `Grade — ${dev.name}`.slice(0, 100), workspaceId);
      db.prepare("UPDATE devices SET playlist_id = ?, updated_at = strftime('%s','now') WHERE id = ?").run(plId, dev.id);
    }
    screenLinks.push({ device_id: dev.id, playlist_id: plId });
    if (!targetPlaylistIds.includes(plId)) targetPlaylistIds.push(plId);
  }

  let tokenId = existingTokenId || null;
  if (tokenId) {
    const tokExists = db.prepare('SELECT id, upload_folder_id FROM api_tokens WHERE id = ? AND revoked_at IS NULL').get(tokenId);
    if (!tokExists) tokenId = null;
  }

  if (!tokenId) {
    const folderId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO content_folders (id, user_id, workspace_id, name, parent_id)
      VALUES (?, ?, ?, ?, NULL)
    `).run(folderId, userId, workspaceId, `Cliente — ${clientName}`.slice(0, 100));

    const raw = generateToken();
    tokenId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO api_tokens (id, token_hash, prefix, name, user_id, workspace_id, scope, auto_publish, upload_folder_id)
      VALUES (?, ?, ?, ?, ?, ?, 'agency', ?, ?)
    `).run(tokenId, hashToken(raw), displayPrefix(raw), `Portal — ${clientName}`.slice(0, 100), userId, workspaceId, autoPublish ? 1 : 0, folderId);
  } else {
    db.prepare('UPDATE api_tokens SET auto_publish = ?, name = ? WHERE id = ?')
      .run(autoPublish ? 1 : 0, `Portal — ${clientName}`.slice(0, 100), tokenId);
  }

  db.prepare('DELETE FROM api_token_targets WHERE token_id = ?').run(tokenId);
  const insTarget = db.prepare('INSERT OR IGNORE INTO api_token_targets (token_id, playlist_id) VALUES (?, ?)');
  for (const pid of targetPlaylistIds) insTarget.run(tokenId, pid);

  return { tokenId, screenLinks };
}

// ==========================================
// ROTA PÚBLICA LEGADA DO PORTAL (/gestao/portal/:token)
// ==========================================
router.get('/api/saas/portal/:token', (req, res) => {
  try {
    const client = db.prepare('SELECT id, name, company_name, email, phone, whatsapp, status, notes FROM saas_clients WHERE portal_token = ?').get(req.params.token);
    if (!client) return res.status(404).json({ error: 'Acesso inválido' });
    const contract = db.prepare("SELECT * FROM saas_contracts WHERE client_id = ? AND status = 'active'").get(client.id);
    let screens = [];
    if (contract) {
      screens = db.prepare('SELECT cs.*, d.name as device_name, d.status as device_status FROM saas_contract_screens cs JOIN devices d ON d.id = cs.device_id WHERE cs.contract_id = ?').all(contract.id);
    }
    const invoices = db.prepare('SELECT id, amount, due_date, status, payment_method FROM saas_invoices WHERE client_id = ? ORDER BY due_date DESC LIMIT 3').all(client.id);
    const media = db.prepare('SELECT id, title, file_name, file_path, duration_sec, status, created_at FROM saas_media WHERE client_id = ? ORDER BY created_at DESC').all(client.id);
    const comodato = db.prepare('SELECT * FROM saas_comodatos WHERE client_id = ? ORDER BY created_at DESC LIMIT 1').get(client.id) || null;
    res.json({ client, contract, screens, invoices, media, comodato });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/portal/:token/sign-comodato', (req, res) => {
  try {
    const client = db.prepare('SELECT id, name, company_name FROM saas_clients WHERE portal_token = ?').get(req.params.token);
    if (!client) return res.status(404).json({ error: 'Acesso inválido ou expirado' });

    const { comodato_id, signer_name, signer_document, signature_data, accepted } = req.body || {};
    if (!accepted) return res.status(400).json({ error: 'É necessário concordar com os termos do comodato.' });
    if (!signer_name || !signer_document) {
      return res.status(400).json({ error: 'Informe o nome completo e CPF/CNPJ do assinante.' });
    }
    if (!signature_data || !String(signature_data).startsWith('data:image/')) {
      return res.status(400).json({ error: 'Assinatura digital na tela é obrigatória.' });
    }

    const comodato = comodato_id
      ? db.prepare('SELECT * FROM saas_comodatos WHERE id = ? AND client_id = ?').get(comodato_id, client.id)
      : db.prepare('SELECT * FROM saas_comodatos WHERE client_id = ? ORDER BY created_at DESC LIMIT 1').get(client.id);
    if (!comodato) return res.status(404).json({ error: 'Termo de comodato não encontrado.' });
    if (comodato.status === 'signed_digital') {
      return res.status(400).json({ error: 'Este termo de comodato já foi assinado digitalmente.' });
    }

    const signedAt = Math.floor(Date.now() / 1000);
    const signedIp = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    const userAgent = (req.headers['user-agent'] || '').toString().slice(0, 250);
    const docHash = crypto
      .createHash('sha256')
      .update(`${comodato.terms_text}|${comodato.items_json}|${signer_name}|${signer_document}|${signedAt}`)
      .digest('hex');

    db.prepare(`
      UPDATE saas_comodatos
      SET status = 'signed_digital',
          signer_name = ?,
          signer_document = ?,
          signature_data = ?,
          signed_at = ?,
          signed_ip = ?,
          signed_user_agent = ?,
          document_hash = ?,
          updated_at = strftime('%s','now')
      WHERE id = ?
    `).run(String(signer_name).trim(), String(signer_document).trim(), signature_data, signedAt, signedIp, userAgent, docHash, comodato.id);

    res.json({ success: true, message: 'Termo de Comodato assinado digitalmente com sucesso!', document_hash: docHash });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API PROTEGIDA DO GESTÃO (requer login JWT do Admin ScreenTinker)
// ==========================================
router.use('/api/saas', requireAuth, resolveTenancy);

router.get('/api/saas/dashboard', (req, res) => {
  try {
    const wsId = getAdminWorkspaceId(req);
    const totalClients = db.prepare('SELECT count(*) as c FROM saas_clients').get().c;
    const activeClients = db.prepare("SELECT count(*) as c FROM saas_clients WHERE status = 'active'").get().c;
    const pendingMediaClients = db.prepare("SELECT count(*) as c FROM saas_clients WHERE status = 'pending_media'").get().c;
    const overdueClients = db.prepare("SELECT count(*) as c FROM saas_clients WHERE status = 'overdue'").get().c;

    const mrrRow = db.prepare("SELECT COALESCE(SUM(monthly_price), 0) as total FROM saas_contracts WHERE status = 'active'").get();
    const currentMonth = new Date().toISOString().slice(0, 7);
    const billedRow = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM saas_invoices WHERE due_date LIKE ? AND status = 'paid'").get(`${currentMonth}%`);
    const pendingBilledRow = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM saas_invoices WHERE due_date LIKE ? AND status != 'paid'").get(`${currentMonth}%`);

    const totalDevices = wsId
      ? db.prepare('SELECT count(*) as c FROM devices WHERE workspace_id = ?').get(wsId).c
      : db.prepare('SELECT count(*) as c FROM devices').get().c;
    const onlineDevices = wsId
      ? db.prepare("SELECT count(*) as c FROM devices WHERE workspace_id = ? AND status = 'online'").get(wsId).c
      : db.prepare("SELECT count(*) as c FROM devices WHERE status = 'online'").get().c;
    const activeSpots = db.prepare("SELECT count(*) as c FROM saas_media WHERE status = 'approved'").get().c;

    const upcomingInvoices = db.prepare(`
      SELECT i.*, c.name as client_name, c.company_name, c.whatsapp
      FROM saas_invoices i
      JOIN saas_clients c ON c.id = i.client_id
      WHERE i.status != 'paid'
      ORDER BY i.due_date ASC
      LIMIT 5
    `).all();

    // Histórico real dos últimos 6 meses baseado em faturas pagas (saas_invoices)
    const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const labels = [];
    const data = [];
    const now = new Date();
    const paidByMonthStmt = db.prepare("SELECT COALESCE(SUM(amount), 0) as total FROM saas_invoices WHERE status = 'paid' AND COALESCE(paid_date, due_date) LIKE ?");
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      labels.push(`${monthNames[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`);
      data.push(paidByMonthStmt.get(`${ym}%`).total);
    }

    res.json({
      mrr: mrrRow.total,
      billedThisMonth: billedRow.total,
      pendingThisMonth: pendingBilledRow.total,
      totalClients, activeClients, pendingMediaClients, overdueClients,
      totalDevices, onlineDevices, activeSpots, upcomingInvoices,
      revenueHistory: { labels, data },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/saas/clients', (req, res) => {
  try {
    const { status, search } = req.query;
    let sql = `
      SELECT c.id, c.name, c.company_name, c.document, c.email, c.phone, c.whatsapp, c.status, c.notes,
             c.portal_token, c.agency_token_id, c.auto_publish, c.created_at,
             (c.portal_password_hash IS NOT NULL) AS has_portal_password,
             co.plan_name, co.monthly_price, co.due_day, co.id as contract_id,
             (SELECT count(*) FROM saas_contract_screens WHERE contract_id = co.id) as screens_count,
             (SELECT count(*) FROM saas_media WHERE client_id = c.id) as media_count
      FROM saas_clients c
      LEFT JOIN saas_contracts co ON co.client_id = c.id AND co.status = 'active'
      WHERE 1=1
    `;
    const params = [];
    if (status && status !== 'all') { sql += ' AND c.status = ?'; params.push(status); }
    if (search) {
      sql += ' AND (c.name LIKE ? OR c.company_name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)';
      const t = `%${search}%`;
      params.push(t, t, t, t);
    }
    sql += ' ORDER BY c.created_at DESC';
    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/saas/clients/:id', (req, res) => {
  try {
    const client = db.prepare(`
      SELECT id, name, company_name, document, email, phone, whatsapp, status, notes,
             portal_token, agency_token_id, workspace_id, auto_publish, created_at,
             (portal_password_hash IS NOT NULL) AS has_portal_password
      FROM saas_clients WHERE id = ?
    `).get(req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });
    const contract = db.prepare("SELECT * FROM saas_contracts WHERE client_id = ? AND status = 'active'").get(client.id);
    let screens = [];
    if (contract) {
      screens = db.prepare(`
        SELECT cs.*, d.name as device_name, d.status as device_status, p.name as playlist_name,
               COALESCE(dm.ownership_type, 'company') as ownership_type,
               dm.asset_code, dm.location_notes
        FROM saas_contract_screens cs
        LEFT JOIN devices d ON d.id = cs.device_id
        LEFT JOIN playlists p ON p.id = cs.playlist_id
        LEFT JOIN saas_devices_meta dm ON dm.device_id = d.id
        WHERE cs.contract_id = ?
      `).all(contract.id);
    }
    const invoices = db.prepare('SELECT * FROM saas_invoices WHERE client_id = ? ORDER BY due_date DESC').all(client.id);
    const media = db.prepare('SELECT * FROM saas_media WHERE client_id = ? ORDER BY created_at DESC').all(client.id);
    const comodato = db.prepare('SELECT * FROM saas_comodatos WHERE client_id = ? ORDER BY created_at DESC LIMIT 1').get(client.id) || null;
    res.json({ client, contract, screens, invoices, media, comodato });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/clients', (req, res) => {
  try {
    const {
      name, company_name, document, email, phone, whatsapp, status, notes,
      plan_name, monthly_price, due_day, payment_method, start_date, end_date,
      device_ids, portal_password, auto_publish,
    } = req.body;
    if (!name) return res.status(400).json({ error: 'Nome do cliente é obrigatório' });
    const normEmail = email ? String(email).trim().toLowerCase() : '';
    if (portal_password && !normEmail) {
      return res.status(400).json({ error: 'Informe o e-mail para criar o login do cliente' });
    }
    if (portal_password && String(portal_password).length < 6) {
      return res.status(400).json({ error: 'A senha do portal deve ter pelo menos 6 caracteres' });
    }
    if (normEmail) {
      const dup = db.prepare('SELECT id FROM saas_clients WHERE LOWER(email) = ?').get(normEmail);
      if (dup) return res.status(409).json({ error: 'Já existe um cliente cadastrado com este e-mail' });
    }

    const wsId = getAdminWorkspaceId(req);
    const clientId = crypto.randomUUID();
    const portalToken = 'cl_' + crypto.randomBytes(12).toString('hex');
    const cleanWhatsapp = (whatsapp || phone || '').replace(/\D/g, '');
    const passwordHash = portal_password ? bcrypt.hashSync(String(portal_password), 10) : null;
    const autoPub = auto_publish === true || auto_publish === 1 ? 1 : 0;
    const selectedDevices = Array.isArray(device_ids) ? device_ids : [];

    db.transaction(() => {
      const provisioned = provisionClientAgencyAccess({
        clientId,
        clientName: company_name || name,
        userId: req.user.id,
        workspaceId: wsId,
        deviceIds: selectedDevices,
        autoPublish: autoPub,
        existingTokenId: null,
      });

      db.prepare(`
        INSERT INTO saas_clients (
          id, name, company_name, document, email, phone, whatsapp, status, notes,
          portal_token, portal_password_hash, agency_token_id, workspace_id, auto_publish
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        clientId, name, company_name || name, document || '', normEmail, phone || '',
        cleanWhatsapp, status || 'active', notes || '', portalToken,
        passwordHash, provisioned ? provisioned.tokenId : null, wsId, autoPub
      );

      const contractId = crypto.randomUUID();
      const price = parseFloat(monthly_price) || 100.00;
      const day = parseInt(due_day, 10) || 10;
      db.prepare(`
        INSERT INTO saas_contracts (id, client_id, plan_name, monthly_price, due_day, payment_method, start_date, end_date, spot_duration_sec, spots_per_cycle, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 15, 1, 'active')
      `).run(contractId, clientId, plan_name || 'Spot 15s Individual', price, day, payment_method || 'PIX', start_date || null, end_date || null);

      if (provisioned && provisioned.screenLinks.length > 0) {
        const insScreen = db.prepare('INSERT INTO saas_contract_screens (contract_id, device_id, playlist_id) VALUES (?, ?, ?)');
        for (const s of provisioned.screenLinks) insScreen.run(contractId, s.device_id, s.playlist_id);
      }

      const invId = crypto.randomUUID();
      const now = new Date();
      const dueDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      db.prepare(`
        INSERT INTO saas_invoices (id, client_id, contract_id, amount, due_date, status, payment_method, notes)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, 'Primeira Mensalidade')
      `).run(invId, clientId, contractId, price, dueDate, payment_method || 'PIX');
    })();

    res.status(201).json({ success: true, clientId, message: 'Cliente cadastrado e telas vinculadas ao portal!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/api/saas/clients/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM saas_clients WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Cliente não encontrado' });

    const {
      name, company_name, document, email, whatsapp, status, notes,
      plan_name, monthly_price, due_day, device_ids, portal_password, auto_publish,
    } = req.body;
    const normEmail = email !== undefined ? String(email || '').trim().toLowerCase() : (existing.email || '');
    if (portal_password && String(portal_password).length < 6) {
      return res.status(400).json({ error: 'A senha do portal deve ter pelo menos 6 caracteres' });
    }
    if (normEmail) {
      const dup = db.prepare('SELECT id FROM saas_clients WHERE LOWER(email) = ? AND id != ?').get(normEmail, existing.id);
      if (dup) return res.status(409).json({ error: 'Outro cliente já usa este e-mail' });
    }

    const wsId = existing.workspace_id || getAdminWorkspaceId(req);
    const autoPub = auto_publish !== undefined ? (auto_publish ? 1 : 0) : existing.auto_publish;
    const passwordHash = portal_password ? bcrypt.hashSync(String(portal_password), 10) : existing.portal_password_hash;

    db.transaction(() => {
      let tokenId = existing.agency_token_id;
      const contract = db.prepare("SELECT * FROM saas_contracts WHERE client_id = ? AND status = 'active'").get(existing.id);

      if (Array.isArray(device_ids)) {
        const provisioned = provisionClientAgencyAccess({
          clientId: existing.id,
          clientName: company_name || name || existing.name,
          userId: req.user.id,
          workspaceId: wsId,
          deviceIds: device_ids,
          autoPublish: autoPub,
          existingTokenId: tokenId,
        });
        tokenId = provisioned ? provisioned.tokenId : tokenId;
        if (contract && provisioned) {
          db.prepare('DELETE FROM saas_contract_screens WHERE contract_id = ?').run(contract.id);
          const insScreen = db.prepare('INSERT INTO saas_contract_screens (contract_id, device_id, playlist_id) VALUES (?, ?, ?)');
          for (const s of provisioned.screenLinks) insScreen.run(contract.id, s.device_id, s.playlist_id);
        }
      } else if (tokenId) {
        db.prepare('UPDATE api_tokens SET auto_publish = ? WHERE id = ?').run(autoPub, tokenId);
      }

      db.prepare(`
        UPDATE saas_clients SET
          name = ?, company_name = ?, document = ?, email = ?, whatsapp = ?, status = ?, notes = ?,
          portal_password_hash = ?, agency_token_id = ?, workspace_id = ?, auto_publish = ?,
          updated_at = strftime('%s','now')
        WHERE id = ?
      `).run(
        name || existing.name,
        company_name !== undefined ? company_name : existing.company_name,
        document !== undefined ? document : existing.document,
        normEmail,
        whatsapp !== undefined ? String(whatsapp).replace(/\D/g, '') : existing.whatsapp,
        status || existing.status,
        notes !== undefined ? notes : existing.notes,
        passwordHash,
        tokenId,
        wsId,
        autoPub,
        existing.id
      );

      if (contract) {
        db.prepare(`
          UPDATE saas_contracts SET
            plan_name = COALESCE(?, plan_name),
            monthly_price = COALESCE(?, monthly_price),
            due_day = COALESCE(?, due_day),
            updated_at = strftime('%s','now')
          WHERE id = ?
        `).run(plan_name || null, monthly_price != null ? parseFloat(monthly_price) : null, due_day != null ? parseInt(due_day, 10) : null, contract.id);
      }
    })();

    res.json({ success: true, message: 'Cliente atualizado com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/api/saas/clients/:id', (req, res) => {
  try {
    const c = db.prepare('SELECT agency_token_id FROM saas_clients WHERE id = ?').get(req.params.id);
    db.transaction(() => {
      if (c && c.agency_token_id) {
        db.prepare("UPDATE api_tokens SET revoked_at = strftime('%s','now') WHERE id = ? OR parent_token_id = ?")
          .run(c.agency_token_id, c.agency_token_id);
      }
      db.prepare('DELETE FROM saas_clients WHERE id = ?').run(req.params.id);
    })();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/saas/screens-and-playlists', (req, res) => {
  try {
    const wsId = getAdminWorkspaceId(req);
    const devicesSql = `
      SELECT d.id, d.name, d.status, d.ip_address, d.playlist_id, p.name as playlist_name,
             COALESCE(dm.ownership_type, 'company') as ownership_type,
             COALESCE(dm.usage_mode, 'shared') as usage_mode,
             dm.asset_code, dm.location_notes, dm.monthly_base_price
      FROM devices d
      LEFT JOIN playlists p ON p.id = d.playlist_id
      LEFT JOIN saas_devices_meta dm ON dm.device_id = d.id
    `;
    const devices = wsId
      ? db.prepare(`${devicesSql} WHERE d.workspace_id = ? ORDER BY d.name ASC`).all(wsId)
      : db.prepare(`${devicesSql} ORDER BY d.name ASC`).all();
    const playlists = wsId
      ? db.prepare('SELECT p.id, p.name, p.workspace_id, (SELECT count(*) FROM playlist_items WHERE playlist_id = p.id) as items_count FROM playlists p WHERE p.workspace_id = ? ORDER BY p.name ASC').all(wsId)
      : db.prepare('SELECT p.id, p.name, p.workspace_id, (SELECT count(*) FROM playlist_items WHERE playlist_id = p.id) as items_count FROM playlists p ORDER BY p.name ASC').all();
    res.json({ devices, playlists });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/api/saas/screens/:deviceId/meta', (req, res) => {
  try {
    const { deviceId } = req.params;
    const wsId = getAdminWorkspaceId(req);
    const device = wsId
      ? db.prepare('SELECT id FROM devices WHERE id = ? AND workspace_id = ?').get(deviceId, wsId)
      : db.prepare('SELECT id FROM devices WHERE id = ?').get(deviceId);
    if (!device) return res.status(404).json({ error: 'Equipamento não encontrado' });

    const { ownership_type, usage_mode, asset_code, location_notes, monthly_base_price } = req.body || {};
    const validTypes = ['company', 'hybrid', 'client'];
    const type = validTypes.includes(ownership_type) ? ownership_type : 'company';
    const validUsage = ['shared', 'dedicated'];
    const usage = validUsage.includes(usage_mode) ? usage_mode : 'shared';

    const tvOwner = type === 'company' ? 'company' : 'client';
    const boxOwner = type === 'client' ? 'client' : 'company';
    const basePrice = monthly_base_price !== '' && monthly_base_price !== null && monthly_base_price !== undefined
      ? parseFloat(monthly_base_price)
      : null;

    db.prepare(`
      INSERT INTO saas_devices_meta (device_id, ownership_type, usage_mode, tv_owner, box_owner, asset_code, location_notes, monthly_base_price, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, strftime('%s','now'))
      ON CONFLICT(device_id) DO UPDATE SET
        ownership_type = excluded.ownership_type,
        usage_mode = excluded.usage_mode,
        tv_owner = excluded.tv_owner,
        box_owner = excluded.box_owner,
        asset_code = excluded.asset_code,
        location_notes = excluded.location_notes,
        monthly_base_price = excluded.monthly_base_price,
        updated_at = strftime('%s','now')
    `).run(deviceId, type, usage, tvOwner, boxOwner, asset_code || null, location_notes || null, Number.isFinite(basePrice) ? basePrice : null);

    res.json({ success: true, message: 'Configuração de equipamento salva com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/saas/invoices', (req, res) => {
  try {
    const { status } = req.query;
    let sql = 'SELECT i.*, c.name as client_name, c.company_name, c.phone, c.whatsapp FROM saas_invoices i JOIN saas_clients c ON c.id = i.client_id WHERE 1=1';
    const params = [];
    if (status && status !== 'all') { sql += ' AND i.status = ?'; params.push(status); }
    sql += ' ORDER BY i.due_date DESC';
    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/invoices/:id/pay', (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    db.prepare("UPDATE saas_invoices SET status = 'paid', paid_date = ? WHERE id = ?").run(today, req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/saas/media', (req, res) => {
  try {
    const wsId = getAdminWorkspaceId(req);
    const { playlist_id } = req.query;
    let sql = `
      SELECT pi.id, pi.playlist_id, pi.content_id, pi.widget_id,
             COALESCE(pi.duration_sec, c.duration_sec, 15) AS duration_sec,
             p.name AS playlist_name, p.status AS playlist_status,
             COALESCE(sm.title, c.filename, w.name, 'Mídia') AS title,
             COALESCE(c.filename, w.name, 'Widget/Mídia') AS file_name,
             COALESCE(c.mime_type, 'widget') AS mime_type,
             COALESCE(c.file_size, 0) AS file_size,
             sm.id AS saas_media_id,
             COALESCE(sc.company_name, sc.name, 'Rede / Interno') AS client_name
      FROM playlist_items pi
      JOIN playlists p ON p.id = pi.playlist_id
      LEFT JOIN content c ON c.id = pi.content_id
      LEFT JOIN widgets w ON w.id = pi.widget_id
      LEFT JOIN saas_media sm ON sm.content_id = pi.content_id
      LEFT JOIN saas_clients sc ON sc.id = sm.client_id
      WHERE 1=1
    `;
    const params = [];
    if (wsId) { sql += ' AND p.workspace_id = ?'; params.push(wsId); }
    if (playlist_id) {
      sql += ' AND (pi.playlist_id = ? OR pi.playlist_id IN (SELECT child_playlist_id FROM playlist_items WHERE playlist_id = ? AND child_playlist_id IS NOT NULL))';
      params.push(playlist_id, playlist_id);
    }
    sql += ' AND (pi.content_id IS NOT NULL OR pi.widget_id IS NOT NULL) ORDER BY p.name ASC, pi.sort_order ASC, pi.id ASC LIMIT 200';
    res.json(db.prepare(sql).all(...params));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/media/upload', upload.single('mediaFile'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    const { client_id, contract_id, title, duration_sec, target_playlist_id } = req.body;
    if (!client_id) return res.status(400).json({ error: 'client_id é obrigatório' });

    const wsId = getAdminWorkspaceId(req);
    const mediaId = crypto.randomUUID();
    const contentId = crypto.randomUUID();
    const duration = parseFloat(duration_sec) || 15.0;

    try {
      db.prepare(`
        INSERT INTO content (id, user_id, workspace_id, filename, filepath, mime_type, file_size, duration_sec, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, strftime('%s','now'), strftime('%s','now'))
      `).run(contentId, req.user.id, wsId, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, duration);
    } catch {}

    db.prepare(`
      INSERT INTO saas_media (id, client_id, contract_id, content_id, title, file_name, file_path, file_size, mime_type, duration_sec, status, target_playlist_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)
    `).run(mediaId, client_id, contract_id || null, contentId, title || req.file.originalname, req.file.originalname, req.file.filename, req.file.size, req.file.mimetype, duration, target_playlist_id || null);

    res.json({ success: true, mediaId, fileName: req.file.filename });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/media/:id/publish-to-tv', (req, res) => {
  try {
    const { playlist_id } = req.body;
    const media = db.prepare('SELECT * FROM saas_media WHERE id = ?').get(req.params.id);
    if (!media) return res.status(404).json({ error: 'Mídia não encontrada' });
    const targetPl = playlist_id || media.target_playlist_id;
    if (!targetPl) return res.status(400).json({ error: 'Selecione uma playlist' });

    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 as next_order FROM playlist_items WHERE playlist_id = ?').get(targetPl).next_order;
    db.prepare('INSERT INTO playlist_items (playlist_id, content_id, duration_sec, sort_order) VALUES (?, ?, ?, ?)').run(targetPl, media.content_id, media.duration_sec || 15, maxOrder);
    db.prepare("UPDATE playlists SET status = 'published', updated_at = strftime('%s','now') WHERE id = ?").run(targetPl);
    db.prepare("UPDATE saas_media SET status = 'approved', target_playlist_id = ? WHERE id = ?").run(targetPl, media.id);

    res.json({ success: true, message: 'Anúncio publicado na TV com sucesso!' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/clients/:id/agency-key', (req, res) => {
  try {
    const wsId = getAdminWorkspaceId(req);
    const client = wsId
      ? db.prepare('SELECT id, name, agency_token_id FROM saas_clients WHERE id = ? AND (workspace_id = ? OR workspace_id IS NULL)').get(req.params.id, wsId)
      : db.prepare('SELECT id, name, agency_token_id FROM saas_clients WHERE id = ?').get(req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });
    if (!client.agency_token_id) {
      return res.status(400).json({ error: 'Nenhuma tela vinculada a este cliente ainda. Edite o cliente e vincule pelo menos uma TV.' });
    }

    const tok = db.prepare("SELECT id, revoked_at FROM api_tokens WHERE id = ? AND scope = 'agency'").get(client.agency_token_id);
    if (!tok || tok.revoked_at) {
      return res.status(400).json({ error: 'Acesso do cliente revogado ou inválido.' });
    }

    const raw = generateToken();
    db.prepare('UPDATE api_tokens SET token_hash = ?, prefix = ? WHERE id = ?').run(hashToken(raw), displayPrefix(raw), tok.id);
    res.json({ success: true, token: raw, prefix: displayPrefix(raw) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function buildComodatoData(client, devicesList, contractMode = 'paid') {
  const items = devicesList
    .filter(d => {
      const own = d.ownership_type || 'company';
      return own === 'company' || own === 'hybrid';
    })
    .map(d => {
      const own = d.ownership_type || 'company';
      const defaultVal = own === 'company' ? 1800.0 : 350.0;
      const desc = own === 'company'
        ? 'Televisor + TV Box (Kit Completo)'
        : 'TV Box Player (Empréstimo)';
      return {
        device_id: d.id || d.device_id,
        device_name: d.name || d.device_name || 'Tela',
        ownership_type: own,
        equipment_desc: desc,
        asset_code: d.asset_code || 'A definir na instalação',
        location_notes: d.location_notes || '',
        replacement_value: defaultVal
      };
    });

  const totalValue = items.reduce((sum, it) => sum + (Number(it.replacement_value) || 0), 0);
  const clientLabel = client.company_name ? `${client.company_name} (${client.name})` : client.name;
  const docLabel = client.document || 'Não informado';
  const itemsLines = items.map((it, idx) =>
    `${idx + 1}. ${it.device_name} — ${it.equipment_desc} | Patrimônio/Série: ${it.asset_code} | Valor de reposição: R$ ${it.replacement_value.toFixed(2)}`
  ).join('\n');

  const termsText = [
    'TERMO DE COMODATO DE EQUIPAMENTOS ELETRÔNICOS — ARCO INDOOR',
    '',
    'COMODANTE: ARCO TECH / ARCO INDOOR MÍDIA DIGITAL',
    `COMODATÁRIO: ${clientLabel} — CPF/CNPJ: ${docLabel}`,
    '',
    'CLÁUSULA 1ª — DO OBJETO:',
    contractMode === 'shared_partner'
      ? 'A COMODANTE entrega ao COMODATÁRIO, a título de comodato (empréstimo gratuito vinculado à parceria de TV Compartilhada / permuta de espaço para exibição de mídia da COMODANTE e de anunciantes da rede, sem cobrança mensal ao COMODATÁRIO), os equipamentos abaixo descritos:'
      : 'A COMODANTE entrega ao COMODATÁRIO, a título de comodato (empréstimo gratuito vinculado à assinatura mensal vigente), os equipamentos abaixo descritos:',
    itemsLines,
    `Valor total declarado dos equipamentos: R$ ${totalValue.toFixed(2)}`,
    '',
    'CLÁUSULA 2ª — DA FINALIDADE E GUARDA:',
    'Os equipamentos destinam-se exclusivamente à exibição de conteúdo pela plataforma Arco Indoor / ScreenTinker no estabelecimento do COMODATÁRIO, sendo vedada a cessão, sublocação, empréstimo a terceiros ou remoção sem autorização prévia.',
    '',
    'CLÁUSULA 3ª — DA CONSERVAÇÃO E DEVOLUÇÃO:',
    'O COMODATÁRIO compromete-se a zelar pela integridade física e elétrica dos aparelhos. Em caso de encerramento ou cancelamento do contrato de assinatura, os equipamentos deverão ser devolvidos em perfeitas condições de funcionamento no prazo de até 5 (cinco) dias úteis, sob pena de cobrança do valor de reposição declarado acima em caso de extravio, dano por mau uso ou não devolução.',
    '',
    'CLÁUSULA 4ª — DA MANUTENÇÃO:',
    'Defeitos naturais de funcionamento ou falhas de software serão reparados ou substituídos pela COMODANTE sem custo adicional ao COMODATÁRIO, desde que não decorram de queda, umidade, violação de lacre ou descarga elétrica.',
    '',
    'CLÁUSULA 5ª — DO FORO:',
    'Fica eleito o foro da comarca da sede da COMODANTE para dirimir quaisquer dúvidas oriundas deste termo.'
  ].join('\n');

  return { items, totalValue, termsText };
}

router.post('/api/saas/clients/:id/comodato', (req, res) => {
  try {
    const client = db.prepare('SELECT * FROM saas_clients WHERE id = ?').get(req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

    const contract = db.prepare("SELECT * FROM saas_contracts WHERE client_id = ? AND status = 'active'").get(client.id);
    let devicesList = [];
    if (contract) {
      devicesList = db.prepare(`
        SELECT d.id, d.name,
               COALESCE(dm.ownership_type, 'company') as ownership_type,
               dm.asset_code, dm.location_notes
        FROM saas_contract_screens cs
        JOIN devices d ON d.id = cs.device_id
        LEFT JOIN saas_devices_meta dm ON dm.device_id = d.id
        WHERE cs.contract_id = ?
      `).all(contract.id);
    }

    const comodatoDevices = devicesList.filter(d => d.ownership_type === 'company' || d.ownership_type === 'hybrid');
    if (comodatoDevices.length === 0) {
      return res.status(400).json({ error: 'Este cliente não possui telas da organização (TV ou TV Box) vinculadas ao contrato.' });
    }

    const contractMode = contract && Number(contract.monthly_price) === 0 ? 'shared_partner' : 'paid';
    const { items, totalValue, termsText } = buildComodatoData(client, comodatoDevices, contractMode);
    const comodatoId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO saas_comodatos (id, client_id, contract_id, items_json, total_value, terms_text, status)
      VALUES (?, ?, ?, ?, ?, ?, 'pending')
    `).run(comodatoId, client.id, contract ? contract.id : null, JSON.stringify(items), totalValue, termsText);

    const created = db.prepare('SELECT * FROM saas_comodatos WHERE id = ?').get(comodatoId);
    res.json({ success: true, comodato: created });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/comodatos/:id/mark-physical', (req, res) => {
  try {
    const comodato = db.prepare('SELECT * FROM saas_comodatos WHERE id = ?').get(req.params.id);
    if (!comodato) return res.status(404).json({ error: 'Comodato não encontrado' });

    db.prepare(`
      UPDATE saas_comodatos
      SET status = 'signed_physical',
          signed_at = strftime('%s','now'),
          updated_at = strftime('%s','now')
      WHERE id = ?
    `).run(req.params.id);

    res.json({ success: true, message: 'Comodato marcado como assinado fisicamente.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/saas/comodatos/:id/mark-returned', (req, res) => {
  try {
    const comodato = db.prepare('SELECT * FROM saas_comodatos WHERE id = ?').get(req.params.id);
    if (!comodato) return res.status(404).json({ error: 'Comodato não encontrado' });

    db.prepare(`
      UPDATE saas_comodatos
      SET status = 'returned',
          updated_at = strftime('%s','now')
      WHERE id = ?
    `).run(req.params.id);

    res.json({ success: true, message: 'Equipamentos marcados como devolvidos.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Arquivos estáticos e SPA
router.use(express.static(PUBLIC_DIR));
router.get('/portal/:token', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'portal.html')));
router.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

module.exports = router;
