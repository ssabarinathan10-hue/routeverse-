const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { readCollection } = require('../config/db');

/**
 * GET /api/data/buses
 * Returns buses scoped to the authenticated user's school.
 * - admin/driver: only their schoolId's buses
 * - parent: only the bus assigned to their child
 */
router.get('/buses', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, email } = req.user;
    const allBuses = readCollection('buses');

    let buses;
    if (role === 'admin' || role === 'driver') {
      buses = allBuses.filter(b => b.schoolId === schoolId);
    } else if (role === 'parent') {
      const allStudents = readCollection('students');
      const myChildren = allStudents.filter(s => s.parentEmail === email);
      const myBusIds = new Set(myChildren.map(s => s.busId));
      buses = allBuses.filter(b => myBusIds.has(b.id));
    } else {
      buses = [];
    }

    res.json({ success: true, buses });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching buses', error: err.message });
  }
});

/**
 * GET /api/data/students
 * Returns students scoped to the authenticated user.
 * - admin/driver: only their school's students
 * - parent: only their own children (matched by parentEmail)
 */
router.get('/students', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, email } = req.user;
    const allStudents = readCollection('students');

    let students;
    if (role === 'admin' || role === 'driver') {
      students = allStudents.filter(s => s.schoolId === schoolId);
    } else if (role === 'parent') {
      students = allStudents.filter(s => s.parentEmail === email);
    } else {
      students = [];
    }

    res.json({ success: true, students });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching students', error: err.message });
  }
});

/**
 * POST /api/data/students
 * Admin only: Register a new student
 */
router.post('/students', authMiddleware, (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can register students' });
    }

    const { writeDocument } = require('../config/db');
    const { name, rfid, age, grade, parentPhone, parentEmail, busId, address, gender } = req.body;
    if (!name || !rfid || !parentPhone) {
      return res.status(400).json({ success: false, message: 'Name, RFID, and Parent Phone are required' });
    }

    const students = readCollection('students');
    if (students.find(s => s.rfid === rfid)) {
      return res.status(400).json({ success: false, message: 'RFID already assigned to another student' });
    }

    const newId = 'S' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    const newStudent = {
      id: newId,
      schoolId,
      name, rfid,
      age: parseInt(age) || 0,
      grade: grade || 'Unassigned',
      parentPhone,
      parentEmail: parentEmail || '',
      busId: (busId === 'Unassigned' || !busId) ? null : busId,
      address: address || '',
      gender: gender || 'female',
      status: 'Checked Out'
    };

    writeDocument('students', newId, newStudent);
    res.status(201).json({ success: true, message: 'Student registered successfully', student: newStudent });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error registering student', error: err.message });
  }
});

/**
 * GET /api/data/attendance
 * Returns attendance scoped to user.
 */
router.get('/attendance', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, email } = req.user;
    const allAttendance = readCollection('attendance');
    const allStudents = readCollection('students');

    let logs;
    if (role === 'admin' || role === 'driver') {
      const schoolStudentIds = new Set(
        allStudents.filter(s => s.schoolId === schoolId).map(s => s.id)
      );
      logs = allAttendance.filter(a => schoolStudentIds.has(a.studentId));
    } else if (role === 'parent') {
      const myChildIds = new Set(
        allStudents.filter(s => s.parentEmail === email).map(s => s.id)
      );
      logs = allAttendance.filter(a => myChildIds.has(a.studentId));
    } else {
      logs = [];
    }

    // Sort most recent first
    logs = logs.sort((a, b) => b.id.localeCompare(a.id));
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching attendance', error: err.message });
  }
});

/**
 * GET /api/data/notifications
 * Returns notifications scoped to user.
 */
