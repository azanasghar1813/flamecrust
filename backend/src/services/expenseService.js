import { expenseRepository } from '../repositories/expenseRepository.js';
import { cloudSalesSyncService } from './cloudSalesSyncService.js';

export const expenseService = {
  createExpense: (data) => {
    if (!data.category || data.amount === undefined) {
      throw new Error('Category and amount are required');
    }
    const created = expenseRepository.create(data);
    cloudSalesSyncService.scheduleSync();
    return created;
  },

  updateExpense: (id, data) => {
    const existing = expenseRepository.findById(id);
    if (!existing) throw new Error('Expense not found');
    if (!data.category || data.amount === undefined) {
      throw new Error('Category and amount are required');
    }
    const updated = expenseRepository.update(id, data);
    cloudSalesSyncService.scheduleSync();
    return updated;
  },

  deleteExpense: (id) => {
    const existing = expenseRepository.findById(id);
    if (!existing) throw new Error('Expense not found');
    const deleted = expenseRepository.delete(id);
    cloudSalesSyncService.scheduleSync();
    return deleted;
  },

  getExpenseById: (id) => {
    const expense = expenseRepository.findById(id);
    if (!expense) throw new Error('Expense not found');
    return expense;
  },

  getAllExpenses: () => {
    return expenseRepository.findAll();
  }
};
