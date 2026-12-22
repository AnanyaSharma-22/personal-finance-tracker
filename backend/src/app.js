import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/authRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import transactionRoutes from './routes/transactionRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import userRoutes from './routes/userRoutes.js';
import swaggerUi from 'swagger-ui-express';
import swaggerSpec from './config/swagger.js';

const app = express();
app.set('etag', false);

const isProduction = process.env.NODE_ENV === 'production';

// Allowed frontend origins
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Security middleware
app.use(helmet());

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Parse JSON request bodies
app.use(express.json({ limit: '10kb' }));

// Authentication routes
app.use('/api/auth', authRoutes);

// Transaction routes
app.use('/api/transactions', transactionRoutes);

app.use('/api/analytics', analyticsRoutes);
app.use('/api/categories', categoryRoutes);

// Admin user management routes
app.use('/api/users', userRoutes);

// Health check route
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Finance Tracker API is running',
    environment: process.env.NODE_ENV || 'development',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      code: 'NOT_FOUND',
    },
  });
});

// Centralized error handler
app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = Number(err.statusCode || err.status) || 500;

  if (statusCode < 400 || statusCode > 599) {
    statusCode = 500;
  }

  let message = err.message || 'Something went wrong';
  let code = typeof err.code === 'string' ? err.code : 'INTERNAL_ERROR';

  if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Request body contains invalid JSON';
    code = 'INVALID_JSON';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body is too large';
    code = 'PAYLOAD_TOO_LARGE';
  }

  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}`, err);
  }

  if (isServerError && isProduction) {
    message = 'Internal server error';
    code = 'INTERNAL_ERROR';
  }

  const body = {
    success: false,
    error: { message, code },
  };

  if (!isProduction && err.stack) {
    body.error.stack = err.stack;
  }

  return res.status(statusCode).json(body);
});

export default app;