router.get('/notifications', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, email } = req.user;
    const allNotifications = readCollection('notifications');
    const allStudents = readCollection('students');

    let notifications;
    if (role === 'admin') {
      const schoolStudentIds = new Set(
        allStudents.filter(s => s.schoolId === schoolId).map(s => s.id)
      );
      notifications = allNotifications.filter(n => schoolStudentIds.has(n.studentId));
    } else if (role === 'parent') {
      notifications = allNotifications.filter(n => n.parentEmail === email);
    } else if (role === 'driver') {
      const buses = readCollection('buses');
      const myBusIds = new Set(buses.filter(b => b.schoolId === schoolId).map(b => b.id));
      notifications = allNotifications.filter(n => myBusIds.has(n.busId));
    } else {
      notifications = [];
    }

    notifications = notifications.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
    res.json({ success: true, notifications });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching notifications', error: err.message });
  }
});

/**
 * POST /api/data/notifications
 * Creates a new notification (broadcast)
 */
router.post('/notifications', authMiddleware, (req, res) => {
  try {
    const { role } = req.user;
    if (role !== 'admin' && role !== 'driver') {
      return res.status(403).json({ success: false, message: 'Only admins and drivers can send broadcasts' });
    }

    const { writeDocument } = require('../config/db');
    const { title, body, type, studentName, busId } = req.body;
    
    const newId = 'N' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    const newNotification = {
      id: newId,
      title,
      body,
      type: type || 'info',
      studentName: studentName || 'Broadcast',
      busId: busId || 'Dispatch',
      sentAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    };

    writeDocument('notifications', newId, newNotification);
    res.status(201).json({ success: true, message: 'Broadcast sent', notification: newNotification });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error sending broadcast', error: err.message });
  }
});

/**
 * PUT /api/data/buses/:id/routes
 * Updates the routePoints for a given bus
 */
router.put('/buses/:id/routes', authMiddleware, (req, res) => {
  try {
    const { role } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can modify routes' });
    }

    const { getDb } = require('../config/db');
    const { routesData } = req.body;
    
    getDb().prepare('UPDATE buses SET routePoints = ? WHERE id = ?').run(
      JSON.stringify(routesData || []), req.params.id
    );

    res.json({ success: true, message: 'Route updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating route', error: err.message });
  }
});

/**
 * GET /api/data/schools
 * Returns schools visible to this user.
 */
router.get('/schools', authMiddleware, (req, res) => {
  try {
    const { role, schoolId } = req.user;
    const allSchools = readCollection('schools');

    let schools;
    if (role === 'admin' || role === 'driver') {
      schools = allSchools.filter(s => s.id === schoolId);
    } else {
      schools = allSchools;
    }

    res.json({ success: true, schools });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching schools', error: err.message });
  }
});

/**
 * GET /api/data/dashboard
 * Returns key stats scoped to the user.
 */
router.get('/dashboard', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, email } = req.user;
    const allBuses = readCollection('buses');
    const allStudents = readCollection('students');
    const allAttendance = readCollection('attendance');

    let buses, students, attendance;

    if (role === 'admin' || role === 'driver') {
      buses = allBuses.filter(b => b.schoolId === schoolId);
      students = allStudents.filter(s => s.schoolId === schoolId);
      const studentIds = new Set(students.map(s => s.id));
      attendance = allAttendance.filter(a => studentIds.has(a.studentId));
    } else if (role === 'parent') {
      const myChildren = allStudents.filter(s => s.parentEmail === email);
      const myBusIds = new Set(myChildren.map(s => s.busId));
      buses = allBuses.filter(b => myBusIds.has(b.id));
      students = myChildren;
      const childIds = new Set(myChildren.map(s => s.id));
      attendance = allAttendance.filter(a => childIds.has(a.studentId));
    } else {
      buses = []; students = []; attendance = [];
    }

    res.json({
      success: true,
      activeBuses: buses.filter(b => b.status === 'On Route').length,
      totalStudents: students.length,
      checkedIn: students.filter(s => s.status === 'Checked In').length,
      absent: students.filter(s => s.status === 'Absent').length
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching dashboard stats', error: err.message });
  }
});

module.exports = router;
