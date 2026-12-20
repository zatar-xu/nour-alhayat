import type { RemoteHandlers } from '../interfaces/RemoteHandlers';

type Press = {
  registration: string;
  epoch: symbol;
  expiresAt: number;
  claimed: boolean;
  action: () => void;
};

export class RemoteCommandRouter {
  private registration = '';
  private commands = new Set<string>();
  private presses = new Map<string, Press>();
  private nextId = 0;
  private epoch: symbol | null = null;

  constructor(private emit: (request: Record<string, unknown>) => void) {}

  setActive(active: boolean): void {
    this.epoch = active ? Symbol() : null;
    this.presses.clear();
  }

  setRegistration(registration: string, commands: string[]): void {
    if (
      registration === this.registration &&
      commands.length === this.commands.size &&
      commands.every((command) => this.commands.has(command))
    )
      return;
    const pending = [...this.presses.values()].filter(
      (press) => !press.claimed
    );
    this.presses.clear();
    this.registration = registration;
    this.commands = new Set(commands);
    pending.forEach((press) => this.runDefault(press));
  }

  route(
    command: keyof RemoteHandlers,
    arguments_: Record<string, number>,
    action: () => void
  ): boolean {
    const epoch = this.epoch;
    if (!epoch || !this.commands.has(command)) return false;
    const now = performance.now();
    for (const [id, press] of this.presses) {
      if (now >= press.expiresAt) this.presses.delete(id);
    }
    if (this.presses.size >= 32) {
      action();
      return true;
    }
    const id = String(++this.nextId);
    this.presses.set(id, {
      registration: this.registration,
      epoch,
      expiresAt: now + 5000,
      claimed: false,
      action,
    });
    this.emit({ id, registration: this.registration, command, ...arguments_ });
    return true;
  }

  accept(id: string, registration: string, accept: boolean): boolean {
    const press = this.presses.get(id);
    if (!press || press.registration !== registration || press.claimed)
      return false;
    if (!this.isCurrent(press)) {
      this.presses.delete(id);
      return false;
    }
    if (accept) {
      press.claimed = true;
      return true;
    }
    this.presses.delete(id);
    this.runDefault(press);
    return false;
  }

  performDefault(id: string): void {
    const press = this.presses.get(id);
    if (!press?.claimed) return;
    this.presses.delete(id);
    this.runDefault(press);
  }

  consume(id: string): void {
    if (this.presses.get(id)?.claimed) this.presses.delete(id);
  }

  private isCurrent(press: Press): boolean {
    return press.epoch === this.epoch && performance.now() < press.expiresAt;
  }

  private runDefault(press: Press): void {
    if (this.isCurrent(press)) press.action();
  }
}
