# Tasks: Agency Client Portal

## Task 1: DB migration + `apiToken` middleware `parent_token_id`
- Add `parent_token_id TEXT` column to `api_tokens` in `screentinker/server/db/database.js`.
- Expose `parent_token_id: row.parent_token_id || null` on `req.apiToken` in `screentinker/server/middleware/apiToken.js`.
- Verify existing `test/agency-*.test.js` still pass.

## Task 2: Scoped query helpers in `lib/agency-targets.js`
- Add `listDesignatedPlayers`, `listScopedContent`, `isContentInAgencyScope`, and `getAgencyReport` helpers in `screentinker/server/lib/agency-targets.js`.
- Keep `listDesignatedPlaylists`, `isZonedPlaylist`, `folderSubtree`, `isGovernedPlaylist` intact.

## Task 3: Extend `routes/agency.js` with full client portal API
- Add `GET /summary`, `GET /players`, `GET /content`, `GET /content/:id/thumbnail`, `GET /content/:id/file`, `DELETE /content/:id`.
- Add `GET /playlists/:playlistId/items`, `DELETE /playlists/:playlistId/items/:itemId`.
- Add `GET /reports`.
- Add `GET /users`, `POST /users`, `DELETE /users/:id` (master-only).
- Extract shared `applyAgencyPublishPolicy` helper so `POST` and `DELETE` items share identical publish/draft logic.

## Task 4: Build new Client Portal UI (`agency.html` + `agency-portal.js`)
- Redesign `screentinker/frontend/agency.html` and `screentinker/frontend/js/agency-portal.js` in pt-BR with ImidiaTV-inspired module grid + Resumo do Sistema sidebar and full sub-views for Players, Mídias (with upload + thumbnail preview + delete), Grades/Playlists (add/schedule/remove items), Relatórios (date filter + summary + table), and Usuários de Acesso (create/revoke sub-keys).
- Apply `emil-design-eng` CSS tokens, press states, hover media queries, and reduced-motion rules.

## Task 5: Tests & Independent Verification
- Write comprehensive integration/unit tests in `screentinker/server/test/agency-portal.test.js` covering AC-01 through AC-07 (players confinement, content scoping, playlist items add/delete + auto_publish vs draft, reports scoping, sub-user creation/revocation & privilege boundary).
- Run all `test/agency*.test.js` and verify 100% pass.
- Run independent Verifier subagent (`author != verifier`) to audit ACs and code quality.
