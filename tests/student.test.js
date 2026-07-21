const request = require('supertest');
const express = require('express');
const studentRoutes = require('../routes/studentRoutes');

jest.mock('../middleware/authMiddleware', () => (req, res, next) => {
  req.user = { userId: 'U1234', role: 'admin', schoolId: 'SCH01', email: 'admin@oakwood.org' };
  next();
});

jest.mock('../middleware/roleMiddleware', () => ({
  requireRole: () => (req, res, next) => next()
}));

const Student = require('../models/Student');
jest.mock('../models/Student', () => ({
  getAll: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn()
}));

jest.mock('../config/db', () => ({
  readCollection: jest.fn(),
  writeDocument: jest.fn(),
  deleteDocument: jest.fn(),
  initDb: jest.fn(),
  getDb: jest.fn()
}));

const app = express();
app.use(express.json());
app.use('/api/students', studentRoutes);

describe('Student API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/students', () => {
    it('should return all students', async () => {
      const mockStudents = [
        { id: 'S1001', name: 'John Doe', grade: '5th Grade' },
        { id: 'S1002', name: 'Jane Smith', grade: '3rd Grade' }
      ];

      Student.getAll.mockReturnValue(mockStudents);

      const response = await request(app).get('/api/students');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.students)).toBe(true);
      expect(response.body.students.length).toBe(2);
    });
  });

  describe('GET /api/students/:id', () => {
    it('should return a specific student by ID', async () => {
      const mockStudent = { id: 'S1001', name: 'John Doe', grade: '5th Grade' };

      Student.getById.mockReturnValue(mockStudent);

      const response = await request(app).get('/api/students/S1001');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.student.id).toBe('S1001');
    });
  });
});
