/**
 * Migration 95: announcements from phones taken out (the owner's successor scope after alpha.25: "remove pair a
 * announcement device", "remove make a poster link", the whole announcements feature).
 *
 * The queue's records go (migration 19's table, with its index), and so does every device that could only send them:
 * each Announcements phone and the poster link (migration 18's `kind = 'announcements'` and `poster = 1` rows), so no
 * token of theirs is let in again. Remote and Stage devices stay paired. `network_devices` keeps its shape (its CHECK
 * still names the old kind and the `poster` column stays, always 0): rebuilding a table that others refer to would
 * gain nothing, and Drashti reads only Remote and Stage rows (devices.ts). A message template a library made for
 * announcements stays: it is an ordinary template now.
 */
export const up = `
DROP INDEX IF EXISTS announcements_by_status;
DROP TABLE IF EXISTS announcements;
DELETE FROM network_devices WHERE kind = 'announcements' OR poster <> 0;
`;
