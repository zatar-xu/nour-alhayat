import {defaultRoutingGraph, topologicalRoutingOrder, validateRoutingGraph} from './routing';

const graph = defaultRoutingGraph();
if (!validateRoutingGraph(graph).valid) throw new Error('default routing graph is invalid');
if (topologicalRoutingOrder(graph).at(-1) !== 'master') throw new Error('master is not last in routing order');
if (validateRoutingGraph({...graph, routes: [...graph.routes, {from: 'master', to: 'input', gain: 1, preFader: false, enabled: true}]}).valid)
  throw new Error('routing graph cycle was accepted');
