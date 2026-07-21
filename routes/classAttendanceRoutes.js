const express = require('express');
const router = express.Router();
const classAttendanceController = require('../controllers/classAttendanceController');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// Get all class attendance logs (filters: date, class, status, search)
router.get('/', authMiddleware, requireRole('admin'), classAttendanceController.getClassAttendanceLogs);

// Mark student class attendance (body: studentId, status)
router.post('/mark', authMiddleware, requireRole('admin'), classAttendanceController.markClassAttendance);

// Scan Fixed QR Code for Class Attendance (Admin Only)
router.post('/scan', authMiddleware, requireRole('admin'), classAttendanceController.scanClassAttendance);

module.exports = router;
