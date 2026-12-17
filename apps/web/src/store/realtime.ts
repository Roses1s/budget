import { create } from 'zustand';

export type RealtimeStatus = 'connecting' | 'connected' | 'offline';

interface RealtimeState {
  status: RealtimeStatus;
  partnerOnline: boolean;
  partnerMatchKey: string | null;
  setStatus: (status: RealtimeStatus) => void;
  setPartnerPresence: (online: boolean, matchKey: string | null) => void;
  reset: () => void;
}

export const useRealtimeStore = create<RealtimeState>((set) => ({
  status: 'offline',
  partnerOnline: false,
  partnerMatchKey: null,
  setStatus: (status) => set({ status }),
  setPartnerPresence: (partnerOnline, partnerMatchKey) => set({ partnerOnline, partnerMatchKey }),
  reset: () => set({ status: 'offline', partnerOnline: false, partnerMatchKey: null }),
}));
