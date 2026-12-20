import {addAutomationPoint, evaluateAutomation, normalizeAutomationPoints, removeAutomationPoint, updateAutomationPoint, type AutomationLane} from './automation';

const lane: AutomationLane = {parameter: 'master', enabled: true, points: [{timeMs: 1000, value: 0.2}, {timeMs: 0, value: 0.8}]};
const normalized = normalizeAutomationPoints(lane.points);
if (normalized[0].timeMs !== 0 || normalized[1].timeMs !== 1000) throw new Error('automation points are not ordered');
if (evaluateAutomation({...lane, points: normalized}, 500, 0) !== 0.5) throw new Error('automation interpolation failed');
const updated = updateAutomationPoint({...lane, points: normalized}, 0, {value: 0.6, timeMs: 500});
if (updated.points.length !== 2 || updated.points[0].timeMs !== 500) throw new Error('automation point update failed');
const added = addAutomationPoint(updated);
if (added.points.length !== 3 || added.points[2].timeMs !== 2000) throw new Error('automation point add failed');
const removed = removeAutomationPoint(added, 1);
if (removed.points.length !== 2) throw new Error('automation point remove failed');
