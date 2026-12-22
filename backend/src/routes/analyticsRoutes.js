import { Router } from 'express';
import {
  getDashboardSummary,
  getMonthlyTrends,
  getCategoryBreakdown,
} from '../controllers/analyticsController.js';
import { authenticateToken } from '../middleware/authMiddleWare.js';
import { analyticsLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

/**
 * @openapi
 * tags:
 *   - name: Analytics
 *     description: >
 *       Dashboard totals, monthly trends and category breakdown. All roles can access.
 *       Admins see analytics for all users combined, or for one user with user_id.
 *       "user" and "read-only" roles always see only their own data (user_id is ignored).
 *       Rate limited to 50 requests per hour. Results are cached for 15 minutes;
 *       the X-Cache response header shows HIT or MISS.
 *       Amounts are exact decimal strings (e.g. "1250.50").
 *
 * components:
 *   parameters:
 *     AnalyticsYear:
 *       in: query
 *       name: year
 *       description: 4-digit year between 1900 and 2100
 *       schema:
 *         type: integer
 *         minimum: 1900
 *         maximum: 2100
 *       example: 2026
 *     AnalyticsMonth:
 *       in: query
 *       name: month
 *       description: Month 1-12. Requires year.
 *       schema:
 *         type: integer
 *         minimum: 1
 *         maximum: 12
 *       example: 12
 *     AnalyticsUserId:
 *       in: query
 *       name: user_id
 *       description: Admin only. Limit analytics to one user. Ignored for other roles.
 *       schema:
 *         type: string
 *         format: uuid
 *   headers:
 *     XCache:
 *       description: HIT if served from Redis cache, MISS if calculated from the database
 *       schema:
 *         type: string
 *         enum: [HIT, MISS]
 *   schemas:
 *     AnalyticsFilters:
 *       type: object
 *       description: The filters that were applied
 *       properties:
 *         user_id:
 *           type: string
 *           description: The user's UUID, or "all" for admin-wide analytics
 *           example: 3f1c2a7e-9b4d-4c1a-8e2f-6d5b7a9c0e11
 *         year:
 *           type: integer
 *           nullable: true
 *           example: 2026
 *         month:
 *           type: integer
 *           nullable: true
 *           example: 12
 *   responses:
 *     AnalyticsBadRequest:
 *       description: Invalid year, month or user_id
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: month can only be used together with year
 *               code: VALIDATION_ERROR
 *     AnalyticsUnauthorized:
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
 *     AnalyticsUserNotFound:
 *       description: Admin filtered by a user_id that does not exist
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/ErrorResponse'
 *           example:
 *             success: false
 *             error:
 *               message: User not found
 *               code: USER_NOT_FOUND
 *     AnalyticsTooManyRequests:
 *       description: More than 50 analytics requests in one hour
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RateLimitResponse'
 */

// Every analytics route requires a valid JWT.
// All three roles may access; the controller limits non-admins to their own data.
router.use(authenticateToken);
router.use(analyticsLimiter);

/**
 * @openapi
 * /api/analytics/summary:
 *   get:
 *     tags: [Analytics]
 *     summary: Dashboard summary (total income, total expenses, net balance)
 *     description: >
 *       Without year/month, covers all time. With year, covers that year; with year and
 *       month, that month. Admin: all users or one user (user_id). User/read-only: own data only.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/AnalyticsYear'
 *       - $ref: '#/components/parameters/AnalyticsMonth'
 *       - $ref: '#/components/parameters/AnalyticsUserId'
 *     responses:
 *       200:
 *         description: Dashboard summary retrieved successfully
 *         headers:
 *           X-Cache:
 *             $ref: '#/components/headers/XCache'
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
 *                   example: Dashboard summary retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     filters:
 *                       $ref: '#/components/schemas/AnalyticsFilters'
 *                     summary:
 *                       type: object
 *                       properties:
 *                         total_income:
 *                           type: string
 *                           example: "85000.00"
 *                         total_expenses:
 *                           type: string
 *                           example: "32450.75"
 *                         net_balance:
 *                           type: string
 *                           example: "52549.25"
 *                         transaction_count:
 *                           type: integer
 *                           example: 37
 *       400:
 *         $ref: '#/components/responses/AnalyticsBadRequest'
 *       401:
 *         $ref: '#/components/responses/AnalyticsUnauthorized'
 *       404:
 *         $ref: '#/components/responses/AnalyticsUserNotFound'
 *       429:
 *         $ref: '#/components/responses/AnalyticsTooManyRequests'
 */
router.get('/summary', getDashboardSummary);

/**
 * @openapi
 * /api/analytics/monthly-trends:
 *   get:
 *     tags: [Analytics]
 *     summary: Monthly income and expense totals for one year
 *     description: >
 *       Always returns all 12 months (months without transactions show "0.00").
 *       year defaults to the current year. month is not used by this endpoint.
 *       Admin: all users or one user (user_id). User/read-only: own data only.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/AnalyticsYear'
 *       - $ref: '#/components/parameters/AnalyticsUserId'
 *     responses:
 *       200:
 *         description: Monthly trends retrieved successfully
 *         headers:
 *           X-Cache:
 *             $ref: '#/components/headers/XCache'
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
 *                   example: Monthly trends retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     filters:
 *                       $ref: '#/components/schemas/AnalyticsFilters'
 *                     months:
 *                       type: array
 *                       description: Exactly 12 items, January to December
 *                       items:
 *                         type: object
 *                         properties:
 *                           month:
 *                             type: integer
 *                             example: 1
 *                           month_name:
 *                             type: string
 *                             example: Jan
 *                           income:
 *                             type: string
 *                             example: "70000.00"
 *                           expense:
 *                             type: string
 *                             example: "28500.50"
 *                           net:
 *                             type: string
 *                             example: "41499.50"
 *       400:
 *         $ref: '#/components/responses/AnalyticsBadRequest'
 *       401:
 *         $ref: '#/components/responses/AnalyticsUnauthorized'
 *       404:
 *         $ref: '#/components/responses/AnalyticsUserNotFound'
 *       429:
 *         $ref: '#/components/responses/AnalyticsTooManyRequests'
 */
router.get('/monthly-trends', getMonthlyTrends);

/**
 * @openapi
 * /api/analytics/category-breakdown:
 *   get:
 *     tags: [Analytics]
 *     summary: Expenses grouped by category
 *     description: >
 *       Expense totals per category, largest first, with each category's share of total
 *       spending. Without year/month, covers all time. Only categories with expenses appear.
 *       Admin: all users or one user (user_id). User/read-only: own data only.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - $ref: '#/components/parameters/AnalyticsYear'
 *       - $ref: '#/components/parameters/AnalyticsMonth'
 *       - $ref: '#/components/parameters/AnalyticsUserId'
 *     responses:
 *       200:
 *         description: Category breakdown retrieved successfully
 *         headers:
 *           X-Cache:
 *             $ref: '#/components/headers/XCache'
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
 *                   example: Category breakdown retrieved successfully
 *                 data:
 *                   type: object
 *                   properties:
 *                     filters:
 *                       $ref: '#/components/schemas/AnalyticsFilters'
 *                     categories:
 *                       type: array
 *                       items:
 *                         type: object
 *                         properties:
 *                           category_id:
 *                             type: string
 *                             format: uuid
 *                             example: 7d4e2b1a-5c6f-4a3b-9e8d-2f1a0b9c8d7e
 *                           category_name:
 *                             type: string
 *                             example: Food & Dining
 *                           total:
 *                             type: string
 *                             example: "12500.00"
 *                           transaction_count:
 *                             type: integer
 *                             example: 18
 *                           percentage:
 *                             type: string
 *                             description: Share of total expenses, in percent
 *                             example: "38.52"
 *       400:
 *         $ref: '#/components/responses/AnalyticsBadRequest'
 *       401:
 *         $ref: '#/components/responses/AnalyticsUnauthorized'
 *       404:
 *         $ref: '#/components/responses/AnalyticsUserNotFound'
 *       429:
 *         $ref: '#/components/responses/AnalyticsTooManyRequests'
 */
router.get('/category-breakdown', getCategoryBreakdown);

export default router;