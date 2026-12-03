/*
 * RED scaffolding (sec27c S2b): the names the rows ask for, with no behaviour yet. Nothing calls them.
 */

export function awayFrom(_place: string, _folder: string, _platform: NodeJS.Platform = process.platform): boolean {
  return false;
}

export async function leadsAway(_path: string, _folder: string): Promise<boolean> {
  return Promise.resolve(false);
}
