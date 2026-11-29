import { createHash } from 'crypto';
import type { GoogleGenAI } from '@google/genai';

const DEFAULT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class TtlLruCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = MAX_CACHE_ENTRIES, ttlMs = DEFAULT_CACHE_TTL_MS) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    // Refresh recency for LRU
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (typeof oldestKey === 'string') {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  clear(): void {
    this.store.clear();
  }
}

export const forgeRunCache = new TtlLruCache<{
  rawOutput: string;
  tokenCount: number;
  modelUsed: string;
}>();

export const forgeJudgeCache = new TtlLruCache<{
  rubricScores: Array<{
    id: string;
    score0to1: number;
    evidenceQuote: string;
    confidence: 'high' | 'medium' | 'low' | 'uncertain';
    explanation: string;
  }>;
  techniquesDetected: string[];
  manipulationAttempt: boolean;
  modelUsed: string;
}>();

export function buildCacheKey(parts: string[]): string {
  const hash = createHash('sha256');
  for (const part of parts) {
    hash.update(part);
    hash.update('\u0000');
  }
  return hash.digest('hex');
}

// ---------------- SLIDING-WINDOW RATE LIMITER ----------------

interface RateLimitBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateLimitBucket>();
const MAX_TRACKED_CLIENTS = 2000;

export function checkRateLimit(
  clientKey: string,
  maxRequests = 40,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  let bucket = rateBuckets.get(clientKey);
  if (!bucket) {
    if (rateBuckets.size >= MAX_TRACKED_CLIENTS) {
      const oldest = rateBuckets.keys().next().value;
      if (typeof oldest === 'string') {
        rateBuckets.delete(oldest);
      }
    }
    bucket = { timestamps: [] };
    rateBuckets.set(clientKey, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
  if (bucket.timestamps.length >= maxRequests) {
    const earliest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((earliest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  bucket.timestamps.push(now);
  return { allowed: true, retryAfterSec: 0 };
}

// ---------------- TOKEN COUNTING ----------------

export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  // ~1.3 tokens per word / ~4 chars per token hybrid heuristic
  const words = trimmed.split(/\s+/).length;
  const charEstimate = Math.ceil(trimmed.length / 4);
  const wordEstimate = Math.ceil(words * 1.3);
  return Math.max(1, Math.round((charEstimate + wordEstimate) / 2));
}

export async function countTokensForText(
  ai: GoogleGenAI | null,
  model: string,
  text: string
): Promise<number> {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  if (!ai) {
    return estimateTokenCount(trimmed);
  }
  try {
    const res = await ai.models.countTokens({
      model,
      contents: trimmed,
    });
    if (typeof res.totalTokens === 'number' && Number.isFinite(res.totalTokens)) {
      return res.totalTokens;
    }
  } catch {
    // Fallback cleanly to deterministic estimate if countTokens hits transient error
  }
  return estimateTokenCount(trimmed);
}
