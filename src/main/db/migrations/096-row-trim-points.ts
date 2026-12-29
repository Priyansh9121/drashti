/**
 * Migration 96: a playlist video's own start and end (alpha.33), in the original's time, on its row. The row plays its
 * original between them; before, each trim made a new video. Both empty: the row plays as its video does everywhere.
 */
export const up = `
ALTER TABLE playlist_items ADD COLUMN trim_start_ms INTEGER;
ALTER TABLE playlist_items ADD COLUMN trim_end_ms INTEGER;
`;
