import { Router } from 'express';
import { register, login } from '../controllers/authController.js';
import { authLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Auth
 *     description: User registration and login
 *
 * components:
 *   schemas:
 *     AuthUser:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: 3f1c2a7e-9b4d-4c1a-8e2f-6d5b7a9c0e11
 *         name:
 *           type: string
 *           example: Naveen
 *         email:
 *           type: string
 *           format: email
 *           example: naveen@example.com
 *         role:
 *           type: string
 *           enum: [admin, user, read-only]
 *           example: user
 *     ErrorResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: false
 *         error:
 *           type: object
 *           properties:
 *             message:
 *               type: string
 *             code:
 *               type: string
 *     RateLimitResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: false
 *         message:
 *           type: string
 *           example: Too many requests. Please try again later.
 */

/**
 * @openapi
 * /api/auth/register:
 *   post:
 *     tags: [Auth]
 *     summary: Register a new user
 *     description: >
 *       Creates an account with the role "user". Any role sent in the body is ignored.
 *       Email matching is case-sensitive. Limited to 5 requests per 15 minutes.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password]
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 100
 *                 example: Naveen
 *               email:
 *                 type: string
 *                 format: email
 *                 maxLength: 255
 *                 example: naveen@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 minLength: 8
 *                 maxLength: 72
 *                 description: At least 8 characters, with at least one letter and one number.
 *                 example: Secret123
 *     responses:
 *       201:
 *         description: User registered successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Registration successful
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       allOf:
 *                         - $ref: '#/components/schemas/AuthUser'
 *                         - type: object
 *                           properties:
 *                             created_at:
 *                               type: string
 *                               format: date-time
 *                               example: 2026-12-22T09:45:00.000Z
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Password must contain at least one letter and one number
 *                 code: VALIDATION_ERROR
 *       409:
 *         description: Email already registered
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: An account with this email already exists
 *                 code: EMAIL_TAKEN
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.post('/register', authLimiter, register);

/**
 * @openapi
 * /api/auth/login:
 *   post:
 *     tags: [Auth]
 *     summary: Log in and receive a JWT
 *     description: >
 *       Returns a JWT (containing the user's id and role) and safe user details.
 *       Use the token with the Authorize button for protected endpoints.
 *       Limited to 5 requests per 15 minutes.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: naveen@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 example: Secret123
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 message:
 *                   type: string
 *                   example: Login successful
 *                 data:
 *                   type: object
 *                   properties:
 *                     token:
 *                       type: string
 *                       example: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *                     user:
 *                       $ref: '#/components/schemas/AuthUser'
 *       400:
 *         description: Missing email or password
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Email and password are required
 *                 code: VALIDATION_ERROR
 *       401:
 *         description: Invalid credentials (same message for unknown email and wrong password)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Invalid email or password
 *                 code: INVALID_CREDENTIALS
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.post('/login', authLimiter, login);

export default router;