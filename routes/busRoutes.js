const express = require('express');
const router = express.Router();
const busController = require('../controllers/busController');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { validate, schemas, sanitize } = require('../middleware/securityMiddleware');

// Protected routes (validation temporarily disabled for testing)
router.get('/', authMiddleware, busController.getAllBuses);
router.get('/:id', authMiddleware, busController.getBusById);

// Protected routes with Joi validation
router.post('/', authMiddleware, requireRole('admin'), validate(schemas.bus), sanitize, busController.createBus);
router.put('/:id', authMiddleware, requireRole('admin'), validate(schemas.bus), sanitize, busController.updateBus);
router.delete('/:id', authMiddleware, requireRole('admin'), busController.deleteBus);
router.post('/:id/gps', authMiddleware, requireRole('admin', 'driver'), busController.updateBusGps);

module.exports = router;
