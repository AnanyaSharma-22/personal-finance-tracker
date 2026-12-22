import { Router } from 'express';

import {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../controllers/categoryController.js';

import {
  authenticateToken,
  authorizeRoles,
} from '../middleware/authMiddleWare.js';

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Categories
 *     description: >
 *       Income and expense categories shared by all users. Every endpoint requires a JWT.
 *       All roles can list categories; only admins can create, update or delete them.
 *       The category list is cached in Redis for 1 hour (X-Cache header shows HIT or MISS),
 *       and the cache is cleared after every successful create, update or delete.
 *
 * components:
 *   parameters:
 *     CategoryId:
 *       in: path
 *       name: id
 *       required: true
 *       description: Category UUID
 *       schema:
 *         type: string
 *         format: uuid
 *       example: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *   schemas:
 *     Category:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: uuid
 *           example: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *         name:
 *           type: string
 *           example: Transport
 *         type:
 *           type: string
 *           enum: [income, expense]
 *           example: expense
 *     CategoryResponse:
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
 *             category:
 *               $ref: '#/components/schemas/Category'
 *   responses:
 *     CategoryUnauthorized:
 *       description: Missing, invalid or expired token
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: Authentication token is missing
 *               code: TOKEN_MISSING
 *     CategoryForbidden:
 *       description: Only admins can modify categories
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: You do not have permission to perform this action
 *               code: FORBIDDEN
 *     CategoryNotFound:
 *       description: Category not found
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: Category not found
 *               code: CATEGORY_NOT_FOUND
 */

router.use(authenticateToken);

/**
 * @openapi
 * /api/categories:
 *   get:
 *     tags: [Categories]
 *     summary: List all categories
 *     description: >
 *       All roles. Sorted by type, then name. Cached in Redis for 1 hour;
 *       if Redis is unavailable the list is read from the database.
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Categories retrieved successfully
 *         headers:
 *           X-Cache:
 *             description: HIT if served from Redis, MISS if read from the database
 *             schema:
 *               type: string
 *               enum: [HIT, MISS]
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
 *                   example: Categories retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     categories:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/Category'
 *             example:
 *               success: true
 *               message: Categories retrieved successfully
 *               data:
 *                 categories:
 *                   - id: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *                     name: Food & Dining
 *                     type: expense
 *                   - id: 1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d
 *                     name: Salary
 *                     type: income
 *       401:
 *         $ref: '#/components/responses/CategoryUnauthorized'
 */
router.get('/', getCategories);

/**
 * @openapi
 * /api/categories:
 *   post:
 *     tags: [Categories]
 *     summary: Create a category (admin only)
 *     description: >
 *       Names are unique per type (case-sensitive). HTML tags are removed from the name.
 *       Clears the cached category list on success.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, type]
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 50
 *                 example: Subscriptions
 *               type:
 *                 type: string
 *                 enum: [income, expense]
 *                 example: expense
 *     responses:
 *       201:
 *         description: Category created successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CategoryResponse'
 *             example:
 *               success: true
 *               message: Category created successfully
 *               data:
 *                 category:
 *                   id: 2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f
 *                   name: Subscriptions
 *                   type: expense
 *       400:
 *         description: Invalid name or type
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: type is required and must be 'income' or 'expense'
 *                 code: VALIDATION_ERROR
 *       401:
 *         $ref: '#/components/responses/CategoryUnauthorized'
 *       403:
 *         $ref: '#/components/responses/CategoryForbidden'
 *       409:
 *         description: A category with this name and type already exists
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: An expense category named "Subscriptions" already exists
 *                 code: CATEGORY_EXISTS
 */
router.post('/', authorizeRoles('admin'), createCategory);

/**
 * @openapi
 * /api/categories/{id}:
 *   put:
 *     tags: [Categories]
 *     summary: Rename a category (admin only)
 *     description: >
 *       Only the name can be changed; the type is fixed because existing transactions
 *       are linked to it (any type in the body is ignored). Clears the cached category
 *       list and cached analytics on success.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/CategoryId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 50
 *                 example: Public Transport
 *     responses:
 *       200:
 *         description: Category updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CategoryResponse'
 *             example:
 *               success: true
 *               message: Category updated successfully
 *               data:
 *                 category:
 *                   id: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *                   name: Public Transport
 *                   type: expense
 *       400:
 *         description: Invalid category id or name
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Invalid category id
 *                 code: INVALID_ID
 *       401:
 *         $ref: '#/components/responses/CategoryUnauthorized'
 *       403:
 *         $ref: '#/components/responses/CategoryForbidden'
 *       404:
 *         $ref: '#/components/responses/CategoryNotFound'
 *       409:
 *         description: Another category of the same type already has this name
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: A category named "Public Transport" already exists for this type
 *                 code: CATEGORY_EXISTS
 */
router.put('/:id', authorizeRoles('admin'), updateCategory);

/**
 * @openapi
 * /api/categories/{id}:
 *   delete:
 *     tags: [Categories]
 *     summary: Delete a category (admin only)
 *     description: >
 *       Only categories that no transaction uses can be deleted. Move those transactions
 *       to another category first. Clears the cached category list on success.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/CategoryId'
 *     responses:
 *       200:
 *         description: Category deleted successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CategoryResponse'
 *             example:
 *               success: true
 *               message: Category deleted successfully
 *               data:
 *                 category:
 *                   id: 2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f
 *                   name: Subscriptions
 *                   type: expense
 *       400:
 *         description: Invalid category id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Invalid category id
 *                 code: INVALID_ID
 *       401:
 *         $ref: '#/components/responses/CategoryUnauthorized'
 *       403:
 *         $ref: '#/components/responses/CategoryForbidden'
 *       404:
 *         $ref: '#/components/responses/CategoryNotFound'
 *       409:
 *         description: Category is used by one or more transactions
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: This category is used by 3 transaction(s). Move those transactions to another category first.
 *                 code: CATEGORY_IN_USE
 */
router.delete('/:id', authorizeRoles('admin'), deleteCategory);

export default router;