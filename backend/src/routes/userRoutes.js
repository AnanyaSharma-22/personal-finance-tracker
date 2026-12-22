import { Router } from 'express';
import { getUsers, getUserById, updateUserRole } from '../controllers/userController.js';
import { authenticateToken, authorizeRoles } from '../middleware/authMiddleWare.js';

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Users
 *     description: >
 *       Admin-only user management. Every endpoint requires a JWT from an admin;
 *       other roles receive 403. Password hashes are never returned.
 *
 * components:
 *   parameters:
 *     UserId:
 *       in: path
 *       name: id
 *       required: true
 *       description: User UUID
 *       schema:
 *         type: string
 *         format: uuid
 *       example: 3f1c2a7e-9b4d-4c1a-8e2f-6d5b7a9c0e11
 *   schemas:
 *     User:
 *       allOf:
 *         - $ref: '#/components/schemas/AuthUser'
 *         - type: object
 *           properties:
 *             created_at:
 *               type: string
 *               format: date-time
 *               example: 2026-12-21T15:30:00.000Z
 *             updated_at:
 *               type: string
 *               format: date-time
 *               example: 2026-12-22T09:45:00.000Z
 *     UserResponse:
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
 *             user:
 *               $ref: '#/components/schemas/User'
 *   responses:
 *     UserUnauthorized:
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
 *     UserForbidden:
 *       description: Only admins can access user management
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: You do not have permission to perform this action
 *               code: FORBIDDEN
 *     UserNotFound:
 *       description: User not found
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: User not found
 *               code: USER_NOT_FOUND
 */

// Every route: valid JWT AND admin role.
router.use(authenticateToken, authorizeRoles('admin'));

/**
 * @openapi
 * /api/users:
 *   get:
 *     tags: [Users]
 *     summary: List users (admin only)
 *     description: Newest first. Search matches name or email (case-insensitive).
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
 *         name: search
 *         description: Text to find in name or email (max 100 characters)
 *         schema:
 *           type: string
 *           maxLength: 100
 *     responses:
 *       200:
 *         description: Users retrieved successfully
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
 *                   example: Users retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     users:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/User'
 *                     pagination:
 *                       $ref: '#/components/schemas/Pagination'
 *       400:
 *         description: Invalid page, limit or search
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
 *         $ref: '#/components/responses/UserUnauthorized'
 *       403:
 *         $ref: '#/components/responses/UserForbidden'
 */
router.get('/', getUsers);

/**
 * @openapi
 * /api/users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get one user (admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/UserId'
 *     responses:
 *       200:
 *         description: User retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/UserResponse'
 *       400:
 *         description: Invalid user id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             example:
 *               success: false
 *               error:
 *                 message: Invalid user id
 *                 code: INVALID_ID
 *       401:
 *         $ref: '#/components/responses/UserUnauthorized'
 *       403:
 *         $ref: '#/components/responses/UserForbidden'
 *       404:
 *         $ref: '#/components/responses/UserNotFound'
 */
router.get('/:id', getUserById);

/**
 * @openapi
 * /api/users/{id}/role:
 *   put:
 *     tags: [Users]
 *     summary: Change a user's role (admin only)
 *     description: >
 *       Admins cannot remove their own admin role, so at least one admin always remains.
 *       The new role applies when the user next logs in (it is stored in their JWT).
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/UserId'
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [role]
 *             properties:
 *               role:
 *                 type: string
 *                 enum: [admin, user, read-only]
 *                 example: read-only
 *     responses:
 *       200:
 *         description: Role updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/UserResponse'
 *             example:
 *               success: true
 *               message: User role updated successfully. The change applies when the user next logs in.
 *               data:
 *                 user:
 *                   id: 3f1c2a7e-9b4d-4c1a-8e2f-6d5b7a9c0e11
 *                   name: Naveen
 *                   email: naveen@example.com
 *                   role: read-only
 *                   created_at: 2026-12-21T15:30:00.000Z
 *                   updated_at: 2026-12-22T10:05:00.000Z
 *       400:
 *         description: Invalid id or role, or an admin tried to remove their own admin role
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *             examples:
 *               invalidRole:
 *                 value:
 *                   success: false
 *                   error:
 *                     message: "role is required and must be one of: admin, user, read-only"
 *                     code: VALIDATION_ERROR
 *               ownRole:
 *                 value:
 *                   success: false
 *                   error:
 *                     message: You cannot remove your own admin role
 *                     code: CANNOT_CHANGE_OWN_ROLE
 *       401:
 *         $ref: '#/components/responses/UserUnauthorized'
 *       403:
 *         $ref: '#/components/responses/UserForbidden'
 *       404:
 *         $ref: '#/components/responses/UserNotFound'
 */
router.put('/:id/role', updateUserRole);

export default router;