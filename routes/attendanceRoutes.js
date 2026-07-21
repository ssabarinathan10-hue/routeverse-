const express = require('express');
const router = express.Router();
const attendanceController = require('../controllers/attendanceController');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { validate, schemas, sanitize } = require('../middleware/securityMiddleware');

// Protected routes (validation temporarily disabled for testing)
router.get('/', authMiddleware, attendanceController.getAttendanceLogs);
router.get('/student/:studentId', authMiddleware, attendanceController.getStudentAttendance);
router.get('/notifications', authMiddleware, attendanceController.getNotifications);

// Protected routes with Joi validation
router.post('/scan', authMiddleware, requireRole('admin', 'driver'), validate(schemas.attendance), sanitize, attendanceController.scanCard);
router.post('/checkout', authMiddleware, requireRole('admin', 'driver'), validate(schemas.checkout), attendanceController.checkoutStudent);
router.post('/face-recognition', authMiddleware, requireRole('admin', 'driver'), validate(schemas.faceRecognition), sanitize, attendanceController.recognizeFace);
router.post('/mark-absent', authMiddleware, requireRole('admin', 'driver'), validate(schemas.markAbsent), sanitize, attendanceController.markAbsentees);

module.exports = router;
