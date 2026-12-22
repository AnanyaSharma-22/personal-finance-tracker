import swaggerJsdoc from 'swagger-jsdoc';
import { fileURLToPath } from 'node:url';

// Absolute path to src/routes/*.js, based on this file's location, so it works
// no matter which folder you start the server from.
// Backslashes are converted to forward slashes because the file-matching
// library swagger-jsdoc uses does not understand Windows-style paths.
const routesGlob = fileURLToPath(new URL('../routes/*.js', import.meta.url)).replace(/\\/g, '/');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Personal Finance Tracker API',
      version: '1.0.0',
      description:
        'API for managing personal income, expenses, authentication and financial analytics.',
    },
    servers: [
      {
        url: 'http://localhost:5000',
        description: 'Local development server',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  // Files containing @openapi / @swagger JSDoc comments
  apis: [routesGlob],
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;