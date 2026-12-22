import { rateLimit } from 'express-rate-limit';

// The exact JSON body sent when a limit is exceeded (status 429).
const TOO_MANY_REQUESTS = {
  success: false,
  message: 'Too many requests. Please try again later.',
};

// Settings shared by all three limiters.
const sharedOptions = {
  statusCode: 429,
  message: TOO_MANY_REQUESTS,   // objects are sent as JSON
  standardHeaders: 'draft-7',   // modern combined "RateLimit" + "RateLimit-Policy" headers
  legacyHeaders: false,         // no old "X-RateLimit-*" headers
};

// Login / register: 5 requests per 15 minutes per IP (slows password guessing).
export const authLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 15 * 60 * 1000,
  limit: 15,
});

// Transactions: 100 requests per hour per IP.
export const transactionLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 60 * 60 * 1000,
  limit: 100,
});

// Analytics: 300 requests per hour per IP.
export const analyticsLimiter = rateLimit({
  ...sharedOptions,
  windowMs: 60 * 60 * 1000,
  limit: 300,
});