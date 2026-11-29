import { describe, expect, it, vi } from 'vitest';
import {
  purgeCacheTags,
  purgeEntireCache,
  purgeProductCache,
  purgeStockProductCache,
  type CachePurger,
} from './purge';

const result = (success: boolean): CachePurgeResult => ({
  success,
  errors: success ? [] : [{ code: 429, message: 'rate limited' }],
});

describe('Workers cache purge', () => {
  it('purges normalized tags once on success', async () => {
    const purge = vi.fn(async () => result(true));
    await purgeCacheTags(['shell', 'catalog', 'shell'], { purge });
    expect(purge).toHaveBeenCalledOnce();
    expect(purge).toHaveBeenCalledWith({ tags: ['catalog', 'shell'] });
  });

  it('falls back to purge-everything after a rejected tag purge', async () => {
    const purge = vi
      .fn<CachePurger['purge']>()
      .mockResolvedValueOnce(result(false))
      .mockResolvedValueOnce(result(true));
    await purgeCacheTags(['catalog'], { purge });
    expect(purge.mock.calls).toEqual([
      [{ tags: ['catalog'] }],
      [{ purgeEverything: true }],
    ]);
  });

  it('logs both failures without rejecting an already committed write', async () => {
    const purge = vi.fn(async () => result(false));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(purgeCacheTags(['catalog'], { purge })).resolves.toBeUndefined();
      expect(purge).toHaveBeenCalledTimes(2);
      expect(log).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it('skips content and stock purges when the runtime does not expose purge', async () => {
    const unavailable = {} as CachePurger;
    await expect(purgeCacheTags(['catalog'], unavailable)).resolves.toBeUndefined();
    await expect(purgeStockProductCache(['prod_a'], unavailable)).resolves.toBeUndefined();
  });

  it('logs thrown purge errors without rejecting an already committed write', async () => {
    const purge = vi.fn(async () => { throw new Error('runtime unavailable'); });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await expect(purgeCacheTags(['catalog'], { purge })).resolves.toBeUndefined();
      expect(purge).toHaveBeenCalledTimes(2);
      expect(log).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });

  it('still rejects an explicit deployment purge when the API is unavailable', async () => {
    await expect(purgeEntireCache({} as CachePurger)).rejects.toThrow('could not be purged');
  });

  it('purges only the affected product tags', async () => {
    const purge = vi.fn(async () => result(true));
    await purgeProductCache(['prod_z', 'prod_a', 'prod_z'], { purge });
    expect(purge).toHaveBeenCalledWith({ tags: ['product:prod_a', 'product:prod_z'] });
  });

  it('purges the complete entrypoint cache for a deployment', async () => {
    const purge = vi.fn(async () => result(true));
    await purgeEntireCache({ purge });
    expect(purge).toHaveBeenCalledOnce();
    expect(purge).toHaveBeenCalledWith({ purgeEverything: true });
  });

  it('fails a deployment purge when Cloudflare rejects it', async () => {
    const purge = vi.fn(async () => result(false));
    await expect(purgeEntireCache({ purge })).rejects.toThrow('could not be purged');
    expect(purge).toHaveBeenCalledOnce();
  });

  it('does not turn a rate-limited stock transition into purge-everything', async () => {
    const purge = vi.fn(async () => result(false));
    await expect(purgeStockProductCache(['prod_a'], { purge })).resolves.toBeUndefined();
    expect(purge).toHaveBeenCalledOnce();
    expect(purge).toHaveBeenCalledWith({ tags: ['product:prod_a'] });
  });
});
