import { apiClient } from './client';

export interface ExpenseRecord {
  id: string;
  category: string;
  amount: number;
  description: string | null;
  recorded_by: string | null;
  recorded_by_name?: string;
  expense_date: string;
  created_at?: string;
  updated_at?: string;
}

export interface ExpenseInput {
  category: string;
  amount: number;
  description?: string | null;
  expense_date?: string | null;
}

export const expenseApi = {
  getAll: async (): Promise<ExpenseRecord[]> => {
    const res = await apiClient.get<ExpenseRecord[]>('/expenses');
    if (Array.isArray(res)) return res;
    if (Array.isArray((res as any)?.data)) return (res as any).data;
    return [];
  },

  create: async (payload: ExpenseInput): Promise<ExpenseRecord> => {
    const res = await apiClient.post<ExpenseRecord>('/expenses', payload);
    return ((res as any)?.id ? res : (res as any)?.data) as ExpenseRecord;
  },

  update: async (id: string, payload: ExpenseInput): Promise<ExpenseRecord> => {
    const res = await apiClient.put<ExpenseRecord>(`/expenses/${id}`, payload);
    return ((res as any)?.id ? res : (res as any)?.data) as ExpenseRecord;
  },

  delete: async (id: string) => {
    await apiClient.delete(`/expenses/${id}`);
  }
};
