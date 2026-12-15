import { create } from 'zustand';

export type RealtimeStatus = 'connecting' | 'connected' | 'offline';

interface RealtimeState {
  status: RealtimeStatus;
  partnerOnline: boolean;
  setStatus: (status: RealtimeStatus) => void;
  setPartnerOnline: (online: boolean) => void;
  reset: () => void;
}

export const useRealtimeStore = create<RealtimeState>((set) => ({
  status: 'offline',
  partnerOnline: false,
  setStatus: (status) => set({ status }),
  setPartnerOnline: (partnerOnline) => set({ partnerOnline }),
  reset: () => set({ status: 'offline', partnerOnline: false }),
}));
