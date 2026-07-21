const express = require('express');
const router = express.Router();
const holidayController = require('../controllers/holidayController');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { validate, schemas, sanitize } = require('../middleware/securityMiddleware');

// Protected routes (accessible by authenticated users)
router.get('/', authMiddleware, holidayController.getHolidays);

// Admin restricted CRUD operations
router.post('/', authMiddleware, requireRole('admin'), validate(schemas.holiday), sanitize, holidayController.createHoliday);
router.put('/:id', authMiddleware, requireRole('admin'), validate(schemas.holiday), sanitize, holidayController.updateHoliday);
router.delete('/:id', authMiddleware, requireRole('admin'), holidayController.deleteHoliday);

module.exports = router;
