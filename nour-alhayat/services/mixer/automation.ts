import AsyncStorage from '@react-native-async-storage/async-storage';

export type AutomationPoint = {timeMs: number; value: number};
export type AutomationLane = {parameter: string; points: AutomationPoint[]; enabled: boolean};
const KEY = '@nour/mixer-automation-v1';

function normalize(points: AutomationPoint[]): AutomationPoint[] {
  return points.filter((point) => Number.isFinite(point.timeMs) && Number.isFinite(point.value) && point.timeMs >= 0)
    .sort((a, b) => a.timeMs - b.timeMs);
}

export function evaluateAutomation(lane: AutomationLane, timeMs: number, fallback: number): number {
  if (!lane.enabled || !lane.points.length || !Number.isFinite(timeMs)) return fallback;
  const points = normalize(lane.points);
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
    const raw = await AsyncStorage.getItem(KEY);
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

export async function saveAutomation(lanes: AutomationLane[]): Promise<void> {
  const safe = lanes.map((lane) => ({...lane, points: normalize(lane.points)}));
  await AsyncStorage.setItem(KEY, JSON.stringify(safe));
}
