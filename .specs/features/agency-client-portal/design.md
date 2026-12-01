# Design: Agency Client Portal

## Architecture Overview
We extend the existing `/agency` surface rather than creating a parallel auth system:
- **Auth**: Existing `bearerAuth + resolveTenancy + agencyGate` on `/api/agency` (`middleware/apiToken.js`).
- **DB Schema**: Add `parent_token_id TEXT REFERENCES api_tokens(id) ON DELETE CASCADE` to `api_tokens` in `db/database.js` (idempotent `ALTER TABLE` alongside existing `api_tokens` migrations). Expose `parent_token_id` on `req.apiToken` in `middleware/apiToken.js`.
- **Scoped Helpers (`lib/agency-targets.js`)**:
  - `listDesignatedPlayers(db, tokenId, workspaceId)`: joins `api_token_targets` -> `playlists` -> `devices` (`d.playlist_id = p.id OR d.scheduled_playlist_id = p.id`) where `d.workspace_id = ? AND p.workspace_id = ?`.
  - `listScopedContent(db, uploadFolderId, workspaceId)`: if `uploadFolderId` is set, returns content whose `folder_id` is in `folderSubtree(db, uploadFolderId, workspaceId)`; if `uploadFolderId` is null, returns `[]` (or content used in designated playlists, read-only) — wait: for null `uploadFolderId`, legacy tokens uploaded to root, so let's scope `isContentInAgencyScope` to `folder_id IN subtree` when `uploadFolderId` is set, OR `folder_id IS NULL AND id IN (playlist_items of designated playlists)` when `uploadFolderId` is null, so it never leaks other clients' root files!
  - `applyAgencyPublishPolicy(db, playlistId, req, contentId, actionLabel)`: shared helper used by both `POST` and `DELETE /playlists/:playlistId/items` so `auto_publish = 1` runs `releasePlaylist` (or falls back to `approvals.submit` + `draft`) and `auto_publish = 0` sets `draft`.
- **Backend Endpoints (`routes/agency.js`)**:
  - `GET /api/agency/summary` — counts active players, playing media items, total hours (30d), `auto_publish` mode, and `is_master` (`!req.apiToken.parent_token_id`).
  - `GET /api/agency/players` — designated players with online/offline status, resolution, last heartbeat, and current playlist name.
  - `GET /api/agency/content` — scoped media list.
  - `GET /api/agency/content/:id/thumbnail` & `GET /api/agency/content/:id/file` — scoped media streaming/thumbnails.
  - `DELETE /api/agency/content/:id` — delete scoped media (and remove from designated playlists).
  - `GET /api/agency/playlists/:playlistId/items` — items + schedules in a designated playlist.
  - `DELETE /api/agency/playlists/:playlistId/items/:itemId` — remove item from designated playlist, applying `applyAgencyPublishPolicy`.
  - `GET /api/agency/reports` — scoped `play_logs` aggregation (by content and by player) with optional `start` / `end` (`YYYY-MM-DD`).
  - `GET /api/agency/users`, `POST /api/agency/users`, `DELETE /api/agency/users/:id` — master-only sub-token management.

## Frontend (`frontend/agency.html` + `frontend/js/agency-portal.js`)
- Single-page vanilla JS app (matching ScreenTinker's zero-build frontend architecture) with clean view routing (`home`, `players`, `media`, `playlists`, `reports`, `users`).
- Supports `?key=st_...` URL parameter (auto-fills/signs in and strips from URL via `history.replaceState` for cleaner sharing).
- **Visual & Motion (`emil-design-eng`)**:
  - Topbar with brand logo, quick nav links, token name badge, and Sair button.
  - **Home View**: 2-column layout — Left: clean 3-column icon-card grid (Meus Players, Minhas Mídias, Grades de Programação, Relatórios, Usuários de Acesso, Enviar Mídia); Right: **Resumo do Sistema** card (Mídias em Exibição, Players Ativos, Horas em Exibição, Modo de Publicação).
  - **Emil Design Eng polish**: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `transition: transform 160ms var(--ease-out), border-color 160ms var(--ease-out)`, `:active { transform: scale(0.97) }`, `@media (hover: hover) and (pointer: fine)` for hover elevation, `@media (prefers-reduced-motion: reduce)` fallback, and `scale(0.96)` + `opacity: 0` modal transitions.
