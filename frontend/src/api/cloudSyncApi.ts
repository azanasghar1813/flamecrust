import { apiClient } from './client';

export interface PwaPendingItem {
  business_date: string;
  type: 'TODAY' | 'BACKFILL';
  total_sales: number;
  total_orders: number;
  daily_expenses: number;
}

export interface PwaSyncLogItem {
  id: string;
  business_date: string;
  status: 'SUCCESS' | 'FAILED';
  http_status: number | null;
  error_message: string | null;
  total_sales: number;
  total_orders: number;
  duration_ms: number;
  created_at: string;
}

export interface PwaSyncStatus {
  configured: boolean;
  targetUrl: string;
  deviceId: string;
  deviceName: string;
  inFlight: boolean;
  todayDate: string;
  lastSuccessAt: string | null;
  lastSuccessDate: string | null;
  lastAttemptAt: string | null;
  lastAttemptStatus: 'IDLE' | 'SUCCESS' | 'FAILED';
  lastError: string | null;
  pendingCount: number;
  pendingQueue: PwaPendingItem[];
  pendingOrdersCount?: number;
  syncedOrdersCount?: number;
  backfilledCount: number;
  recentLogs: PwaSyncLogItem[];
}

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error?: string;
  backfilled?: string[];
}

const unwrap = <T>(res: unknown): T => {
  const r = res as { data?: ApiEnvelope<T> } & ApiEnvelope<T>;
  if (r && typeof r === 'object' && 'data' in r && r.data && typeof r.data === 'object' && 'data' in r.data) {
    return (r.data as ApiEnvelope<T>).data;
  }
  if (r && typeof r === 'object' && 'data' in r) {
    return r.data as T;
  }
  return r as unknown as T;
};

export const cloudSyncApi = {
  getStatus: async (): Promise<PwaSyncStatus> => {
    const res = await apiClient.get('/cloud-sync/status');
    return unwrap<PwaSyncStatus>(res);
  },

  syncNow: async (): Promise<{ success: boolean; data: PwaSyncStatus }> => {
    const res = await apiClient.post('/cloud-sync/sync-now', {}, { timeout: 15000 });
    const body = (res as { data?: ApiEnvelope<PwaSyncStatus> })?.data ?? (res as unknown as ApiEnvelope<PwaSyncStatus>);
    return { success: Boolean(body?.success), data: body?.data ?? unwrap<PwaSyncStatus>(res) };
  },

  syncAll: async (): Promise<{ success: boolean; backfilled: string[]; data: PwaSyncStatus }> => {
    const res = await apiClient.post('/cloud-sync/sync-all', {}, { timeout: 60000 });
    const body = (res as { data?: ApiEnvelope<PwaSyncStatus> })?.data ?? (res as unknown as ApiEnvelope<PwaSyncStatus>);
    return {
      success: Boolean(body?.success),
      backfilled: Array.isArray(body?.backfilled) ? body.backfilled : [],
      data: body?.data ?? unwrap<PwaSyncStatus>(res)
    };
  },

  requeue30Days: async (): Promise<PwaSyncStatus> => {
    const res = await apiClient.post('/cloud-sync/requeue');
    return unwrap<PwaSyncStatus>(res);
  },

  clearQueue: async (pin: string): Promise<PwaSyncStatus> => {
    const res = await apiClient.post('/cloud-sync/clear-queue', { pin });
    return unwrap<PwaSyncStatus>(res);
  }
};
