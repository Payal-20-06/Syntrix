import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Singleton Upstash Redis client (server-side only).
 * Automatically reads `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`
 * from process.env (or `KV_REST_API_URL` / `KV_REST_API_TOKEN` on Vercel).
 *
 * NOTE: Never import this module inside `"use client"` components; REST tokens
 * must stay server-side.
 */
let _redis: Redis | null = null;
let _ratelimit: Ratelimit | null = null;

export function getRedis(): Redis {
  if (!_redis) {
    _redis = Redis.fromEnv();
  }
  return _redis;
}

/**
 * Convenience singleton export for server routes, Server Actions, and middleware.
 * Lazily constructed only when env vars exist so static builds never crash if
 * credentials are omitted during CI builds.
 */
export const redis: Redis | null =
  typeof process !== "undefined" &&
  Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
    ? Redis.fromEnv()
    : null;

/**
 * Sliding-window rate limiter backed by Upstash Redis (20 requests / 60s per identifier).
 * Uses an in-process ephemeral cache to minimize Redis commands on burst traffic.
 */
export function getRateLimiter(): Ratelimit {
  if (!_ratelimit) {
    _ratelimit = new Ratelimit({
      redis: getRedis(),
      limiter: Ratelimit.slidingWindow(20, "60 s"),
      analytics: true,
      ephemeralCache: new Map(),
      prefix: "syntrix:rl",
    });
  }
  return _ratelimit;
}
