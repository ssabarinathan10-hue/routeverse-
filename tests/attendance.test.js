const request = require('supertest');
const express = require('express');
const attendanceRoutes = require('../routes/attendanceRoutes');

// Mock Auth & Role Middlewares
jest.mock('../middleware/authMiddleware', () => (req, res, next) => {
  req.user = { userId: 'D123', role: 'driver', email: 'driver@saferide.org' };
  next();
});

jest.mock('../middleware/roleMiddleware', () => ({
  requireRole: () => (req, res, next) => next()
}));

// Mock Security middleware
jest.mock('../middleware/securityMiddleware', () => ({
  validate: () => (req, res, next) => next(),
  sanitize: (req, res, next) => next(),
  schemas: { attendance: {} }
}));

// Mock Models
const Holiday = require('../models/Holiday');
const Student = require('../models/Student');
const Attendance = require('../models/Attendance');
const Notification = require('../models/Notification');

jest.mock('../models/Holiday', () => ({
  getByDate: jest.fn()
}));

jest.mock('../models/Student', () => ({
  getByRfid: jest.fn(),
  update: jest.fn()
}));

jest.mock('../models/Attendance', () => ({
  getByStudentIdAndDate: jest.fn(),
  create: jest.fn(),
  update: jest.fn()
}));

jest.mock('../models/Notification', () => ({
  create: jest.fn()
}));

// Mock services
jest.mock('../services/whatsappService', () => ({
  sendWhatsAppMessage: jest.fn().mockResolvedValue({ success: true, messageId: 'MSG123' }),
  buildScanMessage: jest.fn().mockReturnValue('Mock Msg')
}));

jest.mock('../services/firebaseNotifications/notificationService', () => ({
  sendPushNotification: jest.fn().mockResolvedValue({ success: true, messageId: 'PUSH123', timestamp: '2026-07-07T12:00:00Z' })
}));

const app = express();
app.use(express.json());
app.use('/api/attendance', attendanceRoutes);

describe('Attendance Scan API', () => {
  let dateSpy;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    if (dateSpy) {
      dateSpy.mockRestore();
      dateSpy = null;
    }
  });

  const setMockTime = (hours, minutes, dayOfWeek = 2) => {
    // 2026-07-07 is Tuesday (dayOfWeek: 0 = Sun, 1 = Mon, 2 = Tue, etc.)
    const dateStr = `2026-07-0${5 + dayOfWeek}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
    const targetDate = new Date(dateStr);
    dateSpy = jest.spyOn(global, 'Date').mockImplementation(() => targetDate);
  };

  it('should reject scans on holidays', async () => {
    setMockTime(8, 0); // 8:00 AM (Within Morning Window)
    Holiday.getByDate.mockReturnValue({ name: 'Independence Day', type: 'Government Holiday' });

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('School Holiday – QR Code is inactive today.');
  });

  it('should accept scans on holidays that have a Working Day Override', async () => {
    setMockTime(8, 0); // 8:00 AM (Within Morning Window)
    Holiday.getByDate.mockReturnValue({ name: 'Make up Day', type: 'Working Day Override' });
    Student.getByRfid.mockReturnValue({ id: 'S1', name: 'John', rfid: 'RFID100', parentPhone: '123' });
    Attendance.getByStudentIdAndDate.mockReturnValue(null);
    Attendance.create.mockReturnValue({});
    Student.update.mockReturnValue({ id: 'S1', name: 'John', status: 'Checked In' });

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.status).toBe('Checked In');
  });

  it('should reject scans outside morning and evening time windows', async () => {
    setMockTime(12, 0); // 12:00 PM (Outside windows)
    Holiday.getByDate.mockReturnValue(null);

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Invalid Scan Time');
  });

  it('should reject scans on Sunday even if in window', async () => {
    setMockTime(8, 0, 0); // Sunday 8:00 AM
    Holiday.getByDate.mockReturnValue(null);

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Invalid Scan Time');
  });

  it('should check in student during morning window', async () => {
    setMockTime(8, 0); // Tuesday 8:00 AM
    Holiday.getByDate.mockReturnValue(null);
    Student.getByRfid.mockReturnValue({ id: 'S1', name: 'John', rfid: 'RFID100', parentPhone: '123' });
    Attendance.getByStudentIdAndDate.mockReturnValue(null);
    Attendance.create.mockReturnValue({ id: 'rec1', studentId: 'S1', status: 'Checked In' });
    Student.update.mockReturnValue({ id: 'S1', name: 'John', status: 'Checked In' });

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.status).toBe('Checked In');
    expect(Attendance.create).toHaveBeenCalled();
  });

  it('should prevent double morning scan', async () => {
    setMockTime(8, 0); // Tuesday 8:00 AM
    Holiday.getByDate.mockReturnValue(null);
    Student.getByRfid.mockReturnValue({ id: 'S1', name: 'John', rfid: 'RFID100' });
    Attendance.getByStudentIdAndDate.mockReturnValue({ id: 'rec1', studentId: 'S1', timeIn: '08:00 AM', status: 'Checked In' });

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('QR Code already used');
  });

  it('should check out student during evening window', async () => {
    setMockTime(16, 30); // Tuesday 4:30 PM
    Holiday.getByDate.mockReturnValue(null);
    Student.getByRfid.mockReturnValue({ id: 'S1', name: 'John', rfid: 'RFID100', parentPhone: '123' });
    // Assume student was Checked In in morning
    Attendance.getByStudentIdAndDate.mockReturnValue({ id: 'rec1', studentId: 'S1', timeIn: '08:00 AM', status: 'Checked In' });
    Attendance.update.mockReturnValue({ id: 'rec1', studentId: 'S1', timeIn: '08:00 AM', timeOut: '04:30 PM', status: 'Checked Out' });
    Student.update.mockReturnValue({ id: 'S1', name: 'John', status: 'Checked Out' });

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.status).toBe('Checked Out');
    expect(Attendance.update).toHaveBeenCalled();
  });

  it('should prevent double evening scan', async () => {
    setMockTime(16, 30); // Tuesday 4:30 PM
    Holiday.getByDate.mockReturnValue(null);
    Student.getByRfid.mockReturnValue({ id: 'S1', name: 'John', rfid: 'RFID100' });
    Attendance.getByStudentIdAndDate.mockReturnValue({ id: 'rec1', studentId: 'S1', timeIn: '08:00 AM', timeOut: '04:30 PM', status: 'Checked Out' });

    const response = await request(app)
      .post('/api/attendance/scan')
      .send({ rfid: 'RFID100', busId: 'BUS01' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('QR Code already used');
  });
});
