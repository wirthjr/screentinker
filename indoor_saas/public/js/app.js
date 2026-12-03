'use strict';

(function() {
  const origFetch = window.fetch.bind(window);
  window.fetch = async function(input, init = {}) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.startsWith('/gestao/api/saas/')) {
      const token = localStorage.getItem('token');
      const headers = new Headers(init.headers || {});
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await origFetch(input, { ...init, headers });
      if (res.status === 401) {
        window.location.href = '/app#/login';
        throw new Error('Autenticação necessária');
      }
      return res;
    }
    return origFetch(input, init);
  };
})();

const app = {
  data: {
    dashboard: null,
    clients: [],
    screens: [],
    playlists: [],
    plans: [],
    invoices: [],
    media: []
  },
  chart: null,

  init: async function() {
    this.setupTabs();
    await this.refreshAll();
  },

  setupTabs: function() {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', () => {
        document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
        
        item.classList.add('active');
        const targetTab = item.getAttribute('data-tab');
        const tabEl = document.getElementById(targetTab);
        if (tabEl) tabEl.style.display = 'block';

        // Atualiza títulos do header
        const titles = {
          'tab-dashboard': ['Painel de Gestão Comercial', 'Métricas de Faturamento, Clientes e Grade de Exibição das TVs'],
          'tab-clients': ['Carteira de Clientes Anunciantes', 'Gestão cadastral, contratos e status financeiro'],
          'tab-screens': ['TVs da Rede & Ocupação', 'Telas conectadas e distribuição dos spots de mídia indoor'],
          'tab-media': ['Mídias & Publicação na TV', 'Criativos dos clientes e inserção instantânea no player'],
          'tab-invoices': ['Controle Financeiro & Cobranças', 'Faturamento mensal, recebimentos e lembretes via WhatsApp']
        };
        if (titles[targetTab]) {
          document.getElementById('pageTitle').textContent = titles[targetTab][0];
          document.getElementById('pageSub').textContent = titles[targetTab][1];
        }
      });
    });
  },

  refreshAll: async function() {
    try {
      await Promise.all([
        this.loadDashboard(),
        this.loadClients(),
        this.loadScreensAndPlaylists(),
        this.loadInvoices()
      ]);
    } catch (e) {
      console.error('Erro ao atualizar dados:', e);
    }
  },

  // 1. DASHBOARD
  loadDashboard: async function() {
    try {
      const res = await fetch('/gestao/api/saas/dashboard');
      const d = await res.json();
      this.data.dashboard = d;

      document.getElementById('kpiMrr').textContent = this.formatCurrency(d.mrr);
      document.getElementById('kpiActiveClients').textContent = d.activeClients;
      document.getElementById('kpiTotalClients').textContent = d.totalClients;
      document.getElementById('kpiDevices').textContent = `${d.onlineDevices} online / ${d.totalDevices} total`;
      document.getElementById('kpiOverdue').textContent = d.overdueClients;

      this.renderChart(d.revenueHistory);
      this.renderUpcomingInvoices(d.upcomingInvoices);
    } catch (e) {
      console.error(e);
    }
  },

  renderChart: function(history) {
    if (!history) return;
    const ctx = document.getElementById('revenueChart').getContext('2d');
    if (this.chart) this.chart.destroy();

    this.chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: history.labels,
        datasets: [{
          label: 'Faturamento Mensal (R$)',
          data: history.data,
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245, 158, 11, 0.1)',
          fill: true,
          tension: 0.35,
          borderWidth: 3,
          pointBackgroundColor: '#f59e0b',
          pointRadius: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          y: {
            grid: { color: 'rgba(255,255,255,0.05)' },
            ticks: { color: '#9ca3af', callback: v => 'R$ ' + v }
          },
          x: {
            grid: { display: false },
            ticks: { color: '#9ca3af' }
          }
        }
      }
    });
  },

  renderUpcomingInvoices: function(invoices) {
    const list = document.getElementById('upcomingInvoicesList');
    if (!invoices || !invoices.length) {
      list.innerHTML = '<div style="color:var(--text-muted); font-size:13px; text-align:center; padding:20px;">Nenhum vencimento pendente no momento!</div>';
      return;
    }

    list.innerHTML = invoices.map(i => `
      <div style="padding:10px 0; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center;">
        <div>
          <strong style="font-size:14px; display:block;">${this.escape(i.company_name || i.client_name)}</strong>
          <span style="font-size:13px; color:var(--text-muted);">Venc: ${this.formatDate(i.due_date)} • ${this.formatCurrency(i.amount)}</span>
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-sm btn-success" onclick="app.payInvoice('${i.id}')" title="Marcar como pago">✓ Pago</button>
          ${i.whatsapp ? `
            <a href="${this.buildWhatsappLink(i.whatsapp, i.client_name, i.amount, i.due_date)}" target="_blank" class="btn btn-sm btn-secondary" title="Cobrar via WhatsApp">📲 Cobrar</a>
          ` : ''}
        </div>
      </div>
    `).join('');
  },

  // 2. CLIENTES
  loadClients: async function() {
    try {
      const res = await fetch('/gestao/api/saas/clients');
      this.data.clients = await res.json();
      this.renderClientsTable(this.data.clients);
    } catch (e) {
      console.error(e);
    }
  },

  renderClientsTable: function(clients) {
    const tbody = document.getElementById('clientsTableBody');
    if (!clients.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:30px;">Nenhum cliente cadastrado ainda.</td></tr>';
      return;
    }

    tbody.innerHTML = clients.map(c => {
      const statusBadge = this.getStatusBadge(c.status);
      return `
        <tr>
          <td>
            <strong style="display:block; font-size:14px;">${this.escape(c.company_name || c.name)}</strong>
            <span style="font-size:13px; color:var(--text-muted);">${this.escape(c.name)} • ${c.document || 'Sem doc'}</span>
          </td>
          <td>
            <div>${c.phone || '-'}</div>
            ${c.whatsapp ? `<a href="https://wa.me/55${c.whatsapp}" target="_blank" style="color:var(--success); font-size:13px; text-decoration:none;">📲 WhatsApp</a>` : ''}
          </td>
          <td>
            <div style="font-weight:500;">${this.escape(c.plan_name || 'Spot 15s')}</div>
            <span style="font-size:13px; color:var(--text-muted);">${c.contract_mode === 'shared_partner' ? '🤝 Permuta (TV Compartilhada)' : `Venc. dia ${c.due_day || 10}`}</span>
          </td>
          <td>
            ${c.contract_mode === 'shared_partner' || Number(c.monthly_price) === 0
              ? `<span class="badge badge-active" style="background:rgba(56,189,248,0.15); color:#38bdf8;">🤝 Permuta (R$ 0,00)</span>`
              : `<strong style="color:var(--accent); font-size:14px;">${this.formatCurrency(c.monthly_price || 0)}</strong>`}
          </td>
          <td>
            <span class="screen-pill">📺 ${c.screens_count || 1} TV(s)</span>
          </td>
          <td>${statusBadge}</td>
          <td style="text-align:right; white-space:nowrap;">
            <button class="btn btn-sm btn-secondary" onclick="app.viewClientDetail('${c.id}')" title="Ver ficha completa">👁️ Ficha</button>
            <button class="btn btn-sm btn-secondary" onclick="app.editClient('${c.id}')" title="Editar cliente e contrato">✏️ Editar</button>
            <button class="btn btn-sm btn-secondary" onclick="app.copyPortalLink('${c.portal_token}')" title="Copiar link do portal do cliente">🔗 Link Cliente</button>
            <button class="btn btn-sm btn-secondary" style="color:var(--danger);" onclick="app.deleteClient('${c.id}')" title="Excluir">🗑️</button>
          </td>
        </tr>
      `;
    }).join('');
  },

  filterClients: function() {
    const search = document.getElementById('clientSearchInput').value.toLowerCase();
    const status = document.getElementById('clientStatusFilter').value;

    const filtered = this.data.clients.filter(c => {
      const matchesStatus = (status === 'all' || c.status === status);
      const matchesSearch = (!search || 
        (c.name && c.name.toLowerCase().includes(search)) ||
        (c.company_name && c.company_name.toLowerCase().includes(search)) ||
        (c.email && c.email.toLowerCase().includes(search)) ||
        (c.phone && c.phone.includes(search))
      );
      return matchesStatus && matchesSearch;
    });

    this.renderClientsTable(filtered);
  },

  // 3. TELAS, HARDWARE E PLANOS
  getOwnershipInfo: function(type) {
    const map = {
      company: { label: '🏢 Nossa (TV + Box)', short: '🏢 Nossa', color: '#38bdf8', bg: 'rgba(56, 189, 248, 0.14)' },
      hybrid:  { label: '📦 Mista (TV Cliente + Box Nosso)', short: '📦 Box Nosso', color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.14)' },
      client:  { label: '👤 Do Cliente (Própria)', short: '👤 Cliente', color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.14)' }
    };
    return map[type] || map.company;
  },

  getScreenPrice: function(screen) {
    if (screen && screen.monthly_base_price !== null && screen.monthly_base_price !== undefined && screen.monthly_base_price !== '') {
      const custom = parseFloat(screen.monthly_base_price);
      if (Number.isFinite(custom)) return custom;
    }
    const type = (screen && screen.ownership_type) || 'company';
    const plan = (this.data.plans || []).find(p => p.ownership_type === type);
    if (plan) return parseFloat(plan.monthly_price) || 0;
    const defaults = { company: 250, hybrid: 180, client: 120 };
    return defaults[type] || 150;
  },

  loadScreensAndPlaylists: async function() {
    try {
      const res = await fetch('/gestao/api/saas/screens-and-playlists');
      const d = await res.json();
      this.data.screens = d.devices || [];
      this.data.playlists = d.playlists || [];
      this.data.plans = d.plans || [];

      this.filterScreens();
      this.renderModalDeviceCheckboxes(this.data.screens);
      this.renderPlaylistSelect(this.data.playlists);
    } catch (e) {
      console.error(e);
    }
  },

  filterScreens: function() {
    const filterEl = document.getElementById('screenOwnershipFilter');
    const filterVal = filterEl ? filterEl.value : 'all';
    const all = this.data.screens || [];

    const countsEl = document.getElementById('screensSummaryCounts');
    if (countsEl) {
      const cCompany = all.filter(s => (s.ownership_type || 'company') === 'company').length;
      const cHybrid = all.filter(s => s.ownership_type === 'hybrid').length;
      const cClient = all.filter(s => s.ownership_type === 'client').length;
      countsEl.textContent = `Total: ${all.length} • 🏢 Nossas: ${cCompany} • 📦 Mistas: ${cHybrid} • 👤 Clientes: ${cClient}`;
    }

    const filtered = filterVal === 'all'
      ? all
      : all.filter(s => (s.ownership_type || 'company') === filterVal);
    this.renderScreensGrid(filtered);
  },

  renderScreensGrid: function(screens) {
    const container = document.getElementById('screensGrid');
    if (!screens.length) {
      container.innerHTML = '<div style="color:var(--text-muted); padding:20px;">Nenhuma TV encontrada para este filtro.</div>';
      return;
    }

    container.innerHTML = screens.map(s => {
      const isOnline = s.status === 'online';
      const own = this.getOwnershipInfo(s.ownership_type || 'company');
      const price = this.getScreenPrice(s);
      return `
        <div class="card-panel" style="padding:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:8px;">
            <strong style="font-size:14px; color:#fff;">📺 ${this.escape(s.name)}</strong>
            <span class="badge ${isOnline ? 'badge-active' : 'badge-inactive'}">
              ${isOnline ? '● Online' : '○ Offline'}
            </span>
          </div>
          <div style="margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <span style="display:inline-block; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:600; color:${own.color}; background:${own.bg};">
                ${own.label}
              </span>
              <span style="display:inline-block; padding:3px 8px; border-radius:6px; font-size:11px; font-weight:600; color:${s.usage_mode === 'dedicated' ? '#f472b6' : '#34d399'}; background:${s.usage_mode === 'dedicated' ? 'rgba(244,114,182,0.14)' : 'rgba(52,211,153,0.14)'};">
                ${s.usage_mode === 'dedicated' ? '🔒 Dedicada' : '🔀 Compartilhada'}
              </span>
            </div>
            <strong style="font-size:12px; color:var(--accent);">${this.formatCurrency(price)}/mês</strong>
          </div>
          <div style="font-size:12px; color:var(--text-muted); line-height:1.6;">
            <div>Playlist Atual: <strong style="color:var(--accent);">${this.escape(s.playlist_name || 'Sem playlist')}</strong></div>
            <div>IP Local: <code>${s.ip_address || '127.0.0.1'}</code></div>
            ${s.asset_code ? `<div>Patrimônio: <strong style="color:#e5e7eb;">${this.escape(s.asset_code)}</strong></div>` : ''}
            ${s.location_notes ? `<div>Local: ${this.escape(s.location_notes)}</div>` : ''}
          </div>
          <div style="margin-top:14px; border-top:1px solid var(--border); padding-top:10px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <button class="btn btn-sm btn-secondary" onclick="app.openDeviceMetaModal('${s.id}')">⚙️ Equipamento</button>
            <button class="btn btn-sm btn-secondary" onclick="app.showTab('tab-media')">Ver Mídias</button>
          </div>
        </div>
      `;
    }).join('');
  },

  renderModalDeviceCheckboxes: function(screens) {
    const container = document.getElementById('deviceCheckboxes');
    if (!screens.length) {
      container.innerHTML = '<span style="font-size:12px; color:var(--text-muted);">Nenhuma TV disponível.</span>';
      return;
    }

    container.innerHTML = screens.map(s => {
      const own = this.getOwnershipInfo(s.ownership_type || 'company');
      const price = this.getScreenPrice(s);
      return `
        <label class="checkbox-item">
          <input type="checkbox" name="device_ids" value="${s.id}" checked onchange="app.recalculateSuggestedPrice()">
          <span>
            <strong>${this.escape(s.name)}</strong>
            <span style="font-size:11px; color:${own.color}; margin-left:4px;">[${own.short} • ${this.formatCurrency(price)}]</span>
          </span>
        </label>
      `;
    }).join('');
  },

  onContractModeChange: function() {
    this.recalculateSuggestedPrice();
  },

  recalculateSuggestedPrice: function() {
    const checkedIds = Array.from(document.querySelectorAll('input[name="device_ids"]:checked')).map(c => c.value);
    const priceInput = document.getElementById('contractPrice');
    const planInput = document.getElementById('contractPlan');
    const modeEl = document.getElementById('contractMode');
    const hintEl = document.getElementById('priceCalcHint');
    if (!priceInput || !planInput) return;

    const mode = modeEl ? modeEl.value : 'paid';
    if (mode === 'shared_partner') {
      priceInput.value = '0.00';
      planInput.value = 'Parceria TV Compartilhada (Permuta)';
      if (hintEl) {
        hintEl.textContent = 'Permuta (R$ 0,00): não gera fatura mensal. Se a TV/Box for da organização, o Termo de Comodato será gerado automaticamente.';
      }
      return;
    }

    if (!checkedIds.length) {
      if (hintEl) hintEl.textContent = 'Selecione pelo menos uma tela para calcular o valor sugerido.';
      return;
    }

    const selectedScreens = (this.data.screens || []).filter(s => checkedIds.includes(s.id));
    let total = 0;
    const types = new Set();
    selectedScreens.forEach(s => {
      total += this.getScreenPrice(s);
      types.add(s.ownership_type || 'company');
    });

    priceInput.value = total.toFixed(2);
    if (types.size === 1) {
      const onlyType = Array.from(types)[0];
      const plan = (this.data.plans || []).find(p => p.ownership_type === onlyType);
      if (plan) planInput.value = plan.name;
    } else {
      planInput.value = `Plano Misto (${selectedScreens.length} telas)`;
    }

    if (hintEl) {
      hintEl.textContent = `Sugestão automática para ${selectedScreens.length} tela(s): ${this.formatCurrency(total)}/mês (editável manualmente acima).`;
    }
  },

  renderPlaylistSelect: function(playlists) {
    const sel = document.getElementById('uploadPlaylistId');
    sel.innerHTML = playlists.map(p => `
      <option value="${p.id}">${this.escape(p.name)} (${p.items_count || 0} spots)</option>
    `).join('');
  },

  // 4. MÍDIAS
  loadMedia: async function() {
    // Carrega clientes com mídias
    const tbody = document.getElementById('mediaTableBody');
    const allMedia = [];
    
    for (const c of this.data.clients) {
      if (c.media_count > 0) {
        try {
          const res = await fetch(`/gestao/api/saas/clients/${c.id}`);
          const d = await res.json();
          if (d.media && d.media.length) {
            d.media.forEach(m => allMedia.push({ ...m, client_name: c.company_name || c.name }));
          }
        } catch {}
      }
    }

    if (!allMedia.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:30px;">Nenhum anúncio enviado ainda. Clique em "Fazer Upload de Novo Spot".</td></tr>';
      return;
    }

    tbody.innerHTML = allMedia.map(m => `
      <tr>
        <td>
          <strong style="display:block; font-size:14px;">${this.escape(m.title)}</strong>
          <span style="font-size:13px; color:var(--text-muted);">${this.escape(m.file_name)}</span>
        </td>
        <td>${this.escape(m.client_name)}</td>
        <td><code>${m.mime_type}</code> • ${(m.file_size / (1024*1024)).toFixed(1)} MB</td>
        <td><strong>${m.duration_sec}s</strong></td>
        <td><span class="screen-pill">TV / Playlist</span></td>
        <td><span class="badge badge-active">● No Ar na TV</span></td>
        <td style="text-align:right;">
          <button class="btn btn-sm btn-primary" onclick="app.publishMediaDirectly('${m.id}')">🚀 Publicar na TV</button>
        </td>
      </tr>
    `).join('');
  },

  // 5. FINANCEIRO
  loadInvoices: async function() {
    try {
      const res = await fetch('/gestao/api/saas/invoices');
      this.data.invoices = await res.json();
      this.renderInvoicesTable(this.data.invoices);
    } catch (e) {
      console.error(e);
    }
  },

  renderInvoicesTable: function(invoices) {
    const tbody = document.getElementById('invoicesTableBody');
    if (!invoices.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:30px;">Nenhuma fatura cadastrada.</td></tr>';
      return;
    }

    tbody.innerHTML = invoices.map(i => {
      const isPaid = i.status === 'paid';
      const isOverdue = i.status === 'overdue';
      const statusBadge = isPaid 
        ? '<span class="badge badge-active">✓ Paga</span>'
        : (isOverdue ? '<span class="badge badge-overdue">⚠️ Vencida</span>' : '<span class="badge badge-pending">○ Pendente</span>');

      return `
        <tr>
          <td>
            <strong style="font-size:13.5px;">${this.escape(i.company_name || i.client_name)}</strong>
          </td>
          <td>${this.escape(i.notes || 'Mensalidade Mídia Indoor')}</td>
          <td><strong style="color:var(--accent); font-size:14px;">${this.formatCurrency(i.amount)}</strong></td>
          <td>${this.formatDate(i.due_date)}</td>
          <td>${statusBadge}</td>
          <td>${i.payment_method || 'PIX'}</td>
          <td style="text-align:right;">
            ${!isPaid ? `
              <button class="btn btn-sm btn-success" onclick="app.payInvoice('${i.id}')">Marcar Pago</button>
              ${i.whatsapp ? `
                <a href="${this.buildWhatsappLink(i.whatsapp, i.client_name, i.amount, i.due_date)}" target="_blank" class="btn btn-sm btn-secondary">Cobrar WhatsApp</a>
              ` : ''}
            ` : `<span style="font-size:12px; color:var(--text-muted);">Liquidado em ${this.formatDate(i.paid_date)}</span>`}
          </td>
        </tr>
      `;
    }).join('');
  },

  filterInvoices: function() {
    const status = document.getElementById('invoiceStatusFilter').value;
    const filtered = (status === 'all') 
      ? this.data.invoices 
      : this.data.invoices.filter(i => i.status === status);
    this.renderInvoicesTable(filtered);
  },

  payInvoice: async function(invoiceId) {
    if (!confirm('Deseja confirmar o pagamento desta mensalidade?')) return;
    try {
      await fetch(`/gestao/api/saas/invoices/${invoiceId}/pay`, { method: 'POST' });
      await this.refreshAll();
    } catch (e) {
      alert('Erro ao registrar pagamento: ' + e.message);
    }
  },

  // MODAIS E CADASTROS
  openNewClientModal: function() {
    document.getElementById('formClient').reset();
    document.getElementById('clientId').value = '';
    document.getElementById('modalClientTitle').textContent = 'Novo Cliente Anunciante';
    document.querySelectorAll('input[name="device_ids"]').forEach(cb => { cb.checked = false; });
    this.recalculateSuggestedPrice();
    this.openModal('modalClient');
  },

  editClient: async function(id) {
    try {
      const res = await fetch(`/gestao/api/saas/clients/${id}`);
      const d = await res.json();
      if (!res.ok || !d.client) throw new Error(d.error || 'Erro ao carregar cliente');

      const c = d.client;
      const co = d.contract || {};
      const linkedIds = new Set((d.screens || []).map(s => s.device_id));

      document.getElementById('formClient').reset();
      document.getElementById('clientId').value = c.id;
      document.getElementById('modalClientTitle').textContent = `Editar Cliente: ${c.company_name || c.name}`;
      document.getElementById('clientName').value = c.name || '';
      document.getElementById('clientCompany').value = c.company_name || '';
      document.getElementById('clientDocument').value = c.document || '';
      document.getElementById('clientWhatsapp').value = c.whatsapp || c.phone || '';
      document.getElementById('clientEmail').value = c.email || '';
      document.getElementById('clientStatus').value = c.status || 'active';
      document.getElementById('clientNotes').value = c.notes || '';

      const passEl = document.getElementById('clientPortalPassword');
      if (passEl) passEl.value = '';
      const autoPubEl = document.getElementById('clientAutoPublish');
      if (autoPubEl) autoPubEl.checked = Boolean(c.auto_publish);

      const modeEl = document.getElementById('contractMode');
      if (modeEl) modeEl.value = co.contract_mode || (Number(co.monthly_price) === 0 ? 'shared_partner' : 'paid');
      document.getElementById('contractPlan').value = co.plan_name || 'Spot 15s Individual';
      document.getElementById('contractPrice').value = co.monthly_price !== undefined ? co.monthly_price : 150;
      document.getElementById('contractDueDay').value = co.due_day || 10;

      document.querySelectorAll('input[name="device_ids"]').forEach(cb => {
        cb.checked = linkedIds.has(cb.value);
      });

      this.openModal('modalClient');
    } catch (err) {
      alert(err.message);
    }
  },

  openDeviceMetaModal: function(deviceId) {
    const screen = (this.data.screens || []).find(s => s.id === deviceId);
    if (!screen) return;

    document.getElementById('metaDeviceId').value = screen.id;
    document.getElementById('metaModalTitle').textContent = `Equipamento: ${screen.name}`;
    document.getElementById('metaOwnershipType').value = screen.ownership_type || 'company';
    document.getElementById('metaUsageMode').value = screen.usage_mode || 'shared';
    document.getElementById('metaAssetCode').value = screen.asset_code || '';
    document.getElementById('metaLocationNotes').value = screen.location_notes || '';
    document.getElementById('metaMonthlyBasePrice').value =
      screen.monthly_base_price !== null && screen.monthly_base_price !== undefined ? screen.monthly_base_price : '';

    this.openModal('modalDeviceMeta');
  },

  saveDeviceMeta: async function(e) {
    e.preventDefault();
    const deviceId = document.getElementById('metaDeviceId').value;
    const payload = {
      ownership_type: document.getElementById('metaOwnershipType').value,
      usage_mode: document.getElementById('metaUsageMode').value,
      asset_code: document.getElementById('metaAssetCode').value,
      location_notes: document.getElementById('metaLocationNotes').value,
      monthly_base_price: document.getElementById('metaMonthlyBasePrice').value
    };

    try {
      const res = await fetch(`/gestao/api/saas/screens/${deviceId}/meta`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar equipamento');

      this.closeModal('modalDeviceMeta');
      await this.loadScreensAndPlaylists();
    } catch (err) {
      alert(err.message);
    }
  },

  openPlansModal: function() {
    const container = document.getElementById('plansListContainer');
    const plans = this.data.plans || [];
    container.innerHTML = plans.map(p => {
      const own = this.getOwnershipInfo(p.ownership_type);
      return `
        <div style="background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:6px;">
            <span style="font-size:11px; font-weight:600; padding:2px 8px; border-radius:6px; color:${own.color}; background:${own.bg};">${own.label}</span>
          </div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <input type="text" id="planName_${p.id}" class="form-control" value="${this.escape(p.name)}" style="flex:1; min-width:220px;">
            <input type="number" step="0.01" id="planPrice_${p.id}" class="form-control" value="${Number(p.monthly_price).toFixed(2)}" style="width:130px;">
            <button type="button" class="btn btn-sm btn-primary" onclick="app.savePlanPrice('${p.id}')">Salvar</button>
          </div>
          <div style="font-size:12px; color:var(--text-muted); margin-top:6px;">${this.escape(p.description || '')}</div>
        </div>
      `;
    }).join('');
    this.openModal('modalPlans');
  },

  savePlanPrice: async function(planId) {
    const name = document.getElementById(`planName_${planId}`).value;
    const monthly_price = document.getElementById(`planPrice_${planId}`).value;
    try {
      const res = await fetch(`/gestao/api/saas/plans/${planId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, monthly_price })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar plano');
      await this.loadScreensAndPlaylists();
      alert('Preço do plano atualizado!');
    } catch (err) {
      alert(err.message);
    }
  },

  saveClient: async function(e) {
    e.preventDefault();
    const clientId = document.getElementById('clientId').value;
    const checkedDevices = Array.from(document.querySelectorAll('input[name="device_ids"]:checked')).map(c => c.value);
    const portalPassword = document.getElementById('clientPortalPassword')?.value || '';
    const autoPublish = document.getElementById('clientAutoPublish')?.checked || false;

    const payload = {
      name: document.getElementById('clientName').value,
      company_name: document.getElementById('clientCompany').value,
      document: document.getElementById('clientDocument').value,
      whatsapp: document.getElementById('clientWhatsapp').value,
      email: document.getElementById('clientEmail').value,
      contract_mode: document.getElementById('contractMode') ? document.getElementById('contractMode').value : 'paid',
      plan_name: document.getElementById('contractPlan').value,
      monthly_price: document.getElementById('contractPrice').value,
      due_day: document.getElementById('contractDueDay').value,
      status: document.getElementById('clientStatus').value,
      notes: document.getElementById('clientNotes').value,
      auto_publish: autoPublish,
      device_ids: checkedDevices
    };
    if (portalPassword) payload.portal_password = portalPassword;

    try {
      const url = clientId ? `/gestao/api/saas/clients/${clientId}` : '/gestao/api/saas/clients';
      const method = clientId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar');

      this.closeModal('modalClient');
      await this.refreshAll();
      alert(clientId ? 'Cliente e contrato atualizados com sucesso!' : 'Cliente e contrato cadastrados com sucesso!');
    } catch (err) {
      alert(err.message);
    }
  },

  deleteClient: async function(id) {
    if (!confirm('Tem certeza que deseja excluir este cliente e seus contratos?')) return;
    try {
      await fetch(`/gestao/api/saas/clients/${id}`, { method: 'DELETE' });
      await this.refreshAll();
    } catch (err) {
      alert(err.message);
    }
  },

  viewClientDetail: async function(id) {
    try {
      const res = await fetch(`/gestao/api/saas/clients/${id}`);
      const d = await res.json();
      const c = d.client;
      const co = d.contract || {};
      const com = d.comodato || null;
      this.data.currentDetail = d;

      const comStatusMap = {
        pending: { label: '⏳ Aguardando Assinatura', cls: 'badge-pending' },
        signed_digital: { label: '✅ Assinado Digitalmente', cls: 'badge-active' },
        signed_physical: { label: '📝 Assinado Fisicamente', cls: 'badge-active' },
        returned: { label: '📦 Equipamentos Devolvidos', cls: 'badge-inactive' }
      };
      const comStatus = com ? (comStatusMap[com.status] || comStatusMap.pending) : null;
      let comItems = [];
      if (com && com.items_json) {
        try { comItems = JSON.parse(com.items_json); } catch (_) { comItems = []; }
      }
      const hasOrgHardware = (d.screens || []).some(s => (s.ownership_type || 'company') !== 'client');

      document.getElementById('detailClientName').textContent = c.company_name || c.name;
      const container = document.getElementById('detailContent');

      container.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px;">
          <div>
            <span class="badge badge-active" style="margin-bottom:6px;">Status: ${c.status}</span>
            <div style="font-size:13px; color:var(--text-muted);">Contato: <strong>${c.name}</strong> • ${c.phone || c.whatsapp}</div>
            <div style="font-size:13px; color:var(--text-muted);">E-mail: ${c.email || 'Não informado'}</div>
            <div style="font-size:13px; color:var(--text-muted);">Doc: ${c.document || 'Não informado'}</div>
          </div>
          <div style="text-align:right;">
            <span style="font-size:13px; color:var(--text-muted); display:block;">Mensalidade</span>
            <strong style="font-size:22px; color:var(--accent);">${this.formatCurrency(co.monthly_price || 0)}</strong>
            <span style="font-size:13px; color:var(--text-muted); display:block;">Vencimento todo dia ${co.due_day || 10}</span>
          </div>
        </div>

        <div style="background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:12px; margin-bottom:16px;">
          <strong style="font-size:14px; display:block; margin-bottom:6px;">📺 Telas / TVs Contratadas:</strong>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${(d.screens && d.screens.length) 
              ? d.screens.map(s => {
                  const own = this.getOwnershipInfo(s.ownership_type || 'company');
                  return `<span class="screen-pill">📺 ${this.escape(s.device_name || 'TV')} (${this.escape(s.playlist_name || 'Grade Principal')}) <small style="color:${own.color}; margin-left:4px;">• ${own.short}</small></span>`;
                }).join('')
              : '<span style="color:var(--text-muted); font-size:13px;">Nenhuma TV vinculada ainda.</span>'}
          </div>
        </div>

        <div style="background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:12px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
            <strong style="font-size:14px;">📄 Termo de Comodato de Equipamentos</strong>
            ${comStatus ? `<span class="badge ${comStatus.cls}">${comStatus.label}</span>` : ''}
          </div>
          ${com ? `
            <div style="font-size:12.5px; color:var(--text-muted); margin-bottom:8px;">
              ${comItems.map(it => `<div>• <strong>${this.escape(it.device_name)}</strong> (${this.escape(it.equipment_desc)}) — Patr.: ${this.escape(it.asset_code)} • Valor: ${this.formatCurrency(it.replacement_value)}</div>`).join('')}
              <div style="margin-top:6px; color:#e5e7eb;">Valor total declarado: <strong>${this.formatCurrency(com.total_value || 0)}</strong></div>
              ${com.status === 'signed_digital' ? `
                <div style="margin-top:8px; padding:8px; border-radius:6px; background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.25); font-size:12px;">
                  Assinado por <strong>${this.escape(com.signer_name || '')}</strong> (${this.escape(com.signer_document || '')})
                  em ${com.signed_at ? new Date(com.signed_at * 1000).toLocaleString('pt-BR') : '-'}
                  • IP: <code>${this.escape(com.signed_ip || '-')}</code><br>
                  Hash SHA-256: <code style="word-break:break-all;">${this.escape(com.document_hash || '')}</code>
                </div>
              ` : ''}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
              <button class="btn btn-sm btn-secondary" onclick="app.printComodato()">🖨️ Imprimir / PDF</button>
              <button class="btn btn-sm btn-primary" onclick="app.sendComodatoWhatsApp()">📲 Enviar Link Assinatura</button>
              ${com.status === 'pending' ? `<button class="btn btn-sm btn-secondary" onclick="app.markComodatoPhysical('${com.id}', '${c.id}')">✅ Marcar Assinado Físico</button>` : ''}
              ${(com.status === 'signed_digital' || com.status === 'signed_physical') ? `<button class="btn btn-sm btn-secondary" onclick="app.markComodatoReturned('${com.id}', '${c.id}')">📦 Marcar Devolvido</button>` : ''}
            </div>
          ` : `
            <p style="font-size:13px; color:var(--text-muted); margin-bottom:8px;">
              ${hasOrgHardware
                ? 'Este cliente possui equipamentos da organização vinculados, mas o termo de comodato ainda não foi gerado.'
                : 'Este cliente utiliza apenas telas próprias (sem equipamentos da organização em comodato).'}
            </p>
            ${hasOrgHardware ? `<button class="btn btn-sm btn-primary" onclick="app.generateClientComodato('${c.id}')">📄 Gerar Termo de Comodato</button>` : ''}
          `}
        </div>

        <div style="background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:12px; margin-bottom:16px;">
          <strong style="font-size:14px; display:block; margin-bottom:4px;">🔗 Portal do Anunciante (/agency):</strong>
          <p style="font-size:13px; color:var(--text-muted); margin-bottom:8px;">Envie este link para o cliente acessar o portal com o e-mail e senha cadastrados (ou gere uma chave st_ abaixo):</p>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <input type="text" class="form-control" readonly value="${window.location.origin}/agency" style="font-size:13px; flex:1; min-width:220px;" onclick="this.select()">
            <button class="btn btn-sm btn-primary" onclick="app.copyText('${window.location.origin}/agency')">Copiar</button>
            <button class="btn btn-sm btn-secondary" onclick="app.generateClientAgencyKey('${c.id}')">🔑 Gerar Chave st_</button>
          </div>
          <div id="generatedAgencyKeyBox" style="display:none; margin-top:10px;"></div>
        </div>

        <div style="display:flex; justify-content:flex-end;">
          <button class="btn btn-secondary" onclick="app.closeModal('modalClientDetail')">Fechar</button>
        </div>
      `;

      this.openModal('modalClientDetail');
    } catch (e) {
      alert(e.message);
    }
  },

  generateClientComodato: async function(clientId) {
    try {
      const res = await fetch(`/gestao/api/saas/clients/${clientId}/comodato`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar comodato');
      await this.viewClientDetail(clientId);
    } catch (e) {
      alert(e.message);
    }
  },

  markComodatoPhysical: async function(comodatoId, clientId) {
    if (!confirm('Confirmar que o termo de comodato foi assinado fisicamente no papel?')) return;
    try {
      const res = await fetch(`/gestao/api/saas/comodatos/${comodatoId}/mark-physical`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar comodato');
      await this.viewClientDetail(clientId);
    } catch (e) {
      alert(e.message);
    }
  },

  markComodatoReturned: async function(comodatoId, clientId) {
    if (!confirm('Confirmar que todos os equipamentos em comodato foram devolvidos pelo cliente?')) return;
    try {
      const res = await fetch(`/gestao/api/saas/comodatos/${comodatoId}/mark-returned`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao atualizar comodato');
      await this.viewClientDetail(clientId);
    } catch (e) {
      alert(e.message);
    }
  },

  sendComodatoWhatsApp: function() {
    const d = this.data.currentDetail;
    if (!d || !d.client) return;
    const c = d.client;
    const phone = (c.whatsapp || c.phone || '').replace(/\D/g, '');
    const portalUrl = `${window.location.origin}/gestao/portal/${c.portal_token}`;
    const msg = encodeURIComponent(
      `Olá ${c.name}! Segue o link do seu Portal Arco Indoor para conferir e assinar digitalmente o Termo de Comodato dos equipamentos:\n\n${portalUrl}`
    );
    window.open(phone ? `https://wa.me/55${phone}?text=${msg}` : `https://wa.me/?text=${msg}`, '_blank');
  },

  printComodato: function() {
    const d = this.data.currentDetail;
    if (!d || !d.comodato) return;
    const com = d.comodato;
    const c = d.client;
    const win = window.open('', '_blank', 'width=840,height=900');
    if (!win) {
      alert('Permita pop-ups para imprimir o Termo de Comodato.');
      return;
    }

    const sigBlock = com.status === 'signed_digital' && com.signature_data
      ? `
        <div style="margin-top:28px; border:1px solid #cbd5e1; padding:14px; border-radius:6px; background:#f8fafc;">
          <div style="font-weight:700; margin-bottom:8px;">ASSINATURA ELETRÔNICA REGISTRADA</div>
          <img src="${com.signature_data}" style="max-height:90px; border-bottom:1px solid #94a3b8; padding-bottom:4px; margin-bottom:8px;" />
          <div style="font-size:12px; color:#334155; line-height:1.5;">
            <strong>Assinante:</strong> ${this.escape(com.signer_name || '')} — CPF/CNPJ: ${this.escape(com.signer_document || '')}<br>
            <strong>Data/Hora:</strong> ${com.signed_at ? new Date(com.signed_at * 1000).toLocaleString('pt-BR') : '-'} | <strong>IP:</strong> ${this.escape(com.signed_ip || '-')}<br>
            <strong>Hash SHA-256:</strong> <span style="font-family:monospace;">${this.escape(com.document_hash || '')}</span>
          </div>
        </div>
      `
      : `
        <div style="display:flex; justify-content:space-between; gap:40px; margin-top:56px;">
          <div style="flex:1; border-top:1px solid #000; padding-top:6px; text-align:center; font-size:12px;">
            <strong>COMODANTE</strong><br>Arco Tech / Arco Indoor
          </div>
          <div style="flex:1; border-top:1px solid #000; padding-top:6px; text-align:center; font-size:12px;">
            <strong>COMODATÁRIO</strong><br>${this.escape(c.company_name || c.name)}<br>CPF/CNPJ: ${this.escape(c.document || '___________________')}
          </div>
        </div>
      `;

    win.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
      <head>
        <meta charset="utf-8">
        <title>Termo de Comodato - ${this.escape(c.company_name || c.name)}</title>
        <style>
          body { font-family: Arial, Helvetica, sans-serif; color:#0f172a; padding:36px 42px; line-height:1.6; font-size:13px; }
          pre { white-space: pre-wrap; font-family: inherit; margin:0; }
          @media print { body { padding: 16px; } }
        </style>
      </head>
      <body>
        <pre>${this.escape(com.terms_text)}</pre>
        ${sigBlock}
        <script>window.onload = () => { window.print(); };<\/script>
      </body>
      </html>
    `);
    win.document.close();
  },

  // UPLOAD DE MÍDIA
  openUploadModal: function() {
    const sel = document.getElementById('uploadClientId');
    sel.innerHTML = this.data.clients.map(c => `
      <option value="${c.id}">${this.escape(c.company_name || c.name)}</option>
    `).join('');

    this.openModal('modalUpload');
  },

  uploadMedia: async function(e) {
    e.preventDefault();
    const btn = document.getElementById('btnUploadSubmit');
    btn.disabled = true;
    btn.textContent = 'Enviando...';

    const formData = new FormData();
    formData.append('client_id', document.getElementById('uploadClientId').value);
    formData.append('title', document.getElementById('uploadTitle').value);
    formData.append('duration_sec', document.getElementById('uploadDuration').value);
    formData.append('target_playlist_id', document.getElementById('uploadPlaylistId').value);
    formData.append('mediaFile', document.getElementById('uploadFile').files[0]);

    try {
      const res = await fetch('/gestao/api/saas/media/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no upload');

      // Se selecionou playlist, já publica
      const playlistId = document.getElementById('uploadPlaylistId').value;
      if (playlistId && data.mediaId) {
        await fetch(`/gestao/api/saas/media/${data.mediaId}/publish-to-tv`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playlist_id: playlistId })
        });
      }

      this.closeModal('modalUpload');
      await this.refreshAll();
      await this.loadMedia();
      alert('Mídia enviada e publicada na TV com sucesso!');
    } catch (err) {
      alert('Erro: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Enviar e Processar';
    }
  },

  publishMediaDirectly: async function(mediaId) {
    const playlistId = prompt('Informe o ID da Playlist para publicar (ou confirme):', this.data.playlists[0]?.id || '');
    if (!playlistId) return;

    try {
      const res = await fetch(`/gestao/api/saas/media/${mediaId}/publish-to-tv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playlist_id: playlistId })
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      alert(d.message);
      await this.loadMedia();
    } catch (e) {
      alert(e.message);
    }
  },

  // HELPERS
  openModal: id => document.getElementById(id).classList.add('active'),
  closeModal: id => document.getElementById(id).classList.remove('active'),

  showTab: function(tabId) {
    const item = document.querySelector(`[data-tab="${tabId}"]`);
    if (item) item.click();
    if (tabId === 'tab-media') this.loadMedia();
  },

  getStatusBadge: function(s) {
    const map = {
      active: '<span class="badge badge-active">● Ativo</span>',
      pending_media: '<span class="badge badge-pending">○ Aguardando Mídia</span>',
      overdue: '<span class="badge badge-overdue">⚠️ Em Atraso</span>',
      inactive: '<span class="badge badge-inactive">● Inativo</span>'
    };
    return map[s] || `<span class="badge badge-inactive">${s}</span>`;
  },

  formatCurrency: v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0),
  formatDate: d => d ? d.split('-').reverse().join('/') : '-',

  buildWhatsappLink: function(phone, name, amount, dueDate) {
    const clean = String(phone).replace(/\D/g, '');
    const msg = encodeURIComponent(`Olá ${name}! Passando para lembrar da mensalidade do seu anúncio na Arco Indoor.\n\nValor: ${this.formatCurrency(amount)}\nVencimento: ${this.formatDate(dueDate)}\n\nChave PIX: financeiro@arcosistemas.com.br\nQualquer dúvida estamos à disposição!`);
    return `https://wa.me/55${clean}?text=${msg}`;
  },

  copyPortalLink: function() {
    const link = `${window.location.origin}/agency`;
    this.copyText(link);
    alert('Link do Portal do Cliente (/agency) copiado:\n' + link);
  },

  generateClientAgencyKey: async function(clientId) {
    try {
      const res = await fetch(`/gestao/api/saas/clients/${clientId}/agency-key`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.token) throw new Error(data.error || 'Erro ao gerar chave de acesso');

      this.copyText(data.token);
      const box = document.getElementById('generatedAgencyKeyBox');
      if (box) {
        box.style.display = 'block';
        box.innerHTML = `
          <div style="display:flex; gap:8px; align-items:center;">
            <input type="text" class="form-control" readonly value="${this.escapeHtml(data.token)}" style="font-size:12.5px; font-family:monospace;" onclick="this.select()">
            <button class="btn btn-sm btn-primary" onclick="app.copyText('${this.escapeHtml(data.token)}')">Copiar Chave</button>
          </div>
          <small style="display:block; margin-top:4px; color:var(--text-muted);">Chave copiada! Esta ação substitui a chave st_ anterior deste cliente.</small>
        `;
      }
    } catch (err) {
      alert(err.message);
    }
  },

  copyText: function(t) {
    navigator.clipboard.writeText(t);
  },

  escape: function(s) {
    if (!s) return '';
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
};

window.addEventListener('DOMContentLoaded', () => {
  app.init();
});
