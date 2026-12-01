# Feature Specification: Agency Client Portal (`/agency`)

## Overview
Upgrade the existing token-authenticated `/agency` portal (`agency.html` + `routes/agency.js`) into a full, self-contained **Client Portal** (inspired by the competitor ImidiaTV layout) where an external client/advertiser can manage their designated screens, media library, playlists/schedules, playback reports, and team access keys — strictly confined to the playlists and upload folder granted by the workspace admin.

## Actors
- **Workspace Admin**: Issues an `agency` token in the main dashboard, designating `target_playlist_ids`, `upload_folder_id`, and `auto_publish` (0 = draft/approval required, 1 = auto-publish).
- **Client (Master Agency Token)**: Accesses `/agency` with their `st_...` key (or `?key=st_...` link) to manage their screens, media, schedules, reports, and sub-users.
- **Client Sub-User (Sub-Token)**: Accesses `/agency` with a sub-key created by the Master Client; inherits the same folder/publication rules and designated (or subset) playlists, without permission to create/revoke other sub-keys.

## Acceptance Criteria

- **AC-01 — Portal Home & System Summary**:
  - After authenticating with a valid `agency` token, `/agency` displays a top navigation bar (Home, Meus Players, Minhas Mídias, Grades, Relatórios, Sair), a clean grid of module cards (Meus Players, Minhas Mídias, Grades de Programação, Relatórios, Usuários de Acesso), and a right-hand **Resumo do Sistema** sidebar showing live counts of *Mídias em Exibição*, *Players Ativos*, and *Horas em Exibição* (last 30 days), plus a quick-upload CTA.
- **AC-02 — Meus Players (Designated Screens)**:
  - `GET /api/agency/players` returns ONLY devices in `req.workspaceId` whose `playlist_id` or `scheduled_playlist_id` is in this token's `api_token_targets` allowlist.
  - Each player shows name, status (`online`/`offline`), resolution, last heartbeat, and the designated playlist(s) it plays. Devices not playing any designated playlist are never returned.
- **AC-03 — Minhas Mídias (Scoped Content Library)**:
  - `GET /api/agency/content` returns ONLY content in `req.workspaceId` inside the token's `upload_folder_id` subtree (or root if `upload_folder_id` is null, filtered to content uploaded/linked to the token's folder).
  - `GET /api/agency/content/:id/thumbnail` and `GET /api/agency/content/:id/file` serve media previews ONLY for content within that scoped set.
  - `DELETE /api/agency/content/:id` deletes content ONLY if it belongs to the token's scoped folder subtree and workspace.
- **AC-04 — Grades de Programação (Playlists & Items)**:
  - `GET /api/agency/playlists/:playlistId/items` lists items and their `playlist_item_schedules` (`start_date`, `end_date`, `start_time`, `end_time`, `active_days`) for a designated playlist.
  - `POST /api/agency/playlists/:playlistId/items` adds content to the designated playlist, respecting `auto_publish` (0 = `draft`, 1 = `releasePlaylist`) and existing `isZonedPlaylist` / corporate guards.
  - `DELETE /api/agency/playlists/:playlistId/items/:itemId` removes an item from a designated playlist and respects `auto_publish` (re-publishes if `auto_publish = 1`, marks `draft` if `auto_publish = 0`).
- **AC-05 — Relatórios (Scoped Proof-of-Play)**:
  - `GET /api/agency/reports` returns playback summary (total plays, total hours/seconds, per-content and per-player breakdown) for `play_logs` matching content in the token's scoped media/playlists and devices linked to the token's designated playlists within `req.workspaceId`. Supports `start` and `end` date filters.
- **AC-06 — Usuários de Acesso (Client Sub-Keys)**:
  - `GET /api/agency/users` lists sub-tokens where `parent_token_id = req.apiToken.id` (master token only).
  - `POST /api/agency/users` creates a sub-token (`scope = 'agency'`, `parent_token_id = req.apiToken.id`, inheriting `workspace_id`, `upload_folder_id`, `auto_publish`, and a subset of `api_token_targets`). Returns the raw `st_...` key once.
  - `DELETE /api/agency/users/:id` revokes a sub-token owned by `req.apiToken.id`.
  - Sub-tokens (`parent_token_id IS NOT NULL`) receive `403` on `POST`/`DELETE /api/agency/users`.
- **AC-07 — Confinement & Existing Invariants**:
  - All existing `test/agency-*.test.js` tests continue to pass untouched (including `listLayoutGeometry` remaining device-free).
  - Cross-workspace, non-allowlisted playlist, and out-of-subtree content/folder access always return `403`/`404`.
- **AC-08 — UI Craft (`emil-design-eng`)**:
  - Portuguese (pt-BR) interface with crisp, high-contrast dark/light-balanced cards, custom `--ease-out` transitions (`<= 250ms`), `scale(0.97)` press feedback on buttons/cards, `prefers-reduced-motion` support, and zero `transition: all` or `scale(0)` animations.
