'use strict';

const portal = {
  token: null,
  data: null,

  init: async function() {
    // Extrai o token da URL (/portal/:token ou ?token=...)
    const pathParts = window.location.pathname.split('/');
    if (pathParts[2]) {
      this.token = pathParts[2];
    } else {
      const urlParams = new URLSearchParams(window.location.search);
      this.token = urlParams.get('token');
    }

    if (!this.token) {
      alert('Chave de acesso não identificada na URL.');
      return;
    }

    await this.loadData();
  },

  loadData: async function() {
    try {
      const res = await fetch(`/api/saas/portal/${this.token}`);
      if (!res.ok) throw new Error('Acesso não encontrado ou expirado');
      const d = await res.json();
      this.data = d;

      document.getElementById('clientTitle').textContent = d.client.company_name || d.client.name;
      document.getElementById('clientSubtitle').textContent = `Responsável: ${d.client.name} • ${d.client.email || ''}`;

      if (d.contract) {
        document.getElementById('planName').textContent = d.contract.plan_name;
        document.getElementById('planDue').textContent = `Todo dia ${d.contract.due_day}`;
      }

      // Telas
      const screensContainer = document.getElementById('screensList');
      if (d.screens && d.screens.length) {
        screensContainer.innerHTML = d.screens.map(s => `
          <span class="screen-pill" style="padding:6px 12px; font-size:12px;">📺 ${s.device_name}</span>
        `).join('');
      } else {
        screensContainer.innerHTML = '<span style="color:var(--text-muted); font-size:12px;">Grade Geral Arco Indoor</span>';
      }

      // Mídias
      const mediaContainer = document.getElementById('mediaHistoryList');
      if (d.media && d.media.length) {
        mediaContainer.innerHTML = d.media.map(m => `
          <div style="background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center;">
            <div>
              <strong style="font-size:14px; display:block;">${m.title}</strong>
              <span style="font-size:13px; color:var(--text-muted);">${m.file_name} • Duração: ${m.duration_sec}s</span>
            </div>
            <span class="badge ${m.status === 'approved' ? 'badge-active' : 'badge-pending'}">
              ${m.status === 'approved' ? '● Veiculando na TV' : '○ Em Análise'}
            </span>
          </div>
        `).join('');
      } else {
        mediaContainer.innerHTML = '<div style="color:var(--text-muted); font-size:13px; padding:10px 0;">Nenhum anúncio enviado ainda. Use o formulário acima.</div>';
      }

    } catch (e) {
      alert(e.message);
    }
  },

  submitMedia: async function(e) {
    e.preventDefault();
    if (!this.data || !this.data.client) return;

    const btn = document.getElementById('btnPortalSubmit');
    btn.disabled = true;
    btn.textContent = 'Enviando mídia...';

    const formData = new FormData();
    formData.append('client_id', this.data.client.id);
    formData.append('contract_id', this.data.contract ? this.data.contract.id : '');
    formData.append('title', document.getElementById('portalMediaTitle').value);
    formData.append('duration_sec', '15');
    formData.append('mediaFile', document.getElementById('portalMediaFile').files[0]);

    try {
      const res = await fetch('/api/saas/media/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro no envio');

      alert('Anúncio enviado com sucesso! Nossa equipe foi notificada e já está revisando para colocar no ar na sua TV.');
      document.getElementById('portalUploadForm').reset();
      await this.loadData();
    } catch (err) {
      alert('Erro: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 Enviar Anúncio para Liberação';
    }
  }
};

window.addEventListener('DOMContentLoaded', () => {
  portal.init();
});
