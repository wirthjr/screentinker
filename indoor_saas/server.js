'use strict';

const path = require('path');
const fs = require('fs');

// Permite carregar módulos instalados no servidor screentinker sem precisar duplicar node_modules
module.paths.push(path.join(__dirname, '..', 'screentinker', 'server', 'node_modules'));
module.paths.push(path.join(__dirname, '..', 'server', 'node_modules'));
module.paths.push('/app/server/node_modules');

const express = require('express');
const cors = require('cors');
const multer = require('multer');
const crypto = require('crypto');
const { db, dbPath } = require('./db');

const app = express();
const PORT = process.env.SAAS_PORT || 3050;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Diretório de uploads (compartilhado com ScreenTinker para as TVs poderem ler)
const uploadDirCandidates = [
  path.join(__dirname, '..', 'screentinker', 'server', 'uploads', 'content'),
  path.join(__dirname, '..', 'server', 'uploads', 'content'),
  '/opt/apps/indoor/server/uploads/content',
  path.join(__dirname, 'uploads')
];

let UPLOAD_DIR = uploadDirCandidates.find(d => fs.existsSync(d));
if (!UPLOAD_DIR) {
  UPLOAD_DIR = path.join(__dirname, 'uploads');
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Configuração de upload com Multer
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueName = `ad_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, uniqueName);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 150 * 1024 * 1024 } // 150 MB
});

// Arquivos estáticos da aplicação SaaS
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

// ==========================================
// API - DASHBOARD E KPIs
// ==========================================
app.get('/api/saas/dashboard', (req, res) => {
  try {
    // 1. Clientes
    const totalClients = db.prepare('SELECT count(*) as c FROM saas_clients').get().c;
    const activeClients = db.prepare("SELECT count(*) as c FROM saas_clients WHERE status = 'active'").get().c;
    const pendingMediaClients = db.prepare("SELECT count(*) as c FROM saas_clients WHERE status = 'pending_media'").get().c;
    const overdueClients = db.prepare("SELECT count(*) as c FROM saas_clients WHERE status = 'overdue'").get().c;

    // 2. MRR (Receita Recorrente Mensal de contratos ativos)
    const mrrRow = db.prepare(`
      SELECT COALESCE(SUM(monthly_price), 0) as total 
      FROM saas_contracts 
      WHERE status = 'active'
    `).get();
    const mrr = mrrRow.total;

    // 3. Faturamento deste mês (Pagas)
    const currentMonth = new Date().toISOString().slice(0, 7); // '2026-11'
    const billedRow = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) as total 
      FROM saas_invoices 
      WHERE due_date LIKE ? AND status = 'paid'
    `).get(`${currentMonth}%`);

    const pendingBilledRow = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) as total 
      FROM saas_invoices 
      WHERE due_date LIKE ? AND status != 'paid'
    `).get(`${currentMonth}%`);

    // 4. Telas / TVs do ScreenTinker
    const totalDevices = db.prepare('SELECT count(*) as c FROM devices').get().c;
    const onlineDevices = db.prepare("SELECT count(*) as c FROM devices WHERE status = 'online'").get().c;

    // 5. Total de Spots veiculando
    const activeSpots = db.prepare("SELECT count(*) as c FROM saas_media WHERE status = 'approved'").get().c;

    // 6. Próximos vencimentos
    const upcomingInvoices = db.prepare(`
      SELECT i.*, c.name as client_name, c.company_name, c.whatsapp
      FROM saas_invoices i
      JOIN saas_clients c ON c.id = i.client_id
      WHERE i.status != 'paid'
      ORDER BY i.due_date ASC
      LIMIT 5
    `).all();

    // 7. Gráfico de Faturamento últimos 6 meses (Simulação/Dados)
    const months = ['Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov'];
    const revenueHistory = [450, 520, 600, 650, 670, mrr];

    res.json({
      mrr,
      billedThisMonth: billedRow.total,
      pendingThisMonth: pendingBilledRow.total,
      totalClients,
      activeClients,
      pendingMediaClients,
      overdueClients,
      totalDevices,
      onlineDevices,
      activeSpots,
      upcomingInvoices,
      revenueHistory: {
        labels: months,
        data: revenueHistory
      }
    });
  } catch (err) {
    console.error('[Dashboard Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API - CLIENTES
// ==========================================
app.get('/api/saas/clients', (req, res) => {
  try {
    const { status, search } = req.query;
    let sql = `
      SELECT c.*, 
             co.plan_name, co.monthly_price, co.due_day, co.id as contract_id,
             (SELECT count(*) FROM saas_contract_screens WHERE contract_id = co.id) as screens_count,
             (SELECT count(*) FROM saas_media WHERE client_id = c.id) as media_count
      FROM saas_clients c
      LEFT JOIN saas_contracts co ON co.client_id = c.id AND co.status = 'active'
      WHERE 1=1
    `;
    const params = [];

    if (status && status !== 'all') {
      sql += ' AND c.status = ?';
      params.push(status);
    }
    if (search) {
      sql += ' AND (c.name LIKE ? OR c.company_name LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)';
      const term = `%${search}%`;
      params.push(term, term, term, term);
    }

    sql += ' ORDER BY c.created_at DESC';
    const clients = db.prepare(sql).all(...params);
    res.json(clients);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/saas/clients/:id', (req, res) => {
  try {
    const client = db.prepare('SELECT * FROM saas_clients WHERE id = ?').get(req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

    const contract = db.prepare("SELECT * FROM saas_contracts WHERE client_id = ? AND status = 'active'").get(client.id);
    let screens = [];
    if (contract) {
      screens = db.prepare(`
        SELECT cs.*, d.name as device_name, d.status as device_status, p.name as playlist_name
        FROM saas_contract_screens cs
        LEFT JOIN devices d ON d.id = cs.device_id
        LEFT JOIN playlists p ON p.id = cs.playlist_id
        WHERE cs.contract_id = ?
      `).all(contract.id);
    }

    const invoices = db.prepare('SELECT * FROM saas_invoices WHERE client_id = ? ORDER BY due_date DESC').all(client.id);
    const media = db.prepare('SELECT * FROM saas_media WHERE client_id = ? ORDER BY created_at DESC').all(client.id);

    res.json({ client, contract, screens, invoices, media });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/saas/clients', (req, res) => {
  try {
    const {
      name, company_name, document, email, phone, whatsapp, status, notes,
      plan_name, monthly_price, due_day, payment_method, start_date, end_date,
      device_ids // Array de IDs de telas contratadas
    } = req.body;

    if (!name) return res.status(400).json({ error: 'Nome do cliente é obrigatório' });

    const clientId = crypto.randomUUID();
    const portalToken = 'cl_' + crypto.randomBytes(12).toString('hex');
    const cleanWhatsapp = (whatsapp || phone || '').replace(/\D/g, '');

    db.transaction(() => {
      // 1. Inserir Cliente
      db.prepare(`
        INSERT INTO saas_clients (id, name, company_name, document, email, phone, whatsapp, status, notes, portal_token)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        clientId, name, company_name || name, document || '', email || '',
        phone || '', cleanWhatsapp, status || 'active', notes || '', portalToken
      );

      // 2. Inserir Contrato
      const contractId = crypto.randomUUID();
      const price = parseFloat(monthly_price) || 100.00;
      const day = parseInt(due_day, 10) || 10;

      db.prepare(`
        INSERT INTO saas_contracts (id, client_id, plan_name, monthly_price, due_day, payment_method, start_date, end_date, spot_duration_sec, spots_per_cycle, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 15, 1, 'active')
      `).run(
        contractId, clientId, plan_name || 'Spot 15s Individual',
        price, day, payment_method || 'PIX', start_date || null, end_date || null
      );

      // 3. Vincular Telas
      if (Array.isArray(device_ids) && device_ids.length > 0) {
        const insertScreen = db.prepare(`
          INSERT INTO saas_contract_screens (contract_id, device_id, playlist_id)
          VALUES (?, ?, ?)
        `);
        for (const devId of device_ids) {
          // Busca a playlist vinculada ao dispositivo
          const dev = db.prepare('SELECT playlist_id FROM devices WHERE id = ?').get(devId);
          insertScreen.run(contractId, devId, dev ? dev.playlist_id : null);
        }
      }

      // 4. Gerar primeira fatura
      const invId = crypto.randomUUID();
      const now = new Date();
      const dueDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      db.prepare(`
        INSERT INTO saas_invoices (id, client_id, contract_id, amount, due_date, status, payment_method, notes)
        VALUES (?, ?, ?, ?, ?, 'pending', ?, 'Primeira Mensalidade')
      `).run(invId, clientId, contractId, price, dueDate, payment_method || 'PIX');
    })();

    res.json({ success: true, clientId, message: 'Cliente cadastrado com sucesso!' });
  } catch (err) {
    console.error('[Create Client Error]', err);
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/saas/clients/:id', (req, res) => {
  try {
    const { name, company_name, document, email, phone, whatsapp, status, notes, monthly_price, due_day } = req.body;
    const cleanWhatsapp = (whatsapp || phone || '').replace(/\D/g, '');

    db.transaction(() => {
      db.prepare(`
        UPDATE saas_clients
        SET name = ?, company_name = ?, document = ?, email = ?, phone = ?, whatsapp = ?, status = ?, notes = ?, updated_at = strftime('%s','now')
        WHERE id = ?
      `).run(name, company_name, document, email, phone, cleanWhatsapp, status, notes, req.params.id);

      if (monthly_price !== undefined || due_day !== undefined) {
        db.prepare(`
          UPDATE saas_contracts
          SET monthly_price = COALESCE(?, monthly_price),
              due_day = COALESCE(?, due_day),
              updated_at = strftime('%s','now')
          WHERE client_id = ? AND status = 'active'
        `).run(parseFloat(monthly_price) || null, parseInt(due_day, 10) || null, req.params.id);
      }
    })();

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/saas/clients/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM saas_clients WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API - TELAS E PLAYLISTS DO SCREENTINKER
// ==========================================
app.get('/api/saas/screens-and-playlists', (req, res) => {
  try {
    const devices = db.prepare(`
      SELECT d.id, d.name, d.status, d.ip_address, d.playlist_id,
             p.name as playlist_name
      FROM devices d
      LEFT JOIN playlists p ON p.id = d.playlist_id
      ORDER BY d.name ASC
    `).all();

    const playlists = db.prepare(`
      SELECT p.id, p.name, p.workspace_id,
             (SELECT count(*) FROM playlist_items WHERE playlist_id = p.id) as items_count
      FROM playlists p
      ORDER BY p.name ASC
    `).all();

    res.json({ devices, playlists });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API - FATURAS E COBRANÇAS
// ==========================================
app.get('/api/saas/invoices', (req, res) => {
  try {
    const { status } = req.query;
    let sql = `
      SELECT i.*, c.name as client_name, c.company_name, c.phone, c.whatsapp
      FROM saas_invoices i
      JOIN saas_clients c ON c.id = i.client_id
      WHERE 1=1
    `;
    const params = [];
    if (status && status !== 'all') {
      sql += ' AND i.status = ?';
      params.push(status);
    }
    sql += ' ORDER BY i.due_date DESC';
    const invoices = db.prepare(sql).all(...params);
    res.json(invoices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/saas/invoices/:id/pay', (req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    db.prepare(`
      UPDATE saas_invoices
      SET status = 'paid', paid_date = ?
      WHERE id = ?
    `).run(today, req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API - MÍDIA E VÍNCULO DIRETO COM A TV
// ==========================================
app.post('/api/saas/media/upload', upload.single('mediaFile'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });

    const { client_id, contract_id, title, duration_sec, target_playlist_id } = req.body;
    if (!client_id) return res.status(400).json({ error: 'client_id é obrigatório' });

    const mediaId = crypto.randomUUID();
    const duration = parseFloat(duration_sec) || 15.0;

    // Cadastra também na tabela nativa 'content' do ScreenTinker para compatibilidade total
    const contentId = crypto.randomUUID();
    try {
      db.prepare(`
        INSERT INTO content (id, filename, filepath, mime_type, file_size, duration_sec, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, strftime('%s','now'), strftime('%s','now'))
      `).run(contentId, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, duration);
    } catch (e) {
      console.warn('[ScreenTinker Content Sync Warning]', e.message);
    }

    db.prepare(`
      INSERT INTO saas_media (id, client_id, contract_id, content_id, title, file_name, file_path, file_size, mime_type, duration_sec, status, target_playlist_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)
    `).run(
      mediaId, client_id, contract_id || null, contentId,
      title || req.file.originalname, req.file.originalname, req.file.filename,
      req.file.size, req.file.mimetype, duration, target_playlist_id || null
    );

    res.json({
      success: true,
      mediaId,
      fileName: req.file.filename,
      message: 'Mídia enviada com sucesso!'
    });
  } catch (err) {
    console.error('[Upload Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// PUBLICAR DIRETAMENTE NA PLAYLIST DA TV (Integração Direta com o Player ScreenTinker)
app.post('/api/saas/media/:id/publish-to-tv', (req, res) => {
  try {
    const { playlist_id } = req.body;
    const media = db.prepare('SELECT * FROM saas_media WHERE id = ?').get(req.params.id);
    if (!media) return res.status(404).json({ error: 'Mídia não encontrada' });

    const targetPl = playlist_id || media.target_playlist_id;
    if (!targetPl) return res.status(400).json({ error: 'Selecione uma playlist para vincular' });

    // Insere o item na tabela playlist_items do ScreenTinker
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 as next_order FROM playlist_items WHERE playlist_id = ?').get(targetPl).next_order;
    
    db.prepare(`
      INSERT INTO playlist_items (playlist_id, content_id, duration_sec, sort_order)
      VALUES (?, ?, ?, ?)
    `).run(targetPl, media.content_id, media.duration_sec || 15, maxOrder);

    // Marca a playlist como atualizada para acionar o player da TV
    db.prepare(`
      UPDATE playlists 
      SET status = 'published', updated_at = strftime('%s','now') 
      WHERE id = ?
    `).run(targetPl);

    db.prepare('UPDATE saas_media SET status = "approved", target_playlist_id = ? WHERE id = ?').run(targetPl, media.id);

    res.json({ success: true, message: 'Anúncio publicado na TV com sucesso!' });
  } catch (err) {
    console.error('[Publish to TV Error]', err);
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// API - PORTAL DO CLIENTE (AUTOATENDIMENTO)
// ==========================================
app.get('/api/saas/portal/:token', (req, res) => {
  try {
    const client = db.prepare(`
      SELECT id, name, company_name, email, phone, whatsapp, status, notes
      FROM saas_clients WHERE portal_token = ?
    `).get(req.params.token);

    if (!client) return res.status(404).json({ error: 'Acesso inválido ou expirado' });

    const contract = db.prepare("SELECT * FROM saas_contracts WHERE client_id = ? AND status = 'active'").get(client.id);
    let screens = [];
    if (contract) {
      screens = db.prepare(`
        SELECT cs.*, d.name as device_name, d.status as device_status
        FROM saas_contract_screens cs
        JOIN devices d ON d.id = cs.device_id
        WHERE cs.contract_id = ?
      `).all(contract.id);
    }

    const invoices = db.prepare('SELECT id, amount, due_date, status, payment_method FROM saas_invoices WHERE client_id = ? ORDER BY due_date DESC LIMIT 3').all(client.id);
    const media = db.prepare('SELECT id, title, file_name, file_path, duration_sec, status, created_at FROM saas_media WHERE client_id = ? ORDER BY created_at DESC').all(client.id);

    res.json({ client, contract, screens, invoices, media });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Rota de fallback para SPA
app.get('/portal/:token', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'portal.html'));
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Inicia servidor
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n======================================================`);
  console.log(`  🎯 ARCO INDOOR - PAINEL SAAS DE GESTÃO DE MÍDIA`);
  console.log(`======================================================`);
  console.log(`  Painel do Gestor:    http://localhost:${PORT}`);
  console.log(`  Porta Ativa:         ${PORT}`);
  console.log(`  Banco ScreenTinker:  ${dbPath}`);
  console.log(`  Uploads:             ${UPLOAD_DIR}`);
  console.log(`======================================================\n`);
});
