import type { RemoteHandlers } from '../interfaces/RemoteHandlers';
export declare class RemoteCommandRouter {
    private emit;
    private registration;
    private commands;
    private presses;
    private nextId;
    private epoch;
    constructor(emit: (request: Record<string, unknown>) => void);
    setActive(active: boolean): void;
    setRegistration(registration: string, commands: string[]): void;
    route(command: keyof RemoteHandlers, arguments_: Record<string, number>, action: () => void): boolean;
    accept(id: string, registration: string, accept: boolean): boolean;
    performDefault(id: string): void;
    consume(id: string): void;
    private isCurrent;
    private runDefault;
}
//# sourceMappingURL=RemoteCommandRouter.d.ts.map