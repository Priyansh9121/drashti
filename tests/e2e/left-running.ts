/** What LeftRunning needs to be told. */
export interface LeftRunningOptions<App, Test> {
  named: (test: Test) => string;
  say: (line: string) => void;
  stopDead: (app: App) => Promise<void>;
  waitMs?: number;
}

/** RED stand-in: as the harness is today, nothing a test left running is closed. */
export class LeftRunning<App extends { close(): Promise<void> }, Test> {
  private readonly running = new Map<App, Test>();

  constructor(private readonly options: LeftRunningOptions<App, Test>) {}

  started(app: App, test: Test): void {
    this.running.set(app, test);
  }

  closed(app: App): void {
    this.running.delete(app);
  }

  closeAll(now: Test | null): Promise<number> {
    void now;
    void this.options;
    return Promise.resolve(0);
  }
}
