const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { getDb } = require('../config/db');

/**
 * Helper to perform WhatsApp broadcasting for a single bus
 */
async function broadcastBusDelay({ schoolId, busId, reason, customMessage, expectedArrival }) {
  const bus = getDb().prepare('SELECT * FROM buses WHERE id = ?').get(busId);
  if (!bus) throw new Error(`Bus ${busId} not found`);

  // Get all students on this bus
  const students = schoolId
    ? getDb().prepare('SELECT * FROM students WHERE busId = ? AND schoolId = ?').all(busId, schoolId)
    : getDb().prepare('SELECT * FROM students WHERE busId = ?').all(busId);
  const parentPhones = [...new Set(students.map(s => s.parentPhone).filter(Boolean))];

  // Build WhatsApp message
  const displayReason = reason === 'Other' || reason === 'Custom' ? (customMessage || 'unforeseen circumstances') : reason;
  const message = `🚍 *RouteVerse Bus Delay Alert*\nDear Parent,\nDue to *${displayReason}*, *Bus ${bus.busNumber}* is delayed. The expected arrival time is *${expectedArrival}*. We apologize for the inconvenience and appreciate your patience.\n— RouteVerse School Transport`;

  // Try to send via WhatsApp service if available
  let whatsappSent = 0;
  try {
    const whatsappService = require('../services/whatsappService');
    if (whatsappService && typeof whatsappService.sendMessage === 'function') {
      for (const phone of parentPhones) {
        const normalizedPhone = phone.replace(/\D/g, '');
        await whatsappService.sendMessage(normalizedPhone, message);
        whatsappSent++;
      }
    }
  } catch (waErr) {
    console.warn('[Delay] WhatsApp service not available, logging only:', waErr.message);
  }

  // Record in delay_history
  const histId = 'DH' + Date.now() + Math.floor(Math.random() * 1000);
  getDb().prepare(
    `INSERT INTO delay_history (id, schoolId, busId, busNumber, reason, customMessage, expectedArrival, sentAt, deliveryStatus, parentCount)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    histId, schoolId || bus.schoolId || null, busId, bus.busNumber, reason, customMessage || null,
    expectedArrival, new Date().toISOString(),
    whatsappSent > 0 ? 'Sent' : 'Logged', parentPhones.length
  );

  // Update bus status to 'Delayed' in database
  getDb().prepare('UPDATE buses SET status = ? WHERE id = ?').run('Delayed', busId);

  return { busNumber: bus.busNumber, parentCount: parentPhones.length, whatsappSent };
}

/**
 * GET /api/delay/requests
 * Returns all delay requests (filtered by role and school).
 */
router.get('/requests', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, userId } = req.user;
    let requests;

    if (role === 'admin') {
      requests = getDb().prepare('SELECT * FROM delay_requests WHERE schoolId = ? ORDER BY createdAt DESC').all(schoolId);
    } else if (role === 'driver') {
      // Find driver profile first
      const driverUser = getDb().prepare('SELECT driverId FROM drivers_users WHERE id = ?').get(userId);
      const driverId = driverUser ? driverUser.driverId : '';
      requests = getDb().prepare('SELECT * FROM delay_requests WHERE driverId = ? ORDER BY createdAt DESC').all(driverId);
    } else {
      return res.status(403).json({ success: false, message: 'Unauthorized access' });
    }

    res.json({ success: true, requests });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving delay requests', error: err.message });
  }
});

/**
 * GET /api/delay/history
 * Returns delay history broadcast records.
 */
router.get('/history', authMiddleware, (req, res) => {
  try {
    const { schoolId } = req.user;
    const history = getDb().prepare('SELECT * FROM delay_history WHERE schoolId = ? ORDER BY sentAt DESC').all(schoolId);
    res.json({ success: true, history });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving delay history', error: err.message });
  }
});

/**
 * POST /api/delay/report
 * Drivers: Report a new bus delay.
 */
router.post('/report', authMiddleware, (req, res) => {
  try {
    const { role, schoolId, userId, name } = req.user;
    if (role !== 'driver') {
      return res.status(403).json({ success: false, message: 'Only drivers can report delays' });
    }

    const { busId, reason, customMessage, expectedArrival } = req.body;
    if (!busId || !reason || !expectedArrival) {
      return res.status(400).json({ success: false, message: 'Bus ID, reason, and expected arrival time are required' });
    }

    // Get driver details
    const driverUser = getDb().prepare('SELECT driverId FROM drivers_users WHERE id = ?').get(userId);
    if (!driverUser) {
      return res.status(400).json({ success: false, message: 'Driver profile not found' });
    }

    // Get bus details
    const bus = getDb().prepare('SELECT busNumber FROM buses WHERE id = ?').get(busId);
    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found' });
    }

    const requestId = 'DRQ' + Date.now();
    getDb().prepare(`
      INSERT INTO delay_requests (id, schoolId, busId, busNumber, driverId, driverName, reason, customMessage, expectedArrival, status, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
    `).run(requestId, schoolId, busId, bus.busNumber, driverUser.driverId, name, reason, customMessage || '', expectedArrival, new Date().toISOString());

    res.status(201).json({ success: true, message: 'Delay reported to Admin for review successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error reporting delay', error: err.message });
  }
});

/**
 * POST /api/delay/requests/:id/respond
 * Admin: Approve/Respond to driver delay request.
 */
router.post('/requests/:id/respond', authMiddleware, async (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can review delay requests' });
    }

    const { status, customMessage } = req.body;
    if (!status || (status !== 'Approved' && status !== 'Rejected')) {
      return res.status(400).json({ success: false, message: 'Invalid status response' });
    }

    const request = getDb().prepare('SELECT * FROM delay_requests WHERE id = ? AND schoolId = ?').get(req.params.id, schoolId);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Delay request not found' });
    }

    getDb().prepare('UPDATE delay_requests SET status = ?, updatedAt = ? WHERE id = ?')
      .run(status, new Date().toISOString(), req.params.id);

    if (status === 'Approved') {
      // Broadcast delay to parents
      await broadcastBusDelay({
        schoolId,
        busId: request.busId,
        reason: request.reason,
        customMessage: customMessage || request.customMessage,
        expectedArrival: request.expectedArrival
      });
    }

    res.json({ success: true, message: `Delay request has been ${status.toLowerCase()} and processed.` });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error responding to delay request', error: err.message });
  }
});

/**
 * POST /api/delay/broadcast
 * Admin: Direct delay broadcast.
 */
router.post('/broadcast', authMiddleware, async (req, res) => {
  try {
    const { role, schoolId } = req.user;
    if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only admins can broadcast delay alerts' });
    }

    const { busId, delayMinutes, reason } = req.body;
    if (!busId || !delayMinutes) {
      return res.status(400).json({ success: false, message: 'Bus ID and delay minutes are required' });
    }

    const expectedArrival = new Date(Date.now() + delayMinutes * 60 * 1000).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    const result = await broadcastBusDelay({
      schoolId,
      busId,
      reason: reason || 'Delay',
      customMessage: `Delayed by ${delayMinutes} minutes due to traffic.`,
      expectedArrival
    });

    res.json({ success: true, message: `WhatsApp delay notification sent to ${result.parentCount} parents.`, result });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error broadcasting delay', error: err.message });
  }
});

module.exports = router;
