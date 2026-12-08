import { useState } from 'react';
import { Expense, Currency, TripLimits } from '../types';
import { addTripItem, updateTripField } from '../services/tripService';
import { formatTripErrorMessage, isTripReadOnly, TRIP_READONLY_NOTICE } from '../src/utils/tripLimits';
import { randomId } from '../utils/secureRandom';

export const useExpensesData = (
  currentTripId: string,
  onError?: (message: string) => void,
  tripLimits?: TripLimits | null
) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);

  const ensureEditable = (): boolean => {
    if (isTripReadOnly({ limits: tripLimits })) {
      onError?.(TRIP_READONLY_NOTICE);
      return false;
    }
    return true;
  };

  const handleAddExpense = (newExpense: Omit<Expense, 'id'>) => {
    if (!ensureEditable()) return;
    addTripItem(currentTripId, 'expenses', { ...newExpense, id: randomId() }).catch((err) => {
      console.error('Failed to add expense:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleUpdateExpense = (updated: Expense) => {
    if (!ensureEditable()) return;
    updateTripField(currentTripId, 'expenses', expenses.map(e => String(e.id) === String(updated.id) ? updated : e)).catch((err) => {
      console.error('Failed to update expense:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const handleDeleteExpense = (id: string | number) => {
    if (!ensureEditable()) return;
    updateTripField(currentTripId, 'expenses', expenses.filter(e => String(e.id) !== String(id))).catch((err) => {
      console.error('Failed to delete expense:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const addCurrency = (c: Currency) => {
    if (!ensureEditable()) return;
    updateTripField(currentTripId, 'currencies', [...currencies, c]).catch((err) => {
      console.error('Failed to add currency:', err);
      onError?.(formatTripErrorMessage(err));
    });
  };

  const removeCurrency = (code: string) => {
    if (!ensureEditable()) return;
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
