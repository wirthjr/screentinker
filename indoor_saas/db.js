'use strict';

const path = require('path');
const fs = require('fs');

// Permite carregar módulos instalados no servidor screentinker sem precisar duplicar node_modules
module.paths.push(path.join(__dirname, '..', 'screentinker', 'server', 'node_modules'));
module.paths.push(path.join(__dirname, '..', 'server', 'node_modules'));
module.paths.push('/app/server/node_modules');

const Database = require('better-sqlite3');

// Resolve caminho do banco de dados (mesmo do ScreenTinker)
const candidatePaths = [
  process.env.DB_PATH,
  process.env.DATA_DIR ? path.join(process.env.DATA_DIR, 'db', 'remote_display.db') : null,
  '/data/db/remote_display.db',
  path.join(__dirname, '..', 'screentinker', 'server', 'db', 'remote_display.db'),
  path.join(__dirname, '..', 'server', 'db', 'remote_display.db'),
  '/opt/apps/indoor/server/db/remote_display.db',
  '/data/remote_display.db'
];

let dbPath = null;
for (const p of candidatePaths) {
  if (p && fs.existsSync(p)) {
    dbPath = p;
    break;
  }
}

if (!dbPath) {
  // Fallback para desenvolvimento local
  dbPath = path.join(__dirname, '..', 'screentinker', 'server', 'db', 'remote_display.db');
}

console.log(`[Indoor-SaaS] Conectando ao banco de dados: ${dbPath}`);
const db = new Database(dbPath, { verbose: null });
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Inicialização das tabelas de Gestão SaaS (prefixo saas_ para nunca colidir com o ScreenTinker)
function initSaasTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saas_clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      company_name TEXT,
      document TEXT,
      email TEXT,
      phone TEXT,
      whatsapp TEXT,
      status TEXT NOT NULL DEFAULT 'active', -- 'active', 'inactive', 'pending_media', 'overdue'
      notes TEXT,
      portal_token TEXT UNIQUE,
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
      status TEXT NOT NULL DEFAULT 'active', -- 'active', 'suspended', 'cancelled'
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
      status TEXT NOT NULL DEFAULT 'pending', -- 'paid', 'pending', 'overdue'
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
      file_size INTEGER NOT NULL DEFAULT 0,
      mime_type TEXT NOT NULL,
      duration_sec REAL DEFAULT 15,
      status TEXT NOT NULL DEFAULT 'approved', -- 'approved', 'pending_review', 'rejected', 'paused'
      target_playlist_id TEXT,
      created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
    );
  `);

  // Se não houver clientes cadastrados ainda, insere dados iniciais de demonstração
  const count = db.prepare('SELECT count(*) as c FROM saas_clients').get().c;
  if (count === 0) {
    console.log('[Indoor-SaaS] Inserindo clientes iniciais de demonstração...');
    const crypto = require('crypto');
    
    // Buscar uma TV e uma playlist existentes
    const device = db.prepare('SELECT id, name FROM devices WHERE status != "blocked" LIMIT 1').get();
    const playlist = db.prepare('SELECT id, name FROM playlists LIMIT 1').get();
    
    const deviceId = device ? device.id : null;
    const playlistId = playlist ? playlist.id : null;

    const clients = [
      {
        id: crypto.randomUUID(),
        name: 'Carlos Alberto Silva',
        company_name: 'Ótica Visão Mais',
        document: '32.145.890/0001-22',
        email: 'contato@visaomais.com.br',
        phone: '(51) 99876-5432',
        whatsapp: '51998765432',
        status: 'active',
        plan: 'Spot 15s Individual (TV Quarto)',
        price: 150.00,
        due_day: 10,
        invoice_status: 'paid',
        notes: 'Cliente renovado em Novembro. Veiculação diária de spot de 15s.'
      },
      {
        id: crypto.randomUUID(),
        name: 'Dra. Fernanda Rocha',
        company_name: 'Clínica Odonto Prime',
        document: '18.990.231/0001-44',
        email: 'adm@odontoprime.med.br',
        phone: '(51) 98122-3344',
        whatsapp: '51981223344',
        status: 'active',
        plan: 'Circuito 2 Telas',
        price: 280.00,
        due_day: 15,
        invoice_status: 'pending',
        notes: 'Pagamento via PIX. Vencimento próximo dia 15.'
      },
      {
        id: crypto.randomUUID(),
        name: 'Rodrigo Medeiros',
        company_name: 'Barbearia Don Corleone',
        document: '41.229.001/0001-77',
        email: 'doncorleone@gmail.com',
        phone: '(51) 99233-8899',
        whatsapp: '51992338899',
        status: 'pending_media',
        plan: 'Spot 15s Local',
        price: 120.00,
        due_day: 20,
        invoice_status: 'paid',
        notes: 'Aguardando envio do novo vídeo promocional de final de ano.'
      },
      {
        id: crypto.randomUUID(),
        name: 'Juliana Pires',
        company_name: 'Pizzaria Bella Forneria',
        document: '29.333.112/0001-88',
        email: 'bella@forneria.com.br',
        phone: '(51) 99766-1122',
        whatsapp: '51997661122',
        status: 'overdue',
        plan: 'Spot 15s Horário Nobre',
        price: 150.00,
        due_day: 5,
        invoice_status: 'overdue',
        notes: 'Fatura de Novembro em atraso. Entrar em contato via WhatsApp.'
      }
    ];

    const insertClient = db.prepare(`
      INSERT INTO saas_clients (id, name, company_name, document, email, phone, whatsapp, status, notes, portal_token)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertContract = db.prepare(`
      INSERT INTO saas_contracts (id, client_id, plan_name, monthly_price, due_day, payment_method, start_date, end_date, spot_duration_sec, spots_per_cycle, status)
      VALUES (?, ?, ?, ?, ?, 'PIX', '2026-11-01', '2027-11-01', 15, 1, 'active')
    `);

    const insertScreen = db.prepare(`
      INSERT INTO saas_contract_screens (contract_id, device_id, playlist_id)
      VALUES (?, ?, ?)
    `);

    const insertInvoice = db.prepare(`
      INSERT INTO saas_invoices (id, client_id, contract_id, amount, due_date, paid_date, status, payment_method, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'PIX', ?)
    `);

    for (const c of clients) {
      const portalToken = 'cl_' + crypto.randomBytes(12).toString('hex');
      insertClient.run(c.id, c.name, c.company_name, c.document, c.email, c.phone, c.whatsapp, c.status, c.notes, portalToken);

      const contractId = crypto.randomUUID();
      insertContract.run(contractId, c.id, c.plan, c.price, c.due_day);

      if (deviceId) {
        insertScreen.run(contractId, deviceId, playlistId);
      }

      const invId = crypto.randomUUID();
      const dueDate = `2026-11-${String(c.due_day).padStart(2, '0')}`;
      const paidDate = c.invoice_status === 'paid' ? '2026-11-05' : null;
      insertInvoice.run(invId, c.id, contractId, c.price, dueDate, paidDate, c.invoice_status, `Mensalidade 11/2026 - ${c.plan}`);
    }
    console.log('[Indoor-SaaS] Clientes iniciais criados com sucesso!');
  }
}

initSaasTables();

module.exports = { db, dbPath };
