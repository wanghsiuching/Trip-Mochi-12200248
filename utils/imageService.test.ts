import { describe, it, expect } from 'vitest';
import {
  MAX_DOCUMENT_IMAGE_CHARS,
  applyImageCapacityGuard,
  calculateImageBudget,
} from './imageService';

describe('imageService', () => {
  it('computes safe per-image budgets below Firestore 1MB limit', () => {
    const single = calculateImageBudget(1);
    const many = calculateImageBudget(10);
    expect(single.maxChars).toBe(280000);
    expect((many.maxChars ?? 0) * 10).toBeLessThanOrEqual(650000);
    expect(MAX_DOCUMENT_IMAGE_CHARS).toBeLessThan(1_048_576);
  });

  it('notifies when item photo count reaches the maximum', async () => {
    const existing = Array.from({ length: 10 }, (_, i) => `data:image/webp;base64,img${i}`);
    const res = await applyImageCapacityGuard(existing, [], {
      maxCount: 10,
      overshotCount: 1,
    });
    expect(res.limitReached).toBe(true);
    expect(res.notice).toContain('這個項目照片已達上限');
    expect(res.images).toHaveLength(10);
  });

  it('notifies when oversized photos are automatically shrunk to fit budget', async () => {
    const bigExisting = ['data:image/webp;base64,' + 'A'.repeat(400000)];
    const bigNew = ['data:image/webp;base64,' + 'B'.repeat(400000)];
    const res = await applyImageCapacityGuard(bigExisting, bigNew, {
      maxCount: 10,
      maxTotalChars: 680000,
      balancer: async (imgs) => imgs.map(() => 'data:image/webp;base64,' + 'C'.repeat(200000)),
    });
    expect(res.limitReached).toBe(false);
    expect(res.autoShrunk).toBe(true);
    expect(res.notice).toContain('照片太大，已自動縮小');
    expect(res.images).toHaveLength(2);
  });

  it('trims excess new images and warns when document capacity cannot fit all photos', async () => {
    const existing = ['data:image/webp;base64,' + 'A'.repeat(500000)];
    const extra = ['data:image/webp;base64,' + 'B'.repeat(300000)];
    const res = await applyImageCapacityGuard(existing, extra, {
      maxCount: 10,
      maxTotalChars: 680000,
      balancer: async (imgs) => imgs,
    });
    expect(res.limitReached).toBe(true);
    expect(res.notice).toContain('這個項目照片已達上限');
    expect(res.images).toHaveLength(1);
  });
});
