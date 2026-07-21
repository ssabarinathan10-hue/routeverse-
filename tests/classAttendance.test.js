const request = require('supertest');
const express = require('express');
const classAttendanceRoutes = require('../routes/classAttendanceRoutes');

// Mock Auth & Role Middlewares
jest.mock('../middleware/authMiddleware', () => (req, res, next) => {
  req.user = { userId: 'A123', role: 'admin', email: 'admin@saferide.org' };
  next();
});

jest.mock('../middleware/roleMiddleware', () => ({
  requireRole: () => (req, res, next) => next()
}));

// Mock Models
const Student = require('../models/Student');
const ClassAttendance = require('../models/ClassAttendance');
const Holiday = require('../models/Holiday');

jest.mock('../models/Student', () => ({
  getAll: jest.fn(),
  getById: jest.fn()
}));

jest.mock('../models/ClassAttendance', () => ({
  getByDate: jest.fn(),
  getByStudentIdAndDate: jest.fn(),
  create: jest.fn(),
  update: jest.fn()
}));

jest.mock('../models/Holiday', () => ({
  getByDate: jest.fn()
}));

const app = express();
app.use(express.json());
app.use('/api/class-attendance', classAttendanceRoutes);

describe('Class Attendance API', () => {
  let dateSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    Holiday.getByDate.mockReturnValue(null);
  });

  afterEach(() => {
    if (dateSpy) {
      dateSpy.mockRestore();
      dateSpy = null;
    }
  });

  const setMockTime = (hours, minutes) => {
    const targetDate = new Date(`2026-07-14T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`);
    dateSpy = jest.spyOn(global, 'Date').mockImplementation(() => targetDate);
  };

  it('should fetch logs and generate virtual absent records for unmarked students', async () => {
    Student.getAll.mockReturnValue([
      { id: 'S1', name: 'John Doe', grade: '1st Standard' },
      { id: 'S2', name: 'Jane Smith', grade: '1st Standard' }
    ]);
    ClassAttendance.getByDate.mockReturnValue([
      { studentId: 'S1', studentName: 'John Doe', class: '1st Standard', date: '2026-07-14', checkInTime: '08:15 AM', checkOutTime: null, status: 'Present' }
    ]);

    const response = await request(app)
      .get('/api/class-attendance')
      .query({ class: '1st Standard', date: '2026-07-14' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.logs.length).toBe(2);
    // Student S1 is present
    expect(response.body.logs[0].studentId).toBe('S1');
    expect(response.body.logs[0].status).toBe('Present');
    // Student S2 is absent virtually (not marked)
    expect(response.body.logs[1].studentId).toBe('S2');
    expect(response.body.logs[1].status).toBe('Absent');
  });

  it('should allow marking attendance at any time during working day (no time restrictions)', async () => {
    setMockTime(10, 0); // 10:00 AM
    Student.getById.mockReturnValue({ id: 'S1', name: 'John Doe', grade: '1st Standard' });
    ClassAttendance.getByStudentIdAndDate.mockReturnValue(null);
    ClassAttendance.create.mockReturnValue({ studentId: 'S1', status: 'Present', checkInTime: '10:00 AM' });

    const response = await request(app)
      .post('/api/class-attendance/mark')
      .send({ studentId: 'S1', status: 'Present' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  it('should allow marking present during morning check-in (8:00 AM - 9:30 AM)', async () => {
    setMockTime(8, 30); // Within Morning window
    Student.getById.mockReturnValue({ id: 'S1', name: 'John Doe', grade: '1st Standard' });
    ClassAttendance.getByStudentIdAndDate.mockReturnValue(null);
    ClassAttendance.create.mockReturnValue({ studentId: 'S1', status: 'Present', checkInTime: '08:30 AM' });

    const response = await request(app)
      .post('/api/class-attendance/mark')
      .send({ studentId: 'S1', status: 'Present' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(ClassAttendance.create).toHaveBeenCalled();
  });
});
