import { createClient } from 'redis';

// Local Docker Redis by default; hosted Redis later via REDIS_URL in .env.
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

export const redisClient = createClient({
  url: REDIS_URL,
  socket: {
    connectTimeout: 5000, // give up a single connection attempt after 5 seconds
    // If the connection drops, retry with a growing delay (max 5 seconds).
    reconnectStrategy: (retries) => Math.min(retries * 200, 5000),
  },
});

// Without an 'error' listener, a Redis problem would crash the whole app.
// We log each different error once, so a stopped Redis doesn't flood the terminal.
let lastErrorMessage = '';
redisClient.on('error', (err) => {
  const message = err.message || err.code || String(err);
  if (message !== lastErrorMessage) {
    console.error('⚠️  Redis error:', message);
    lastErrorMessage = message;
  }
});

redisClient.on('ready', () => {
  lastErrorMessage = '';
  console.log('✅ Redis connected');
});

/**
 * Connects to Redis, but only if not already connected or connecting.
 */
export async function connectRedis() {
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }
}

/**
 * Closes the Redis connection cleanly (used during graceful shutdown).
 * Waits for pending commands to finish before closing.
 */
export async function closeRedis() {
  if (!redisClient.isOpen) return;

  // redis v5 renamed quit() to close(); this works with v4 and v5.
  if (typeof redisClient.close === 'function') {
    await redisClient.close();
  } else {
    await redisClient.quit();
  }
  console.log('Redis connection closed.');
}