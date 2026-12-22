// Load .env FIRST, before other imports read process.env.
import 'dotenv/config';
import app from './app.js';
import { testConnection, closePool } from './config/db.js';
import { connectRedis, closeRedis } from './config/redis.js';

const PORT = Number(process.env.PORT) || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const REDIS_STARTUP_TIMEOUT_MS = 10_000; // give up on Redis after 10 seconds

let server; // set once the HTTP server starts
let isShuttingDown = false; // prevents running shutdown twice

// Rejects if `promise` doesn't finish within `ms` milliseconds.
// Needed because the Redis client keeps retrying forever when Redis is down.
function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function startServer() {
  // 1. PostgreSQL must be reachable.
  try {
    await testConnection(); // logs success or the exact reason for failure
  } catch {
    console.error('❌ Server not started because the database is unavailable.');
    await closePool().catch(() => {});
    process.exit(1);
  }

  // 2. Redis must be reachable.
  try {
    await withTimeout(
      connectRedis(),
      REDIS_STARTUP_TIMEOUT_MS,
      `Redis did not connect within ${REDIS_STARTUP_TIMEOUT_MS / 1000} seconds`
    );
  } catch (error) {
    console.error(`❌ ${error.message}. Is Redis running (docker ps) and is REDIS_URL correct?`);
    console.error('❌ Server not started because Redis is unavailable.');
    await closePool().catch(() => {});
    // Redis is still retrying in the background; exiting stops it.
    process.exit(1);
  }

  // 3. Both are OK, so start the HTTP server.
  //    No callback here: success and failure are handled by the events below.
  server = app.listen(PORT);

  // Fires only when the port was opened successfully.
  server.once('listening', () => {
    console.log(`✅ Finance Tracker API running in ${NODE_ENV} mode`);
    console.log(`   Local:  http://localhost:${PORT}`);
    console.log(`   Health: http://localhost:${PORT}/api/health`);
  });

  // Fires if the port cannot be opened (e.g. already in use).
  server.on('error', async (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`❌ Port ${PORT} is already in use. Stop the other process or change PORT in .env.`);
    } else if (error.code === 'EACCES') {
      console.error(`❌ Permission denied to use port ${PORT}. Try a port above 1024.`);
    } else {
      console.error('❌ HTTP server error:', error);
    }

    // PostgreSQL and Redis were opened successfully above, so close both.
    isShuttingDown = true; // a Ctrl+C now won't start a second cleanup
    await Promise.allSettled([closePool(), closeRedis()]);
    process.exit(1);
  });
}

// Graceful shutdown: stop the HTTP server first, then close PostgreSQL and Redis.
async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\n${signal} received. Shutting down gracefully...`);

  // Force exit if something hangs for more than 10 seconds.
  setTimeout(() => {
    console.error('Shutdown took too long. Forcing exit.');
    process.exit(1);
  }, 10_000).unref();

  // Step 1: stop accepting new requests and let current ones finish.
  try {
    if (server && server.listening) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('HTTP server closed.');
    }
  } catch (error) {
    console.error('Error closing HTTP server:', error.message);
    exitCode = 1;
  }

  // Step 2: no requests are running any more, so close PostgreSQL and Redis.
  // allSettled: even if one fails to close, the other is still closed.
  const results = await Promise.allSettled([closePool(), closeRedis()]);
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('Error during shutdown:', result.reason?.message || result.reason);
      exitCode = 1;
    }
  }

  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown('SIGINT'));   // Ctrl+C in the terminal
process.on('SIGTERM', () => shutdown('SIGTERM')); // stop signal from hosting platforms

// Safety nets for bugs that escape all try/catch blocks.
process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled promise rejection:', reason);
  shutdown('unhandledRejection', 1);
});

process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught exception:', error);
  process.exit(1);
});

startServer();