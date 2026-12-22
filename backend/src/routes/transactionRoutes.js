
import { Router } from 'express';
import {
  getTransactions,
  getTransactionById,
  createTransaction,
  updateTransaction,
  deleteTransaction,
} from '../controllers/transactionController.js';
import { authenticateToken, authorizeRoles } from '../middleware/authMiddleWare.js';
import { transactionLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Transactions
 *     description: >
 *       Income and expense transactions. All endpoints require a JWT.
 *       Admins can access every user's transactions. Normal users ("user") and
 *       read-only users can only see their own. Only "admin" and "user" can
 *       create, update or delete; "read-only" users receive 403.
 *
 * components:
 *   parameters:
 *     TransactionId:
 *       in: path
 *       name: id
 *       required: true
 *       description: Transaction UUID
 *       schema:
 *         type: string
 *         format: uuid
 *       example: 9b2f6c1e-3a4d-4e5f-8a7b-1c2d3e4f5a6b
 *   schemas:
 *     Transaction:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: 9b2f6c1e-3a4d-4e5f-8a7b-1c2d3e4f5a6b
 *         user_id:
 *           type: string
 *           format: uuid
 *           example: 3f1c2a7e-9b4d-4c1a-8e2f-6d5b7a9c0e11
 *         user_name:
 *           type: string
 *           example: Naveen
 *         category_id:
 *           type: string
 *           format: uuid
 *           example: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *         category_name:
 *           type: string
 *           example: Transport
 *         type:
 *           type: string
 *           enum: [income, expense]
 *           example: expense
 *         amount:
 *           type: string
 *           description: Exact decimal amount, returned as a string (NUMERIC 12,2)
 *           example: "250.50"
 *         description:
 *           type: string
 *           nullable: true
 *           example: Taxi to office
 *         transaction_date:
 *           type: string
 *           format: date
 *           example: 2026-12-20
 *         created_at:
 *           type: string
 *           format: date-time
 *           example: 2026-12-22T09:45:00.000Z
 *         updated_at:
 *           type: string
 *           format: date-time
 *           example: 2026-12-22T09:45:00.000Z
 *     TransactionInput:
 *       type: object
 *       required: [category_id, type, amount, transaction_date]
 *       properties:
 *         category_id:
 *           type: string
 *           format: uuid
 *           description: Must be a category of the same type (income/expense)
 *           example: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *         type:
 *           type: string
 *           enum: [income, expense]
 *           example: expense
 *         amount:
 *           oneOf:
 *             - type: number
 *             - type: string
 *           description: Greater than 0, at most 2 decimal places, max 9999999999.99
 *           example: 250.50
 *         description:
 *           type: string
 *           maxLength: 255
 *           nullable: true
 *           description: Optional. HTML tags are removed.
 *           example: Taxi to office
 *         transaction_date:
 *           type: string
 *           format: date
 *           description: YYYY-MM-DD
 *           example: 2026-12-20
 *     Pagination:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *         limit:
 *           type: integer
 *           example: 20
 *         total:
 *           type: integer
 *           example: 42
 *         totalPages:
 *           type: integer
 *           example: 3
 *         hasNextPage:
 *           type: boolean
 *           example: true
 *         hasPrevPage:
 *           type: boolean
 *           example: false
 *     TransactionResponse:
 *       type: object
 *       properties:
 *         success:
 *           type: boolean
 *           example: true
 *         message:
 *           type: string
 *         data:
 *           type: object
 *           properties:
 *             transaction:
 *               $ref: '#/components/schemas/Transaction'
 */

// Apply authentication and rate limiting to every transaction endpoint.
router.use(authenticateToken);
router.use(transactionLimiter);

// Only admin and user may create, update or delete.
const canModify = authorizeRoles('admin', 'user');

/**
 * @openapi
 * /api/transactions:
 *   get:
 *     tags: [Transactions]
 *     summary: List transactions with pagination, filters and search
 *     description: >
 *       All roles. Admins see all users' transactions (optionally filtered by user_id).
 *       Users and read-only users only ever see their own; user_id is ignored for them.
 *       Sorted by transaction_date (newest first). Limited to 100 requests per hour.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100000
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *       - in: query
 *         name: type
 *         schema:
 *           type: string
 *           enum: [income, expense]
 *       - in: query
 *         name: category_id
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: start_date
 *         description: Inclusive, YYYY-MM-DD
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: end_date
 *         description: Inclusive, YYYY-MM-DD (must not be before start_date)
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: search
 *         description: Case-insensitive search in description (max 100 characters)
 *         schema:
 *           type: string
 *           maxLength: 100
 *       - in: query
 *         name: user_id
 *         description: Admin only. Show one user's transactions. Ignored for other roles.
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Transactions retrieved successfully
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
 *                   example: Transactions retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     transactions:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/Transaction'
 *                     pagination:
 *                       $ref: '#/components/schemas/Pagination'
 *       400:
 *         description: Invalid query parameter
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: limit must be a whole number between 1 and 100
 *                 code: VALIDATION_ERROR
 *       401:
 *         description: Missing, invalid or expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.get('/', getTransactions);

/**
 * @openapi
 * /api/transactions/{id}:
 *   get:
 *     tags: [Transactions]
 *     summary: Get one transaction
 *     description: >
 *       All roles. Admins can view any transaction. Users and read-only users get
 *       404 for transactions that are not their own.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/TransactionId'
 *     responses:
 *       200:
 *         description: Transaction retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransactionResponse'
 *       400:
 *         description: Invalid transaction id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Invalid transaction id
 *                 code: INVALID_ID
 *       401:
 *         description: Missing, invalid or expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Transaction not found (or belongs to another user)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Transaction not found
 *                 code: TRANSACTION_NOT_FOUND
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.get('/:id', getTransactionById);

/**
 * @openapi
 * /api/transactions:
 *   post:
 *     tags: [Transactions]
 *     summary: Create a transaction
 *     description: >
 *       Admin and user only (read-only users get 403). The transaction belongs to the
 *       logged-in user. Admins may optionally send user_id to create it for another user;
 *       user_id is ignored for normal users. Rate limited to 100 requests per hour.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             allOf:
 *               - $ref: '#/components/schemas/TransactionInput'
 *               - type: object
 *                 properties:
 *                   user_id:
 *                     type: string
 *                     format: uuid
 *                     description: Admin only. Owner of the new transaction.
 *     responses:
 *       201:
 *         description: Transaction created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransactionResponse'
 *       400:
 *         description: Validation error, category not found, category type mismatch or unknown user_id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: This category is for income transactions, not expense
 *                 code: CATEGORY_TYPE_MISMATCH
 *       401:
 *         description: Missing, invalid or expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Read-only users cannot create transactions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: You do not have permission to perform this action
 *                 code: FORBIDDEN
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.post('/', canModify, createTransaction);

/**
 * @openapi
 * /api/transactions/{id}:
 *   put:
 *     tags: [Transactions]
 *     summary: Update a transaction (full update)
 *     description: >
 *       Admin and user only (read-only users get 403). Send all fields, as when creating;
 *       an omitted description is cleared. Admins can update any transaction; users get
 *       404 for transactions that are not their own. Rate limited to 100 requests per hour.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/TransactionId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/TransactionInput'
 *     responses:
 *       200:
 *         description: Transaction updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TransactionResponse'
 *       400:
 *         description: Invalid id, validation error or category problem
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: amount is required and must be a positive number with at most 2 decimal places (max 9999999999.99)
 *                 code: VALIDATION_ERROR
 *       401:
 *         description: Missing, invalid or expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Read-only users cannot update transactions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Transaction not found (or belongs to another user)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Transaction not found
 *                 code: TRANSACTION_NOT_FOUND
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.put('/:id', canModify, updateTransaction);

/**
 * @openapi
 * /api/transactions/{id}:
 *   delete:
 *     tags: [Transactions]
 *     summary: Delete a transaction
 *     description: >
 *       Admin and user only (read-only users get 403). Admins can delete any transaction;
 *       users get 404 for transactions that are not their own.
 *       Rate limited to 100 requests per hour.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/TransactionId'
 *     responses:
 *       200:
 *         description: Transaction deleted successfully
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
 *                   example: Transaction deleted successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                       format: uuid
 *                       example: 9b2f6c1e-3a4d-4e5f-8a7b-1c2d3e4f5a6b
 *       400:
 *         description: Invalid transaction id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Missing, invalid or expired token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Read-only users cannot delete transactions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Transaction not found (or belongs to another user)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Too many requests
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/RateLimitResponse'
 */
router.delete('/:id', canModify, deleteTransaction);

export default router;
