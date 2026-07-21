const request = require('supertest');
const app = require('../server');
const { getDb } = require('../config/db');
const Student = require('../models/Student');
const Holiday = require('../models/Holiday');
const ClassAttendance = require('../models/ClassAttendance');
const jwt = require('jsonwebtoken');

describe('Class Attendance QR Scan API', () => {
  let adminToken;
  let driverToken;
  let testStudent;

  beforeAll(async () => {
    adminToken = jwt.sign({ id: 'ADM001', role: 'admin', email: 'admin@test.org' }, process.env.JWT_SECRET || 'testsecret');
    driverToken = jwt.sign({ id: 'DRV001', role: 'driver', email: 'driver@test.org' }, process.env.JWT_SECRET || 'testsecret');
  });

  beforeEach(() => {
    const db = getDb();
    db.prepare('DELETE FROM class_attendance').run();
    db.prepare('DELETE FROM holidays').run();
    db.prepare('DELETE FROM students').run();

    testStudent = Student.create({
      id: 'S9901',
      name: 'John Classmate',
      grade: '5th Standard',
      rfid: 'RFID_CLASS_9901'
    });
  });

  afterEach(() => {
    const db = getDb();
    const today = new Date().toISOString().split('T')[0];
    db.prepare('DELETE FROM class_attendance WHERE date = ?').run(today);
    db.prepare('DELETE FROM holidays WHERE date = ?').run(today);
  });

  test('POST /api/class-attendance/scan requires Admin role', async () => {
    const res = await request(app)
      .post('/api/class-attendance/scan')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ studentId: testStudent.id });

    expect(res.statusCode).toBe(403);
    expect(res.body.success).toBe(false);
  });

  test('POST /api/class-attendance/scan successfully marks student Present', async () => {
    const res = await request(app)
      .post('/api/class-attendance/scan')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: testStudent.id });

    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.message).toContain('John Classmate');

    const today = new Date().toISOString().split('T')[0];
    const record = ClassAttendance.getByStudentIdAndDate(testStudent.id, today);
    expect(record).toBeDefined();
    expect(record.status).toBe('Present');
  });

  test('POST /api/class-attendance/scan prevents duplicate scans on the same day', async () => {
    // First scan
    await request(app)
      .post('/api/class-attendance/scan')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: testStudent.id });

    // Duplicate scan
    const res = await request(app)
      .post('/api/class-attendance/scan')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: testStudent.id });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('already marked Present for today');
  });

  test('POST /api/class-attendance/scan displays holiday inactive message when scanned on holiday', async () => {
    const today = new Date().toISOString().split('T')[0];
    Holiday.create({
      id: `HOL-${today}`,
      name: 'Independence Day',
      date: today,
      type: 'Government Holiday'
    });

    const res = await request(app)
      .post('/api/class-attendance/scan')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ studentId: testStudent.id });

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('School Holiday – Class Attendance is inactive today.');
  });
});
