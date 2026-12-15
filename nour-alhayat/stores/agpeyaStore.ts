import { create } from 'zustand';
import { AgpeyaHourId } from '@/types/agpeya';

type AgpeyaState = {
  lastOpenedHour: AgpeyaHourId | null;
  setLastOpenedHour: (id: AgpeyaHourId) => void;
  cachedHours: AgpeyaHourId[];
  setCachedHours: (ids: AgpeyaHourId[]) => void;
};

export const useAgpeyaStore = create<AgpeyaState>((set) => ({
  lastOpenedHour: null,
  setLastOpenedHour: (id) => set({ lastOpenedHour: id }),
  cachedHours: [],
  setCachedHours: (ids) => set({ cachedHours: ids }),
}));
