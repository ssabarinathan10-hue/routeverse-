const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { getDb, readCollection, writeDocument, deleteDocument } = require('../config/db');
const bcrypt = require('bcryptjs');

/**
 * GET /api/drivers
 * Returns all drivers for the admin's school.
 */
router.get('/', authMiddleware, (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin' && role !== 'driver') {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }
    const drivers = getDb().prepare('SELECT * FROM drivers WHERE schoolId = ?').all(schoolId);
    // Augment with assigned bus info
    const buses = getDb().prepare('SELECT * FROM buses WHERE schoolId = ?').all(schoolId);
    const driverUsers = getDb().prepare('SELECT * FROM drivers_users WHERE schoolId = ?').all(schoolId);
    const enriched = drivers.map(d => {
      const driverUser = driverUsers.find(du => du.driverId === d.id);
      const bus = driverUser ? buses.find(b => b.id === driverUser.assignedBusId) : null;
      return {
        ...d,
        email: driverUser ? driverUser.email : null,
        assignedBusId: driverUser ? driverUser.assignedBusId : null,
        assignedBusNumber: bus ? bus.busNumber : null,
        driverUserId: driverUser ? driverUser.id : null
      };
    });
    res.json({ success: true, drivers: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching drivers', error: err.message });
  }
});

/**
 * POST /api/drivers
 * Admin only: Register a new driver profile + optional login account.
 */
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can register drivers' });
    }
    const { name, phone, license, status, email, password, assignedBusId } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Driver name and phone are required' });
    }

    const driverId = 'D' + Date.now();
    getDb().prepare(
      'INSERT INTO drivers (id, schoolId, name, phone, license, status) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(driverId, schoolId, name, phone, license || '', status || 'Active');

    let driverUser = null;
    if (email && password) {
      // Check if email already exists
      const existing = getDb().prepare('SELECT id FROM drivers_users WHERE email = ? COLLATE NOCASE').get(email);
      if (existing) {
        return res.status(400).json({ success: false, message: 'Email already registered' });
      }
      const hashedPwd = await bcrypt.hash(password, 10);
      const userId = 'U' + Date.now();
      getDb().prepare(
        'INSERT INTO drivers_users (id, email, password, name, role, schoolId, driverId, assignedBusId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(userId, email, hashedPwd, name, 'driver', schoolId, driverId, assignedBusId || null, new Date().toISOString());
      driverUser = { id: userId, email };
    }

    const driver = getDb().prepare('SELECT * FROM drivers WHERE id = ?').get(driverId);
    res.status(201).json({ success: true, message: 'Driver registered successfully', driver, driverUser });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error registering driver', error: err.message });
  }
});

/**
 * PUT /api/drivers/:id
 * Admin only: Update driver profile.
 */
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can update drivers' });
    }
    const driver = getDb().prepare('SELECT * FROM drivers WHERE id = ? AND schoolId = ?').get(req.params.id, schoolId);
    if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });

    const { name, phone, license, status, assignedBusId } = req.body;
    getDb().prepare(
      'UPDATE drivers SET name=?, phone=?, license=?, status=? WHERE id=?'
    ).run(name || driver.name, phone || driver.phone, license || driver.license, status || driver.status, req.params.id);

    // Update bus assignment if provided
    if (assignedBusId !== undefined) {
      getDb().prepare('UPDATE drivers_users SET assignedBusId=? WHERE driverId=?').run(assignedBusId, req.params.id);
    }

    const updated = getDb().prepare('SELECT * FROM drivers WHERE id = ?').get(req.params.id);
    res.json({ success: true, message: 'Driver updated', driver: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating driver', error: err.message });
  }
});

/**
 * DELETE /api/drivers/:id
 * Admin only: Remove a driver profile.
 */
router.delete('/:id', authMiddleware, (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can delete drivers' });
    }
    const driver = getDb().prepare('SELECT * FROM drivers WHERE id = ? AND schoolId = ?').get(req.params.id, schoolId);
    if (!driver) return res.status(404).json({ success: false, message: 'Driver not found' });

    getDb().prepare('DELETE FROM drivers_users WHERE driverId = ?').run(req.params.id);
    getDb().prepare('DELETE FROM drivers WHERE id = ?').run(req.params.id);

    res.json({ success: true, message: 'Driver deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error deleting driver', error: err.message });
  }
});

/**
 * POST /api/drivers/assign-bus
 * Admin only: Assign a driver to a bus.
 */
router.post('/assign-bus', authMiddleware, (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can assign buses' });
    }
    const { driverId, busId } = req.body;
    if (!driverId || !busId) {
      return res.status(400).json({ success: false, message: 'driverId and busId are required' });
    }

    // Update bus record
    getDb().prepare('UPDATE buses SET driverId = ? WHERE id = ? AND schoolId = ?').run(driverId, busId, schoolId);
    // Update driver_user assignment
    getDb().prepare('UPDATE drivers_users SET assignedBusId = ? WHERE driverId = ?').run(busId, driverId);

    res.json({ success: true, message: `Driver ${driverId} assigned to bus ${busId}` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error assigning bus', error: err.message });
  }
});

module.exports = router;
