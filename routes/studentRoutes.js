const express = require('express');
const router = express.Router();
const studentController = require('../controllers/studentController');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');
const { validate, schemas, sanitize } = require('../middleware/securityMiddleware');

// Protected routes (validation temporarily disabled for testing)
router.get('/', authMiddleware, studentController.getAllStudents);
router.get('/:id', authMiddleware, studentController.getStudentById);
router.get('/rfid/:rfid', authMiddleware, studentController.getStudentByRfid);

// Protected routes with Joi validation
router.post('/register', authMiddleware, requireRole('admin'), validate(schemas.student), sanitize, studentController.registerStudent);
router.put('/:id', authMiddleware, requireRole('admin'), validate(schemas.student), sanitize, studentController.updateStudent);
router.delete('/:id', authMiddleware, requireRole('admin'), studentController.deleteStudent);

module.exports = router;
