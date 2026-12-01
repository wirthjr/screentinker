'use strict';

// #73: the single query behind GET /api/agency/playlists. Returns ONLY this token's
// designated playlists, in its bound workspace. The WHERE clause IS the confinement and is
// the thing to bite-test:
//   t.token_id = ?      -> this token's targets, never another token's
//   (JOIN api_token_targets) -> only allowlisted playlists, never one outside the allowlist
//   p.workspace_id = ?  -> only the bound workspace, never cross-workspace
// db is passed in (not module-required) so the confinement is unit-testable in isolation.
function listDesignatedPlaylists(db, tokenId, workspaceId) {
  return db.prepare(`
    SELECT p.id, p.name, p.status
    FROM api_token_targets t
    JOIN playlists p ON p.id = t.playlist_id
    WHERE t.token_id = ? AND p.workspace_id = ?
    ORDER BY p.name
  `).all(tokenId, workspaceId);
}

// #73 full-screen guardrail: a playlist is "zoned" if any item targets a layout zone. Agency
// uploads are full-screen and can't safely target a zone, so a zoned playlist can't be shared
// with an agency. Checked at BOTH designation (reject the grant) AND upload (block the add) -
// the upload check is mandatory because auto-publish has no draft step to catch a playlist
// that becomes zoned after designation.
// Corporate: a governed playlist (corporate, or a child of one) can never be an agency target —
// tokens never author head office's content (decision D12). Checked at designation; the upload
// route's assertPlaylistWritable is the second line.
function isGovernedPlaylist(db, playlistId) {
  const g = require('./corporate/guard').governanceOf(db, playlistId);
  return g.kind === 'corporate' || g.kind === 'corporate_child';
}

function isZonedPlaylist(db, playlistId) {
  return !!db.prepare('SELECT 1 FROM playlist_items WHERE playlist_id = ? AND zone_id IS NOT NULL LIMIT 1').get(playlistId);
}

// #158 (Hybrid-C): the folder subtree an agency token may upload into = its bound
// upload_folder_id PLUS every descendant. This one recursive query IS the confinement,
// used by BOTH GET /api/agency/folders (the portal dropdown) and POST /api/agency/content
// (the upload target check) — so the list the agency sees and the set it may write to can
// never drift apart. The anchor row is workspace-guarded; descendants inherit the workspace
// because folders.js forbids a cross-workspace parent, so the whole subtree stays in-workspace.
// Returns [] for a null/foreign/absent root (legacy or root-bound token -> uploads go to root,
// no dropdown). rootFolderId included in the result (an agency can upload to the folder itself).
function folderSubtree(db, rootFolderId, workspaceId) {
  if (!rootFolderId) return [];
  return db.prepare(`
    WITH RECURSIVE sub(id) AS (
      SELECT id FROM content_folders WHERE id = ? AND workspace_id = ?
      UNION
      SELECT cf.id FROM content_folders cf JOIN sub ON cf.parent_id = sub.id
    )
    SELECT cf.id, cf.name, cf.parent_id
    FROM content_folders cf JOIN sub ON cf.id = sub.id
    ORDER BY cf.name COLLATE NOCASE
  `).all(rootFolderId, workspaceId);
}

function listDesignatedPlayers(db, tokenId, workspaceId) {
  return db.prepare(`
    SELECT d.id, d.name, d.status, d.last_heartbeat, d.screen_width, d.screen_height,
           d.orientation, d.location_label,
           COALESCE(p1.name, p2.name) AS playlist_name,
           COALESCE(p1.id, p2.id) AS active_playlist_id
    FROM devices d
    LEFT JOIN playlists p1 ON p1.id = d.playlist_id AND p1.workspace_id = ?
      AND p1.id IN (SELECT playlist_id FROM api_token_targets WHERE token_id = ?)
    LEFT JOIN playlists p2 ON p2.id = d.scheduled_playlist_id AND p2.workspace_id = ?
      AND p2.id IN (SELECT playlist_id FROM api_token_targets WHERE token_id = ?)
    WHERE d.workspace_id = ?
      AND (p1.id IS NOT NULL OR p2.id IS NOT NULL)
    ORDER BY d.sort_order ASC, d.name COLLATE NOCASE ASC
  `).all(workspaceId, tokenId, workspaceId, tokenId, workspaceId);
}

