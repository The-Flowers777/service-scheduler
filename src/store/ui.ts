import { create } from 'zustand';

export type SortMode = 'time' | 'route';

interface UIState {
  sortMode: SortMode;
  setSortMode: (mode: SortMode) => void;
}

export const useUIStore = create<UIState>((set) => ({
  sortMode: 'time',
  setSortMode: (sortMode) => set({ sortMode }),
}));
