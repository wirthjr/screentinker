'use strict';

const portal = {
  token: null,
  data: null,

  init: async function() {
    // Extrai o token da URL (/gestao/portal/:token, /portal/:token ou ?token=...)
    const pathParts = window.location.pathname.split('/').filter(Boolean);
    const portalIdx = pathParts.indexOf('portal');
    if (portalIdx !== -1 && pathParts[portalIdx + 1]) {
      this.token = pathParts[portalIdx + 1];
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
      const res = await fetch(`/gestao/api/saas/portal/${this.token}`);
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

      // Termo de Comodato
      this.renderComodato(d.comodato, d.client);

    } catch (e) {
      alert(e.message);
    }
  },

  sigPad: {
    canvas: null,
    ctx: null,
    drawing: false,
    hasDrawn: false
  },

  initSignaturePad: function() {
    const canvas = document.getElementById('signatureCanvas');
    if (!canvas || this.sigPad.canvas === canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.sigPad.canvas = canvas;
    this.sigPad.ctx = ctx;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
    };

    const start = (e) => {
      e.preventDefault();
      this.sigPad.drawing = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    };
    const move = (e) => {
      if (!this.sigPad.drawing) return;
      e.preventDefault();
      this.sigPad.hasDrawn = true;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    };
    const end = () => { this.sigPad.drawing = false; };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
  },

  clearSignature: function() {
    if (!this.sigPad.canvas || !this.sigPad.ctx) return;
    this.sigPad.ctx.clearRect(0, 0, this.sigPad.canvas.width, this.sigPad.canvas.height);
    this.sigPad.hasDrawn = false;
  },

  renderComodato: function(comodato, client) {
    const card = document.getElementById('comodatoCard');
    if (!card) return;
    if (!comodato) {
      card.style.display = 'none';
      return;
    }

    card.style.display = 'block';
    document.getElementById('comodatoTermsBox').textContent = comodato.terms_text || '';
    const badge = document.getElementById('comodatoStatusBadge');
    const form = document.getElementById('comodatoSignForm');
    const signedBox = document.getElementById('comodatoSignedInfo');

    if (comodato.status === 'pending') {
      badge.className = 'badge badge-pending';
      badge.textContent = '⏳ Aguardando Assinatura';
      form.style.display = 'block';
      signedBox.style.display = 'none';
      if (client) {
        const nameEl = document.getElementById('signerName');
        const docEl = document.getElementById('signerDocument');
        if (nameEl && !nameEl.value) nameEl.value = client.name || '';
      }
      this.initSignaturePad();
    } else {
      badge.className = 'badge badge-active';
      badge.textContent = comodato.status === 'signed_digital' ? '✅ Assinado Digitalmente' : '✅ Comodato Confirmado';
      form.style.display = 'none';
      signedBox.style.display = 'block';

      const auditEl = document.getElementById('comodatoAuditBox');
      if (comodato.status === 'signed_digital') {
        auditEl.innerHTML = `
          <strong>Assinado digitalmente por:</strong> ${comodato.signer_name || ''} (${comodato.signer_document || ''})<br>
          <strong>Data/Hora:</strong> ${comodato.signed_at ? new Date(comodato.signed_at * 1000).toLocaleString('pt-BR') : '-'}
          • <strong>IP:</strong> <code>${comodato.signed_ip || '-'}</code><br>
          <strong>Hash SHA-256:</strong> <code style="word-break:break-all;">${comodato.document_hash || ''}</code>
        `;
      } else {
        auditEl.innerHTML = `<strong>Status:</strong> Termo registrado (${comodato.status}).`;
      }
    }
  },

  signComodato: async function(e) {
    e.preventDefault();
    if (!this.data || !this.data.comodato) return;
    if (!this.sigPad.hasDrawn) {
      alert('Por favor, desenhe sua assinatura no quadro antes de confirmar.');
      return;
    }

    const btn = document.getElementById('btnSignComodato');
    btn.disabled = true;
    btn.textContent = 'Registrando assinatura...';

    try {
      const signatureData = this.sigPad.canvas.toDataURL('image/png');
      const res = await fetch(`/gestao/api/saas/portal/${this.token}/sign-comodato`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          comodato_id: this.data.comodato.id,
          signer_name: document.getElementById('signerName').value,
          signer_document: document.getElementById('signerDocument').value,
          signature_data: signatureData,
          accepted: document.getElementById('comodatoAccept').checked
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao assinar termo');

      alert('Termo de Comodato assinado com sucesso!');
      await this.loadData();
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '✍️ Assinar Digitalmente';
    }
  },

  printComodato: function() {
    const com = this.data && this.data.comodato;
    const c = this.data && this.data.client;
    if (!com || !c) return;
    const win = window.open('', '_blank', 'width=840,height=900');
    if (!win) { alert('Permita pop-ups para imprimir.'); return; }
    const esc = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    win.document.write(`
      <!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
      <title>Termo de Comodato - ${esc(c.company_name || c.name)}</title>
      <style>body{font-family:Arial,sans-serif;padding:36px;line-height:1.6;font-size:13px;color:#0f172a;}pre{white-space:pre-wrap;font-family:inherit;}</style>
      </head><body>
      <pre>${esc(com.terms_text)}</pre>
      ${com.signature_data ? `<div style="margin-top:24px;border:1px solid #cbd5e1;padding:12px;border-radius:6px;">
        <strong>ASSINATURA ELETRÔNICA</strong><br>
        <img src="${com.signature_data}" style="max-height:85px;margin:8px 0;"/><br>
        <small>${esc(com.signer_name)} (${esc(com.signer_document)}) • ${com.signed_at ? new Date(com.signed_at*1000).toLocaleString('pt-BR') : ''} • IP: ${esc(com.signed_ip)}<br>Hash: ${esc(com.document_hash)}</small>
      </div>` : ''}
      <script>window.onload=()=>window.print();<\/script></body></html>
    `);
    win.document.close();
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
      const res = await fetch('/gestao/api/saas/media/upload', {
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