function listScopedContent(db, tokenId, uploadFolderId, workspaceId) {
  if (uploadFolderId) {
    const folderIds = folderSubtree(db, uploadFolderId, workspaceId).map(f => f.id);
    if (!folderIds.length) return [];
    const ph = folderIds.map(() => '?').join(',');
    return db.prepare(`
      SELECT id, filename, mime_type, file_size, duration_sec, width, height, thumbnail_path, folder_id, created_at
      FROM content
      WHERE workspace_id = ? AND folder_id IN (${ph})
      ORDER BY created_at DESC
    `).all(workspaceId, ...folderIds);
  }
  return db.prepare(`
    SELECT DISTINCT c.id, c.filename, c.mime_type, c.file_size, c.duration_sec, c.width, c.height, c.thumbnail_path, c.folder_id, c.created_at
    FROM content c
    JOIN playlist_items pi ON pi.content_id = c.id
    JOIN api_token_targets t ON t.playlist_id = pi.playlist_id
    WHERE t.token_id = ? AND c.workspace_id = ?
    ORDER BY c.created_at DESC
  `).all(tokenId, workspaceId);
}

function isContentInAgencyScope(db, contentId, tokenId, uploadFolderId, workspaceId) {
  if (!contentId) return false;
  if (uploadFolderId) {
    const folderIds = folderSubtree(db, uploadFolderId, workspaceId).map(f => f.id);
    if (!folderIds.length) return false;
    const ph = folderIds.map(() => '?').join(',');
    return !!db.prepare(`SELECT 1 FROM content WHERE id = ? AND workspace_id = ? AND folder_id IN (${ph})`).get(contentId, workspaceId, ...folderIds);
  }
  return !!db.prepare(`
    SELECT 1 FROM content c
    JOIN playlist_items pi ON pi.content_id = c.id
    JOIN api_token_targets t ON t.playlist_id = pi.playlist_id
    WHERE c.id = ? AND t.token_id = ? AND c.workspace_id = ?
    LIMIT 1
  `).get(contentId, tokenId, workspaceId);
}

function getAgencyReport(db, tokenId, uploadFolderId, workspaceId, { startSec, endSec } = {}) {
  const players = listDesignatedPlayers(db, tokenId, workspaceId);
  const playerIds = players.map(p => p.id);
  const scopedContent = listScopedContent(db, tokenId, uploadFolderId, workspaceId);
  const contentIds = scopedContent.map(c => c.id);

  if (!playerIds.length || !contentIds.length) {
    return { totals: { plays: 0, duration_sec: 0 }, by_content: [], by_player: [] };
  }

  const pPh = playerIds.map(() => '?').join(',');
  const cPh = contentIds.map(() => '?').join(',');
  let where = `pl.device_id IN (${pPh}) AND pl.content_id IN (${cPh}) AND (pl.workspace_id = ? OR pl.workspace_id IS NULL)`;
  const params = [...playerIds, ...contentIds, workspaceId];
  if (startSec != null) { where += ' AND pl.started_at >= ?'; params.push(startSec); }
  if (endSec != null) { where += ' AND pl.started_at <= ?'; params.push(endSec); }

  const totals = db.prepare(`
    SELECT COUNT(*) AS plays, COALESCE(SUM(pl.duration_sec), 0) AS duration_sec
    FROM play_logs pl
    WHERE ${where}
  `).get(...params);

  const byContent = db.prepare(`
    SELECT pl.content_id, COALESCE(c.filename, pl.content_name, 'Mídia') AS filename,
           COUNT(*) AS plays, COALESCE(SUM(pl.duration_sec), 0) AS duration_sec
    FROM play_logs pl
    LEFT JOIN content c ON c.id = pl.content_id
    WHERE ${where}
    GROUP BY pl.content_id
    ORDER BY plays DESC
    LIMIT 50
  `).all(...params);

  const byPlayer = db.prepare(`
    SELECT pl.device_id, d.name AS device_name,
           COUNT(*) AS plays, COALESCE(SUM(pl.duration_sec), 0) AS duration_sec
    FROM play_logs pl
    JOIN devices d ON d.id = pl.device_id
    WHERE ${where}
    GROUP BY pl.device_id
    ORDER BY plays DESC
    LIMIT 50
  `).all(...params);

  return { totals, by_content: byContent, by_player: byPlayer };
}

module.exports = {
  listDesignatedPlaylists,
  isZonedPlaylist,
  folderSubtree,
  isGovernedPlaylist,
  listDesignatedPlayers,
  listScopedContent,
  isContentInAgencyScope,
  getAgencyReport,
};
