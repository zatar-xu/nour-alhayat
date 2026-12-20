export type BusId = string;
export type BusRoute = {from: BusId; to: BusId; gain: number; preFader: boolean; enabled: boolean};

export function validateRouting(routes: BusRoute[]): {valid: boolean; reason?: string} {
  const adjacency = new Map<BusId, BusId[]>();
  for (const route of routes) {
    if (!route.enabled) continue;
    if (!Number.isFinite(route.gain) || route.gain < 0 || route.gain > 4) return {valid: false, reason: 'Invalid route gain'};
    if (route.from === route.to) return {valid: false, reason: 'A bus cannot route to itself'};
    const next = adjacency.get(route.from) ?? [];
    next.push(route.to);
    adjacency.set(route.from, next);
  }
  const visiting = new Set<BusId>();
  const visited = new Set<BusId>();
  const visit = (node: BusId): boolean => {
    if (visiting.has(node)) return false;
    if (visited.has(node)) return true;
    visiting.add(node);
    for (const next of adjacency.get(node) ?? []) if (!visit(next)) return false;
    visiting.delete(node);
    visited.add(node);
    return true;
  };
  for (const node of adjacency.keys()) if (!visit(node)) return {valid: false, reason: 'Routing loop detected'};
  return {valid: true};
}

export function applyRouteGain(value: number, route: BusRoute): number {
  if (!route.enabled || !Number.isFinite(value)) return 0;
  return value * Math.max(0, Math.min(4, route.gain));
}
