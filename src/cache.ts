
import Redis from 'ioredis'
const url = process.env.REDIS_URL
let redis: any = null
if (url && url.trim() !== '') redis = new Redis(url)
const mem = new Map<string, { value: string, ttl: number }>()
export async function cacheGet(key: string) {
  if (redis) return (await redis.get(key)) ?? null
  const now = Date.now()
  const item = mem.get(key)
  if (!item) return null
  if (item.ttl && item.ttl < now) { mem.delete(key); return null }
  return item.value
}
export async function cacheSet(key: string, value: string, ttlSec: number) {
  if (redis) { await redis.set(key, value, 'EX', ttlSec); return }
  const ttl = Date.now() + ttlSec * 1000
  mem.set(key, { value, ttl })
}
export async function cacheDel(key: string) {
  if (redis) { await redis.del(key); return }
  mem.delete(key)
}
