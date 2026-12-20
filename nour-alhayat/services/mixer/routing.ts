export type BusId = string;
export type BusRoute = {from: BusId; to: BusId; gain: number; preFader: boolean; enabled: boolean};
export type BusDefinition = {id: BusId; name: string; kind: 'input' | 'aux' | 'subgroup' | 'fx' | 'master'; channels: 1 | 2};
export type RoutingGraph = {buses: BusDefinition[]; routes: BusRoute[]};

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

/** Deterministic routing graph used by the native mixer adapter and UI. */
export function validateRoutingGraph(graph: RoutingGraph): {valid: boolean; reason?: string} {
  const ids = new Set<string>();
  for (const bus of graph.buses) {
    if (!bus.id || ids.has(bus.id) || !Number.isInteger(bus.channels) || (bus.channels !== 1 && bus.channels !== 2))
      return {valid: false, reason: 'Invalid or duplicate bus definition'};
    ids.add(bus.id);
  }
  if (!graph.buses.some((bus) => bus.kind === 'master')) return {valid: false, reason: 'Master bus is required'};
  if (graph.routes.some((route) => !ids.has(route.from) || !ids.has(route.to))) return {valid: false, reason: 'Route references an unknown bus'};
  return validateRouting(graph.routes);
}

export function topologicalRoutingOrder(graph: RoutingGraph): BusId[] {
  const validation = validateRoutingGraph(graph);
  if (!validation.valid) throw new Error(validation.reason ?? 'Invalid routing graph');
  const incoming = new Map<BusId, number>(graph.buses.map((bus) => [bus.id, 0]));
  const outgoing = new Map<BusId, BusId[]>();
  for (const route of graph.routes) if (route.enabled) {
    incoming.set(route.to, (incoming.get(route.to) ?? 0) + 1);
    outgoing.set(route.from, [...(outgoing.get(route.from) ?? []), route.to]);
  }
  const queue = graph.buses.filter((bus) => incoming.get(bus.id) === 0).map((bus) => bus.id);
  const order: BusId[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of outgoing.get(id) ?? []) {
      const count = (incoming.get(next) ?? 1) - 1;
      incoming.set(next, count);
      if (count === 0) queue.push(next);
    }
  }
  if (order.length !== graph.buses.length) throw new Error('Routing loop detected');
  return order;
}

export function defaultRoutingGraph(): RoutingGraph {
  return {
    buses: [
      {id: 'input', name: 'Input', kind: 'input', channels: 2},
      {id: 'fx', name: 'FX Return', kind: 'fx', channels: 2},
      {id: 'master', name: 'Master', kind: 'master', channels: 2},
    ],
    routes: [
      {from: 'input', to: 'master', gain: 1, preFader: false, enabled: true},
      {from: 'fx', to: 'master', gain: 1, preFader: false, enabled: true},
    ],
  };
}
