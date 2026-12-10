import { describe, it, expect, vi } from 'vitest';
import { retryNetwork } from './networkRetry';

const networkError = () => {
  const error = new Error('Network Error');
  error.request = {};
  return error;
};

describe('retryNetwork', () => {
  it('zwraca wynik pierwszej udanej próby bez czekania', async () => {
    const task = vi.fn().mockResolvedValue('ok');
    await expect(retryNetwork(task, { delays: [1] })).resolves.toBe('ok');
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('ponawia po błędzie sieci i zwraca wynik kolejnej próby', async () => {
    const task = vi
      .fn()
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce('ok');
    await expect(retryNetwork(task, { delays: [1, 1] })).resolves.toBe('ok');
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('nie ponawia odpowiedzi serwera (4xx/5xx)', async () => {
    const error = new Error('Bad request');
    error.response = { status: 400 };
    const task = vi.fn().mockRejectedValue(error);
    await expect(retryNetwork(task, { delays: [1, 1] })).rejects.toBe(error);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('rzuca ostatni błąd po wyczerpaniu prób', async () => {
    const task = vi.fn().mockRejectedValue(networkError());
    await expect(retryNetwork(task, { delays: [1, 1] })).rejects.toThrow('Network Error');
    expect(task).toHaveBeenCalledTimes(3);
  });
});
