// Portal do Cliente (/agency) — autenticação por token st_... em sessionStorage.
(() => {
  'use strict';
  const KEY = 'agency_key';
  const $ = id => document.getElementById(id);

  let playlists = [];
  let mediaList = [];
  let summaryData = null;
  const thumbUrls = [];

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function showEntry(err) {
    $('entry').classList.remove('hidden');
    $('portal').classList.add('hidden');
    const m = $('entryMsg');
    m.textContent = err || '';
    m.style.display = err ? 'block' : 'none';
  }

  function showPortal() {
    $('entry').classList.add('hidden');
    $('portal').classList.remove('hidden');
  }

  function portalMsg(text, kind) {
    const m = $('portalMsg');
    m.textContent = text || '';
    m.className = 'msg ' + (kind || '');
    m.style.display = text ? 'block' : 'none';
  }

  async function agencyFetch(path, opts = {}) {
    const k = sessionStorage.getItem(KEY);
    const headers = Object.assign({}, opts.headers || {}, { Authorization: 'Bearer ' + k });
    const res = await fetch('/api/agency' + path, Object.assign({}, opts, { headers }));
    if (res.status === 401 || res.status === 403) {
      if (path === '/summary' || path === '/playlists') {
        sessionStorage.removeItem(KEY);
        showEntry('Chave de acesso inválida ou revogada.');
        throw new Error('unauthorized');
      }
    }
    return res;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${rem}s`;
    return `${rem}s`;
  }

  function formatDateEpoch(ts) {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString('pt-BR');
  }

  function switchView(view) {
    document.querySelectorAll('.view').forEach(el => el.classList.add('hidden'));
    const target = $('view-' + view);
    if (target) target.classList.remove('hidden');
    document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    portalMsg('', '');
    if (view === 'home') loadSummary();
    if (view === 'players') loadPlayers();
    if (view === 'media') loadMedia();
    if (view === 'playlists') loadPlaylistItems();
    if (view === 'reports') loadReports();
    if (view === 'users') loadUsers();
  }

  function openModal(id) {
    const el = $(id);
    el.classList.add('entering');
    el.classList.remove('hidden', 'closing');
    requestAnimationFrame(() => el.classList.remove('entering'));
  }

  function closeModal(id) {
    const el = $(id);
    el.classList.add('closing');
    setTimeout(() => {
      el.classList.add('hidden');
      el.classList.remove('closing');
    }, 180);
  }

  async function loadPortal() {
    try {
      const [sumRes, plRes] = await Promise.all([
        agencyFetch('/summary'),
        agencyFetch('/playlists'),
      ]);
      summaryData = await sumRes.json();
      playlists = await plRes.json();
    } catch (e) { return; }

    showPortal();
    renderSummary();
    renderPlaylistSelects();
    loadFolders();
    switchView('home');
  }

  async function loadSummary() {
    try {
      const res = await agencyFetch('/summary');
      if (!res.ok) return;
      summaryData = await res.json();
      renderSummary();
    } catch (_) {}
  }

  function renderSummary() {
    if (!summaryData) return;
    $('tokenNameChip').textContent = summaryData.token_name || 'Cliente';
    $('sumMedia').textContent = String(summaryData.playing_media_count ?? 0);
    $('sumPlayers').textContent = `${summaryData.active_players ?? 0}/${summaryData.total_players ?? 0}`;
    $('sumHours').textContent = `${summaryData.total_hours_30d ?? 0}h`;
    const badge = $('publishModeBadge');
    badge.textContent = summaryData.auto_publish ? 'Publicação direta' : 'Aprovação pendente';
    badge.className = 'badge ' + (summaryData.auto_publish ? 'ok' : 'warn');

    const isMaster = !!summaryData.is_master;
    $('navUsers').classList.toggle('hidden', !isMaster);
    $('tileUsers').classList.toggle('hidden', !isMaster);
  }

  function renderPlaylistSelects() {
    const opts = playlists.length
      ? playlists.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`).join('')
      : '<option value="">Nenhuma grade liberada</option>';
    $('plSelect').innerHTML = opts;
    $('schedPlaylistSelect').innerHTML = opts;
    updatePlaylistStatusBadge();
  }

  function updatePlaylistStatusBadge() {
    const pid = $('plSelect').value;
    const pl = playlists.find(p => p.id === pid);
    const b = $('plStatusBadge');
    if (!pl) { b.textContent = '—'; b.className = 'badge muted'; return; }
    const pub = pl.status === 'published';
    b.textContent = pub ? 'Publicada' : 'Rascunho (aguardando aprovação)';
    b.className = 'badge ' + (pub ? 'ok' : 'warn');
  }

  async function loadFolders() {
    try {
      const folders = await (await agencyFetch('/folders')).json();
      const row = $('folderRow');
      const sel = $('folderSelect');
      if (Array.isArray(folders) && folders.length > 1) {
        sel.innerHTML = folders.map(f => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`).join('');
        row.classList.remove('hidden');
      } else {
        sel.innerHTML = '';
        row.classList.add('hidden');
      }
    } catch (_) {}
  }

  async function loadPlayers() {
    const body = $('playersBody');
    body.innerHTML = '<tr><td colspan="5">Carregando players…</td></tr>';
    try {
      const list = await (await agencyFetch('/players')).json();
      if (!list.length) {
        body.innerHTML = '<tr><td colspan="5">Nenhum player vinculado às suas grades no momento.</td></tr>';
        return;
      }
      body.innerHTML = list.map(d => {
        const online = d.status === 'online';
        const res = (d.screen_width && d.screen_height) ? `${d.screen_width}×${d.screen_height}` : '—';
        return `<tr>
          <td><strong>${escapeHtml(d.name)}</strong>${d.location_label ? `<div class="media-meta">${escapeHtml(d.location_label)}</div>` : ''}</td>
          <td><span class="badge ${online ? 'ok' : 'muted'}">${online ? 'Online' : 'Offline'}</span></td>
          <td>${escapeHtml(res)}</td>
          <td>${escapeHtml(d.playlist_name || '—')}</td>
          <td>${escapeHtml(formatDateEpoch(d.last_heartbeat))}</td>
        </tr>`;
      }).join('');
    } catch (_) {
      body.innerHTML = '<tr><td colspan="5">Erro ao carregar players.</td></tr>';
    }
  }

  async function loadMedia() {
    const grid = $('mediaGrid');
    grid.innerHTML = '<div class="card">Carregando mídias…</div>';
    while (thumbUrls.length) URL.revokeObjectURL(thumbUrls.pop());
    try {
      mediaList = await (await agencyFetch('/content')).json();
      if (!mediaList.length) {
        grid.innerHTML = '<div class="card">Nenhuma mídia enviada ainda. Clique em "+ Enviar Mídia" para começar.</div>';
        return;
      }
      grid.innerHTML = mediaList.map(c => {
        const isVideo = (c.mime_type || '').startsWith('video/');
        const meta = [isVideo ? 'Vídeo' : 'Imagem', c.duration_sec ? `${Math.round(c.duration_sec)}s` : null, (c.width && c.height) ? `${c.width}×${c.height}` : null].filter(Boolean).join(' • ');
        return `<div class="media-card">
          <div class="media-thumb" data-thumb-id="${escapeHtml(c.id)}">Carregando prévia…</div>
          <div class="media-body">
            <div class="media-name">${escapeHtml(c.filename)}</div>
            <div class="media-meta">${escapeHtml(meta || 'Mídia')}</div>
            <div class="media-actions">
              <button class="btn sm" data-schedule-content="${escapeHtml(c.id)}">Agendar</button>
              <button class="btn danger sm" data-delete-content="${escapeHtml(c.id)}">Excluir</button>
            </div>
          </div>
        </div>`;
      }).join('');

      // Carrega miniaturas autenticadas
      mediaList.forEach(async c => {
        const box = grid.querySelector(`[data-thumb-id="${CSS.escape(c.id)}"]`);
        if (!box) return;
        try {
          const urlPath = c.thumbnail_path ? `/content/${encodeURIComponent(c.id)}/thumbnail` : `/content/${encodeURIComponent(c.id)}/file`;
          const r = await agencyFetch(urlPath);
          if (!r.ok) { box.textContent = 'Sem prévia'; return; }
          const blob = await r.blob();
          const objUrl = URL.createObjectURL(blob);
          thumbUrls.push(objUrl);
          box.innerHTML = `<img src="${objUrl}" alt="${escapeHtml(c.filename)}">`;
        } catch (_) {
          box.textContent = 'Sem prévia';
        }
      });
    } catch (_) {
      grid.innerHTML = '<div class="card">Erro ao carregar mídias.</div>';
    }
  }

  async function loadPlaylistItems() {
    updatePlaylistStatusBadge();
    const pid = $('plSelect').value;
    const body = $('plItemsBody');
    if (!pid) {
      body.innerHTML = '<tr><td colspan="5">Nenhuma grade disponível.</td></tr>';
      $('placementCard').classList.add('hidden');
      return;
    }
    body.innerHTML = '<tr><td colspan="5">Carregando itens…</td></tr>';
    try {
      const items = await (await agencyFetch('/playlists/' + encodeURIComponent(pid) + '/items')).json();
      if (!items.length) {
        body.innerHTML = '<tr><td colspan="5">Esta grade ainda não possui mídias.</td></tr>';
      } else {
        body.innerHTML = items.map(it => {
          const period = (it.start_date || it.end_date) ? `${it.start_date || 'Início'} até ${it.end_date || 'Sem fim'}` : 'Contínuo';
          const hours = (it.start_time && it.end_time) ? `${it.start_time} – ${it.end_time}` : '24h';
          return `<tr>
            <td><strong>${escapeHtml(it.filename || 'Mídia')}</strong></td>
            <td>${escapeHtml(Math.round(it.duration_sec || 10))}s</td>
            <td>${escapeHtml(period)}</td>
            <td>${escapeHtml(hours)}</td>
            <td><button class="btn danger sm" data-remove-item="${escapeHtml(it.id)}">Remover</button></td>
          </tr>`;
        }).join('');
      }
    } catch (_) {
      body.innerHTML = '<tr><td colspan="5">Erro ao carregar itens da grade.</td></tr>';
    }
    loadPlacement(pid);
  }

  async function loadPlacement(playlistId) {
    const card = $('placementCard');
    const view = $('layoutView');
    let layouts;
    try { layouts = await (await agencyFetch('/playlists/' + encodeURIComponent(playlistId) + '/layout')).json(); } catch (_) { return; }
    if (!Array.isArray(layouts) || !layouts.length) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    view.innerHTML = layouts.map(l => {
      const yours = new Set(l.feeds_zone_ids || []);
      const zones = (l.zones || []).map(z => {
        const mine = yours.has(z.id);
        const wPx = Math.round((z.width_percent / 100) * l.width);
        const hPx = Math.round((z.height_percent / 100) * l.height);
        return `<div style="position:absolute;left:${z.x_percent}%;top:${z.y_percent}%;width:${z.width_percent}%;height:${z.height_percent}%;border:${mine ? '2px solid #0284c7' : '1px dashed #94a3b8'};background:${mine ? 'rgba(2,132,199,0.22)' : 'rgba(148,163,184,0.1)'};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;color:#fff;text-align:center;padding:4px">${mine ? `${escapeHtml(z.name)} (${wPx}×${hPx})` : ''}</div>`;
      }).join('');
      return `<div style="margin-bottom:12px">
        <div class="media-meta" style="margin-bottom:6px">${escapeHtml(l.name)} — Tela ${l.width}×${l.height}</div>
        <div style="position:relative;width:100%;max-width:440px;aspect-ratio:${l.width}/${l.height};background:#0f172a;border-radius:8px;overflow:hidden">${zones}</div>
      </div>`;
    }).join('');
  }

  async function openScheduleModal(preselectedContentId) {
    if (!mediaList.length) {
      try { mediaList = await (await agencyFetch('/content')).json(); } catch (_) {}
    }
    const sel = $('schedContentSelect');
    if (!mediaList.length) {
      portalMsg('Envie uma mídia primeiro antes de agendar na grade.', 'err');
      openModal('uploadModal');
      return;
    }
    sel.innerHTML = mediaList.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.filename)}</option>`).join('');
    if (preselectedContentId) sel.value = preselectedContentId;
    if ($('plSelect').value) $('schedPlaylistSelect').value = $('plSelect').value;
    openModal('scheduleModal');
  }

  async function loadReports() {
    const qs = new URLSearchParams();
    if ($('repStart').value) qs.set('start', $('repStart').value);
    if ($('repEnd').value) qs.set('end', $('repEnd').value);
    try {
      const data = await (await agencyFetch('/reports' + (qs.toString() ? '?' + qs : ''))).json();
      $('repTotalPlays').textContent = String(data.totals?.plays ?? 0);
      $('repTotalDuration').textContent = formatDuration(data.totals?.duration_sec ?? 0);

      $('repByContentBody').innerHTML = (data.by_content || []).length
        ? data.by_content.map(r => `<tr><td>${escapeHtml(r.filename)}</td><td>${r.plays}</td><td>${formatDuration(r.duration_sec)}</td></tr>`).join('')
        : '<tr><td colspan="3">Sem exibições no período.</td></tr>';

      $('repByPlayerBody').innerHTML = (data.by_player || []).length
        ? data.by_player.map(r => `<tr><td>${escapeHtml(r.device_name)}</td><td>${r.plays}</td><td>${formatDuration(r.duration_sec)}</td></tr>`).join('')
        : '<tr><td colspan="3">Sem exibições no período.</td></tr>';
    } catch (_) {
      portalMsg('Erro ao carregar relatórios.', 'err');
    }
  }

  async function loadUsers() {
    $('newUserPlaylists').innerHTML = playlists.map(p =>
      `<label style="display:inline-flex;align-items:center;gap:6px;margin:0;font-weight:400"><input type="checkbox" class="user-pl-chk" value="${escapeHtml(p.id)}" checked style="width:auto"> ${escapeHtml(p.name)}</label>`
    ).join('');

    const body = $('usersBody');
    body.innerHTML = '<tr><td colspan="4">Carregando usuários…</td></tr>';
    try {
      const list = await (await agencyFetch('/users')).json();
      if (!list.length) {
        body.innerHTML = '<tr><td colspan="4">Nenhum usuário adicional criado.</td></tr>';
        return;
      }
      body.innerHTML = list.map(u => `<tr>
        <td><strong>${escapeHtml(u.name)}</strong></td>
        <td><code>${escapeHtml(u.prefix)}…</code></td>
        <td>${escapeHtml((u.playlists || []).map(p => p.name).join(', ') || '—')}</td>
        <td><button class="btn danger sm" data-revoke-user="${escapeHtml(u.id)}">Revogar</button></td>
      </tr>`).join('');
    } catch (_) {
      body.innerHTML = '<tr><td colspan="4">Erro ao carregar usuários.</td></tr>';
    }
  }

  // Event listeners
  $('showKeyLoginBtn').onclick = () => {
    $('loginPasswordPane').classList.add('hidden');
    $('loginKeyPane').classList.remove('hidden');
    showEntry('');
  };
  $('showPassLoginBtn').onclick = () => {
    $('loginKeyPane').classList.add('hidden');
    $('loginPasswordPane').classList.remove('hidden');
    showEntry('');
  };

  $('loginBtn').onclick = async () => {
    const email = $('loginEmail').value.trim();
    const password = $('loginPassword').value;
    if (!email || !password) { showEntry('Informe seu e-mail e senha.'); return; }
    $('loginBtn').disabled = true;
    try {
      const res = await fetch('/api/agency/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        showEntry(data.error || 'E-mail ou senha inválidos.');
        return;
      }
      sessionStorage.setItem(KEY, data.token);
      loadPortal();
    } catch (_) {
      showEntry('Erro de conexão ao autenticar.');
    } finally {
      $('loginBtn').disabled = false;
    }
  };
  $('loginPassword').addEventListener('keydown', e => { if (e.key === 'Enter') $('loginBtn').click(); });

  $('enterBtn').onclick = () => {
    const k = $('keyInput').value.trim();
    if (!k.startsWith('st_')) { showEntry('A chave deve começar com st_'); return; }
    sessionStorage.setItem(KEY, k);
    loadPortal();
  };
  $('keyInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('enterBtn').click(); });

  $('signOutBtn').onclick = () => {
    sessionStorage.removeItem(KEY);
    $('keyInput').value = '';
    showEntry('');
  };

  $('brandHome').onclick = () => switchView('home');
  document.addEventListener('click', e => {
    const nav = e.target.closest('[data-view]');
    if (nav) switchView(nav.dataset.view);
    const closeId = e.target.closest('[data-close-modal]')?.dataset.closeModal;
    if (closeId) closeModal(closeId);
    const schedId = e.target.closest('[data-schedule-content]')?.dataset.scheduleContent;
    if (schedId) openScheduleModal(schedId);
    const delContentId = e.target.closest('[data-delete-content]')?.dataset.deleteContent;
    if (delContentId) handleDeleteContent(delContentId);
    const remItemId = e.target.closest('[data-remove-item]')?.dataset.removeItem;
    if (remItemId) handleRemovePlaylistItem(remItemId);
    const revUserId = e.target.closest('[data-revoke-user]')?.dataset.revokeUser;
    if (revUserId) handleRevokeUser(revUserId);
  });

  $('quickUploadTile').onclick = () => openModal('uploadModal');
  $('promoUploadBtn').onclick = () => openModal('uploadModal');
  $('openUploadModalBtn').onclick = () => openModal('uploadModal');
  $('openScheduleModalBtn').onclick = () => openScheduleModal();
  $('plSelect').onchange = loadPlaylistItems;
  $('repFilterBtn').onclick = loadReports;

  $('fileInput').onchange = () => {
    $('uploadBtn').disabled = !$('fileInput').files.length;
    $('uploadInfo').textContent = '';
  };

  $('uploadBtn').onclick = async () => {
    const file = $('fileInput').files[0];
    if (!file) return;
    $('uploadBtn').disabled = true;
    $('uploadInfo').textContent = 'Enviando arquivo…';
    const fd = new FormData();
    fd.append('file', file);
    if ($('folderSelect').value) fd.append('folder_id', $('folderSelect').value);
    try {
      const res = await agencyFetch('/content', { method: 'POST', body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        $('uploadInfo').textContent = err.error || 'Falha no envio.';
        $('uploadBtn').disabled = false;
        return;
      }
      const c = await res.json();
      mediaList.unshift(c);
      $('fileInput').value = '';
      closeModal('uploadModal');
      portalMsg('Mídia enviada com sucesso! Agora você pode agendá-la em uma grade.', 'ok');
      await loadMedia();
      openScheduleModal(c.id);
    } catch (_) {
      $('uploadInfo').textContent = 'Erro de conexão durante o envio.';
      $('uploadBtn').disabled = false;
    }
  };

  $('scheduleBtn').onclick = async () => {
    const contentId = $('schedContentSelect').value;
    const playlistId = $('schedPlaylistSelect').value;
    if (!contentId || !playlistId) return;
    const body = { content_id: contentId };
    if ($('startDate').value) body.start_date = $('startDate').value;
    if ($('endDate').value) body.end_date = $('endDate').value;
    if ($('schedDuration').value) body.duration_sec = parseInt($('schedDuration').value, 10);
    $('scheduleBtn').disabled = true;
    try {
      const res = await agencyFetch('/playlists/' + encodeURIComponent(playlistId) + '/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        portalMsg(data.error || 'Não foi possível adicionar à grade.', 'err');
      } else {
        closeModal('scheduleModal');
        portalMsg(data.published ? 'Mídia adicionada e publicada nas telas!' : 'Mídia adicionada como rascunho para aprovação do administrador.', 'ok');
        $('plSelect').value = playlistId;
        switchView('playlists');
      }
    } finally {
      $('scheduleBtn').disabled = false;
    }
  };

  async function handleDeleteContent(id) {
    if (!confirm('Excluir esta mídia permanentemente? Ela também será removida das grades.')) return;
    const res = await agencyFetch('/content/' + encodeURIComponent(id), { method: 'DELETE' });
    if (res.ok) {
      portalMsg('Mídia excluída.', 'ok');
      loadMedia();
      loadSummary();
    } else {
      portalMsg('Não foi possível excluir a mídia.', 'err');
    }
  }

  async function handleRemovePlaylistItem(itemId) {
    const pid = $('plSelect').value;
    if (!pid || !confirm('Remover esta mídia da grade?')) return;
    const res = await agencyFetch('/playlists/' + encodeURIComponent(pid) + '/items/' + encodeURIComponent(itemId), { method: 'DELETE' });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      portalMsg(data.published ? 'Item removido e telas atualizadas.' : 'Item removido (rascunho salvo para aprovação).', 'ok');
      loadPlaylistItems();
      loadSummary();
    } else {
      portalMsg('Erro ao remover item da grade.', 'err');
    }
  }

  $('createUserBtn').onclick = async () => {
    const name = $('newUserName').value.trim();
    const playlistIds = Array.from(document.querySelectorAll('.user-pl-chk:checked')).map(c => c.value);
    if (!name) return portalMsg('Informe o nome do usuário.', 'err');
    const res = await agencyFetch('/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, playlist_ids: playlistIds }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return portalMsg(data.error || 'Erro ao criar chave.', 'err');

    $('newUserName').value = '';
    const link = `${location.origin}/agency?key=${encodeURIComponent(data.token)}`;
    const box = $('createdKeyBox');
    box.innerHTML = `<strong>Chave criada para ${escapeHtml(data.name)}!</strong> Copie agora (não será exibida novamente):<br><code>${escapeHtml(data.token)}</code><br><small>Link direto: <code>${escapeHtml(link)}</code></small>`;
    box.style.display = 'block';
    loadUsers();
  };

  async function handleRevokeUser(id) {
    if (!confirm('Revogar esta chave de acesso? O usuário perderá o acesso imediatamente.')) return;
    const res = await agencyFetch('/users/' + encodeURIComponent(id), { method: 'DELETE' });
    if (res.ok) {
      portalMsg('Chave revogada.', 'ok');
      loadUsers();
    } else {
      portalMsg('Erro ao revogar chave.', 'err');
    }
  }

  // Suporte a ?key=st_... na URL para acesso direto por link
  const params = new URLSearchParams(location.search);
  const urlKey = params.get('key');
  if (urlKey && urlKey.startsWith('st_')) {
    sessionStorage.setItem(KEY, urlKey);
    history.replaceState(null, '', location.pathname);
  }
  if (sessionStorage.getItem(KEY)) loadPortal();
})();
