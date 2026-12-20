"use strict";

Object.defineProperty(exports, "__esModule", {
  value: true
});
exports.RemoteCommandRouter = void 0;
class RemoteCommandRouter {
  registration = '';
  commands = new Set();
  presses = new Map();
  nextId = 0;
  epoch = null;
  constructor(emit) {
    this.emit = emit;
  }
  setActive(active) {
    this.epoch = active ? Symbol() : null;
    this.presses.clear();
  }
  setRegistration(registration, commands) {
    if (registration === this.registration && commands.length === this.commands.size && commands.every(command => this.commands.has(command))) return;
    const pending = [...this.presses.values()].filter(press => !press.claimed);
    this.presses.clear();
    this.registration = registration;
    this.commands = new Set(commands);
    pending.forEach(press => this.runDefault(press));
  }
  route(command, arguments_, action) {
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
      action
    });
    this.emit({
      id,
      registration: this.registration,
      command,
      ...arguments_
    });
    return true;
  }
  accept(id, registration, accept) {
    const press = this.presses.get(id);
    if (!press || press.registration !== registration || press.claimed) return false;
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
  performDefault(id) {
    const press = this.presses.get(id);
    if (!press?.claimed) return;
    this.presses.delete(id);
    this.runDefault(press);
  }
  consume(id) {
    if (this.presses.get(id)?.claimed) this.presses.delete(id);
  }
  isCurrent(press) {
    return press.epoch === this.epoch && performance.now() < press.expiresAt;
  }
  runDefault(press) {
    if (this.isCurrent(press)) press.action();
  }
}
exports.RemoteCommandRouter = RemoteCommandRouter;
//# sourceMappingURL=RemoteCommandRouter.js.map