'use strict';

const app = {
  data: {
    dashboard: null,
    clients: [],
    screens: [],
    playlists: [],
    invoices: [],
    media: []
  },
  chart: null,

  init: async function() {
    this.setupTabs();
    if (!this.getToken()) {
      this.showLogin();
      return;
    }
    this.hideLogin();
    await this.refreshAll();
  },

  getToken: function() {
    return sessionStorage.getItem('gestao_jwt') || localStorage.getItem('st_token') || localStorage.getItem('token') || '';
  },

  showLogin: function(errMsg) {
    const ov = document.getElementById('gestaoLoginOverlay');
    if (ov) ov.style.display = 'flex';
    const err = document.getElementById('gestaoLoginErr');
    if (err) {
      err.textContent = errMsg || '';
      err.style.display = errMsg ? 'block' : 'none';
    }
  },

  hideLogin: function() {
    const ov = document.getElementById('gestaoLoginOverlay');
    if (ov) ov.style.display = 'none';
  },

  login: async function(e) {
    e.preventDefault();
    const email = document.getElementById('gestaoEmail').value.trim();
    const password = document.getElementById('gestaoPassword').value;
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        this.showLogin(data.error || 'E-mail ou senha inválidos.');
        return;
      }
      sessionStorage.setItem('gestao_jwt', data.token);
      this.hideLogin();
      await this.refreshAll();
    } catch (err) {
      this.showLogin('Erro de conexão ao autenticar.');
    }
  },

  logout: function() {
    sessionStorage.removeItem('gestao_jwt');
    this.showLogin();
  },

  apiFetch: async function(path, opts = {}) {
    const tok = this.getToken();
    const headers = Object.assign({}, opts.headers || {}, tok ? { Authorization: 'Bearer ' + tok } : {});
    const res = await fetch('/gestao' + path, Object.assign({}, opts, { headers }));
    if (res.status === 401 || res.status === 403) {
      sessionStorage.removeItem('gestao_jwt');
      this.showLogin('Sessão expirada. Faça login novamente.');
      throw new Error('Sessão expirada');
    }
    return res;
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
      const res = await this.apiFetch('/api/saas/dashboard');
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
      const res = await this.apiFetch('/api/saas/clients');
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
            <span style="font-size:13px; color:var(--text-muted);">Venc. dia ${c.due_day || 10}</span>
          </td>
          <td>
            <strong style="color:var(--accent); font-size:14px;">${this.formatCurrency(c.monthly_price || 0)}</strong>
          </td>
          <td>
            <span class="screen-pill">📺 ${c.screens_count || 1} TV(s)</span>
          </td>
          <td>${statusBadge}</td>
          <td style="text-align:right;">
            <button class="btn btn-sm btn-secondary" onclick="app.viewClientDetail('${c.id}')" title="Ver ficha completa">👁️ Ficha</button>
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

  // 3. TELAS E PLAYLISTS
  loadScreensAndPlaylists: async function() {
    try {
      const res = await this.apiFetch('/api/saas/screens-and-playlists');
      const d = await res.json();
      this.data.screens = d.devices || [];
      this.data.playlists = d.playlists || [];

      this.renderScreensGrid(this.data.screens);
      this.renderModalDeviceCheckboxes(this.data.screens);
      this.renderPlaylistSelect(this.data.playlists);
    } catch (e) {
      console.error(e);
    }
  },

  renderScreensGrid: function(screens) {
    const container = document.getElementById('screensGrid');
    if (!screens.length) {
      container.innerHTML = '<div style="color:var(--text-muted); padding:20px;">Nenhuma TV cadastrada no ScreenTinker. Conecte um player com o código de pareamento.</div>';
      return;
    }

    container.innerHTML = screens.map(s => {
      const isOnline = s.status === 'online';
      return `
        <div class="card-panel" style="padding:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
            <strong style="font-size:14px; color:#fff;">📺 ${this.escape(s.name)}</strong>
            <span class="badge ${isOnline ? 'badge-active' : 'badge-inactive'}">
              ${isOnline ? '● Online' : '○ Offline'}
            </span>
          </div>
          <div style="font-size:12px; color:var(--text-muted); line-height:1.6;">
            <div>Playlist Atual: <strong style="color:var(--accent);">${this.escape(s.playlist_name || 'Sem playlist')}</strong></div>
            <div>IP Local: <code>${s.ip_address || '127.0.0.1'}</code></div>
          </div>
          <div style="margin-top:14px; border-top:1px solid var(--border); padding-top:10px; display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:13px; color:var(--text-muted);">Capacidade Comercial: 12 spots</span>
            <button class="btn btn-sm btn-secondary" onclick="app.viewScreenMedia('${s.playlist_id || ''}', '${this.escape(s.name)}')">Ver Mídias</button>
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

    container.innerHTML = screens.map(s => `
      <label class="checkbox-item">
        <input type="checkbox" name="device_ids" value="${s.id}" checked>
        <span><strong>${this.escape(s.name)}</strong> (${this.escape(s.playlist_name || 'Grade Padrão')})</span>
      </label>
    `).join('');
  },

  renderPlaylistSelect: function(playlists) {
    const sel = document.getElementById('uploadPlaylistId');
    sel.innerHTML = playlists.map(p => `
      <option value="${p.id}">${this.escape(p.name)} (${p.items_count || 0} spots)</option>
    `).join('');
  },

  // 4. MÍDIAS (carrega mídias reais das playlists do ScreenTinker + anúncios SaaS)
  viewScreenMedia: function(playlistId, screenName) {
    this.mediaFilter = playlistId ? { playlistId, screenName } : null;
    this.showTab('tab-media');
  },

  clearMediaFilter: function() {
    this.mediaFilter = null;
    this.loadMedia();
  },

  loadMedia: async function() {
    const tbody = document.getElementById('mediaTableBody');
    const f = this.mediaFilter;
    const url = '/api/saas/media' + (f && f.playlistId ? ('?playlist_id=' + encodeURIComponent(f.playlistId)) : '');
    let allMedia = [];
    try {
      const res = await this.apiFetch(url);
      allMedia = await res.json();
    } catch (e) {
      allMedia = [];
    }

    if (!allMedia.length) {
      const msg = f
        ? `Nenhuma mídia encontrada na grade da TV "${this.escape(f.screenName)}". <button class="btn btn-sm btn-secondary" style="margin-left:8px;" onclick="app.clearMediaFilter()">Ver todas as grades</button>`
        : 'Nenhuma mídia encontrada nas playlists ainda.';
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:30px;">${msg}</td></tr>`;
      return;
    }

    const filterBanner = f
      ? `<tr><td colspan="7" style="background:var(--bg-secondary); font-size:12.5px; color:var(--text-muted);">Filtrando mídias da TV: <strong style="color:var(--text-primary);">${this.escape(f.screenName)}</strong> <button class="btn btn-sm btn-secondary" style="margin-left:10px;" onclick="app.clearMediaFilter()">Mostrar todas</button></td></tr>`
      : '';

    tbody.innerHTML = filterBanner + allMedia.map(m => {
      const mb = m.file_size ? `${(m.file_size / (1024 * 1024)).toFixed(1)} MB` : '—';
      const pub = m.playlist_status === 'published';
      return `
      <tr>
        <td>
          <strong style="display:block; font-size:14px;">${this.escape(m.title)}</strong>
          <span style="font-size:12.5px; color:var(--text-muted);">${this.escape(m.file_name)}</span>
        </td>
        <td>${this.escape(m.client_name)}</td>
        <td><code>${this.escape(m.mime_type)}</code> • ${mb}</td>
        <td><strong>${Math.round(m.duration_sec || 15)}s</strong></td>
        <td><span class="screen-pill">📺 ${this.escape(m.playlist_name)}</span></td>
        <td><span class="badge ${pub ? 'badge-active' : 'badge-pending'}">${pub ? '● No Ar na TV' : '○ Rascunho'}</span></td>
        <td style="text-align:right;">
          ${m.saas_media_id ? `<button class="btn btn-sm btn-primary" onclick="app.publishMediaDirectly('${m.saas_media_id}')">🚀 Publicar</button>` : '<span style="font-size:12px;color:var(--text-muted);">ScreenTinker</span>'}
        </td>
      </tr>
    `;
    }).join('');
  },

  // 5. FINANCEIRO
  loadInvoices: async function() {
    try {
      const res = await this.apiFetch('/api/saas/invoices');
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
      await this.apiFetch(`/api/saas/invoices/${invoiceId}/pay`, { method: 'POST' });
      await this.refreshAll();
    } catch (e) {
      alert('Erro ao registrar pagamento: ' + e.message);
    }
  },

  // MODAIS E CADASTROS
  openNewClientModal: function() {
    document.getElementById('formClient').reset();
    document.getElementById('clientId').value = '';
    document.getElementById('clientAutoPublish').checked = false;
    document.getElementById('modalClientTitle').textContent = 'Novo Cliente Anunciante';
    this.openModal('modalClient');
  },

  saveClient: async function(e) {
    e.preventDefault();
    const clientId = document.getElementById('clientId').value;
    const checkedDevices = Array.from(document.querySelectorAll('input[name="device_ids"]:checked')).map(c => c.value);
    const portalPassword = document.getElementById('clientPortalPassword').value;

    const payload = {
      name: document.getElementById('clientName').value,
      company_name: document.getElementById('clientCompany').value,
      document: document.getElementById('clientDocument').value,
      whatsapp: document.getElementById('clientWhatsapp').value,
      email: document.getElementById('clientEmail').value,
      plan_name: document.getElementById('contractPlan').value,
      monthly_price: document.getElementById('contractPrice').value,
      due_day: document.getElementById('contractDueDay').value,
      status: document.getElementById('clientStatus').value,
      notes: document.getElementById('clientNotes').value,
      auto_publish: document.getElementById('clientAutoPublish').checked,
      device_ids: checkedDevices
    };
    if (portalPassword) payload.portal_password = portalPassword;

    try {
      const res = await this.apiFetch(clientId ? `/api/saas/clients/${clientId}` : '/api/saas/clients', {
        method: clientId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar cliente');

      this.closeModal('modalClient');
      await this.refreshAll();
      alert(clientId ? 'Cliente atualizado com sucesso!' : 'Cliente e contrato cadastrados com sucesso!');
    } catch (err) {
      alert(err.message);
    }
  },

  deleteClient: async function(id) {
    if (!confirm('Tem certeza que deseja excluir este cliente e seus contratos?')) return;
    try {
      await this.apiFetch(`/api/saas/clients/${id}`, { method: 'DELETE' });
      await this.refreshAll();
    } catch (err) {
      alert(err.message);
    }
  },

  viewClientDetail: async function(id) {
    try {
      const res = await this.apiFetch(`/api/saas/clients/${id}`);
      const d = await res.json();
      const c = d.client;
      const co = d.contract || {};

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
              ? d.screens.map(s => `<span class="screen-pill">📺 ${this.escape(s.device_name || 'TV')} (${this.escape(s.playlist_name || 'Grade Principal')})</span>`).join('')
              : '<span style="color:var(--text-muted); font-size:13px;">Nenhuma TV vinculada ainda.</span>'}
          </div>
        </div>

        <div style="background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:12px; margin-bottom:16px;">
          <strong style="font-size:14px; display:block; margin-bottom:4px;">🔗 Portal do Cliente (Login com E-mail e Senha):</strong>
          <p style="font-size:13px; color:var(--text-muted); margin-bottom:8px;">
            E-mail de acesso: <strong>${this.escape(c.email || 'Não definido')}</strong> • Senha: <strong>${c.has_portal_password ? 'Configurada' : 'Não definida'}</strong>
          </p>
          <div style="display:flex; gap:8px;">
            <input type="text" class="form-control" readonly value="${window.location.origin}/agency" style="font-size:13px;" onclick="this.select()">
            <button class="btn btn-sm btn-primary" onclick="app.copyText('${window.location.origin}/agency')">Copiar</button>
          </div>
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
      const res = await this.apiFetch('/api/saas/media/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no upload');

      // Se selecionou playlist, já publica
      const playlistId = document.getElementById('uploadPlaylistId').value;
      if (playlistId && data.mediaId) {
        await this.apiFetch(`/api/saas/media/${data.mediaId}/publish-to-tv`, {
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
      const res = await this.apiFetch(`/api/saas/media/${mediaId}/publish-to-tv`, {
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

  copyPortalLink: function(token) {
    const link = `${window.location.origin}/portal/${token}`;
    this.copyText(link);
    alert('Link exclusivo do cliente copiado:\n' + link);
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
