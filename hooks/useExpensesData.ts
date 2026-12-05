import { useState } from 'react';
import { Expense, Currency } from '../types';
import { addTripItem, updateTripField } from '../services/tripService';
import { formatTripErrorMessage } from '../src/utils/tripLimits';

export const useExpensesData = (
  currentTripId: string,
  onError?: (message: string) => void
) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);

  const handleAddExpense = (newExpense: Omit<Expense, 'id'>) => {
    addTripItem(currentTripId, 'expenses', { ...newExpense, id: Date.now() }).catch((err) => {
      console.error('Failed to add expense:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleUpdateExpense = (updated: Expense) => {
    updateTripField(currentTripId, 'expenses', expenses.map(e => e.id === updated.id ? updated : e)).catch((err) => {
      console.error('Failed to update expense:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleDeleteExpense = (id: number) => {
    updateTripField(currentTripId, 'expenses', expenses.filter(e => e.id !== id)).catch((err) => {
      console.error('Failed to delete expense:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const addCurrency = (c: Currency) => {
    updateTripField(currentTripId, 'currencies', [...currencies, c]).catch((err) => {
      console.error('Failed to add currency:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const removeCurrency = (code: string) => {
    updateTripField(currentTripId, 'currencies', currencies.filter(c => c.code !== code)).catch((err) => {
      console.error('Failed to remove currency:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  return {
    expenses,
    setExpenses,
    currencies,
    setCurrencies,
    handleAddExpense,
    handleUpdateExpense,
    handleDeleteExpense,
    addCurrency,
    removeCurrency
  };
};
