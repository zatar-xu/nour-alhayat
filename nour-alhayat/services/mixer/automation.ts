export type AutomationPoint = {timeMs: number; value: number};
export const AUTOMATION_VERSION = 1 as const;
export type AutomationLane = {parameter: string; points: AutomationPoint[]; enabled: boolean};
export type StoredAutomation = {version: typeof AUTOMATION_VERSION; lanes: AutomationLane[]};
const KEY = '@nour/mixer-automation-v1';

export function normalizeAutomationPoints(points: AutomationPoint[]): AutomationPoint[] {
  return points
    .filter((point) => Number.isFinite(point.timeMs) && Number.isFinite(point.value) && point.timeMs >= 0)
    .map((point) => ({timeMs: Math.round(point.timeMs), value: Math.max(0, Math.min(1, point.value))}))
    .sort((a, b) => a.timeMs - b.timeMs);
}

export function updateAutomationPoint(lane: AutomationLane, index: number, patch: Partial<AutomationPoint>): AutomationLane {
  if (!lane.points[index]) return lane;
  const points = lane.points.map((point, pointIndex) => pointIndex === index
    ? {timeMs: patch.timeMs ?? point.timeMs, value: patch.value ?? point.value}
    : point);
  return {...lane, points: normalizeAutomationPoints(points)};
}

export function addAutomationPoint(lane: AutomationLane): AutomationLane {
  const points = normalizeAutomationPoints(lane.points);
  const last = points[points.length - 1];
  const timeMs = last ? last.timeMs + 1000 : 0;
  const value = last?.value ?? 0.85;
  return {...lane, points: normalizeAutomationPoints([...points, {timeMs, value}])};
}

export function removeAutomationPoint(lane: AutomationLane, index: number): AutomationLane {
  if (lane.points.length <= 1) return lane;
  return {...lane, points: lane.points.filter((_, pointIndex) => pointIndex !== index)};
}

export function evaluateAutomation(lane: AutomationLane, timeMs: number, fallback: number): number {
  if (!lane.enabled || !lane.points.length || !Number.isFinite(timeMs)) return fallback;
  const points = normalizeAutomationPoints(lane.points);
  if (!points.length || timeMs <= points[0].timeMs) return points[0].value;
  const last = points[points.length - 1];
  if (timeMs >= last.timeMs) return last.value;
  for (let index = 1; index < points.length; index += 1) {
    const right = points[index];
    const left = points[index - 1];
    if (timeMs <= right.timeMs) {
      const span = right.timeMs - left.timeMs;
      const ratio = span > 0 ? (timeMs - left.timeMs) / span : 1;
      return left.value + (right.value - left.value) * ratio;
    }
  }
  return fallback;
}

export async function loadAutomation(): Promise<AutomationLane[]> {
  try {
    const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
    const raw = await AsyncStorage.getItem(KEY);
    const value: unknown = raw ? JSON.parse(raw) : null;
    // Read the pre-versioned array once, then callers persist the versioned envelope.
    const lanes = Array.isArray(value) ? value : (isStoredAutomation(value) ? value.lanes : []);
    return lanes.filter(isAutomationLane).map((lane) => ({...lane, points: normalizeAutomationPoints(lane.points)}));
  } catch { return []; }
}

export async function saveAutomation(lanes: AutomationLane[]): Promise<void> {
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  const safe: StoredAutomation = {version: AUTOMATION_VERSION, lanes: lanes.filter(isAutomationLane).map((lane) => ({...lane, points: normalizeAutomationPoints(lane.points)}))};
  await AsyncStorage.setItem(KEY, JSON.stringify(safe));
}

function isAutomationLane(value: unknown): value is AutomationLane {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const lane = value as Record<string, unknown>;
  return typeof lane.parameter === 'string' && typeof lane.enabled === 'boolean' && Array.isArray(lane.points)
    && lane.points.every((point) => Boolean(point) && typeof point === 'object' && Number.isFinite((point as AutomationPoint).timeMs) && Number.isFinite((point as AutomationPoint).value));
}

function isStoredAutomation(value: unknown): value is StoredAutomation {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && (value as StoredAutomation).version === AUTOMATION_VERSION && Array.isArray((value as StoredAutomation).lanes);
}
