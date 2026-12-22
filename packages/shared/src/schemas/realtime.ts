export type SyncEntity =
  | 'accounts'
  | 'categories'
  | 'transactions'
  | 'overview'
  | 'budgets'
  | 'goals'
  | 'analytics'
  | 'profile'
  | 'games'
  | 'together'
  | 'challenges'
  | 'purchases'
  | 'recurring';

export type WsServerMessage =
  | {
      type: 'connected';
      userId: string;
      partnerOnline: boolean;
      partnerMatchKey?: string | null;
      serverTime: number;
    }
  | {
      type: 'presence';
      partnerOnline: boolean;
      partnerMatchKey?: string | null;
    }
  | {
      type: 'sync';
      entities: SyncEntity[];
      actorId: string;
      ts: number;
    }
  | {
      type: 'pong';
      ts: number;
    };

export type WsClientMessage =
  | {
      type: 'ping';
      ts?: number;
    }
  | {
      type: 'visibility';
      visible: boolean;
    }
  | {
      type: 'view';
      matchKey: string | null;
    };
