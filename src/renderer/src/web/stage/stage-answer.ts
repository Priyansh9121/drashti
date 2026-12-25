import { api } from '../device';
import { onListsChanged, onOnline } from '../feed';
import { ReadAgain } from '../read-again';

/** What Drashti tells a stage display beside the show: its group, how the time is written, and the hall's picture. */
interface StageAnswer {
  groupId: string | null;
  clock: unknown;
  hall?: unknown;
}

/** Read at each connection and as the screens change, and again when a read failed; returns a way to stop. */
export function followStage(heard: (answer: StageAnswer) => void): () => void {
  const again = new ReadAgain();
  const read = () => {
    void api<StageAnswer>('/api/v1/stage').then((r) => {
      again.after(r, read);
      if (r.ok) heard(r);
    });
  };
  const leave = [
    onOnline(read),
    onListsChanged((what) => {
      if (what === 'screens') read();
    }),
  ];
  return () => {
    again.stop();
    for (const off of leave) off();
  };
}
