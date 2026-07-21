const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const { getDb } = require('../config/db');
const WebSocket = require('ws');

/**
 * GET /api/chat/drivers
 * Returns drivers list enriched with unread counts and live online statuses.
 */
router.get('/drivers', authMiddleware, (req, res) => {
  try {
    const { schoolId } = req.user;
    const wsServer = req.app.get('wsServer');
    
    const drivers = getDb().prepare('SELECT * FROM drivers WHERE schoolId = ?').all(schoolId);
    const buses = getDb().prepare('SELECT * FROM buses WHERE schoolId = ?').all(schoolId);
    const driverUsers = getDb().prepare('SELECT * FROM drivers_users WHERE schoolId = ?').all(schoolId);
    
    // Get unread message counts per driver
    const unreads = getDb().prepare(
      'SELECT driverId, COUNT(*) as count FROM chat_messages WHERE sender = "driver" AND status != "Read" GROUP BY driverId'
    ).all();
    const unreadMap = {};
    unreads.forEach(u => {
      unreadMap[u.driverId] = u.count;
    });

    const enriched = drivers.map(d => {
      const driverUser = driverUsers.find(du => du.driverId === d.id);
      const bus = driverUser ? buses.find(b => b.id === driverUser.assignedBusId) : null;
      
      const colors = ['#fbbf24', '#3b82f6', '#10b981', '#a78bfa', '#ef4444'];
      const hash = d.name.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
      const color = colors[hash % colors.length];
      
      const nameParts = d.name.split(' ');
      const initials = nameParts.map(p => p[0]).join('').toUpperCase().slice(0, 2);
      
      const isOnline = wsServer && wsServer.isDriverOnline(d.id);
      const status = isOnline ? 'online' : (d.status === 'On Route' ? 'busy' : 'offline');

      return {
        id: d.id,
        name: d.name,
        bus: bus ? `Bus ${bus.busNumber}` : 'No Bus',
        color: color,
        status: status,
        initials: initials,
        unread: unreadMap[d.id] || 0
      };
    });
    
    res.json({ success: true, drivers: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching chat drivers list', error: err.message });
  }
});

/**
 * GET /api/chat/:driverId
 * Returns all historical chat messages between admin and specified driver.
 */
router.get('/:driverId', authMiddleware, (req, res) => {
  try {
    const { driverId } = req.params;
    const messages = getDb().prepare(
      'SELECT * FROM chat_messages WHERE driverId = ? ORDER BY timestamp ASC'
    ).all(driverId);
    
    const formatted = messages.map(m => ({
      ...m,
      time: new Date(m.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }));
    
    res.json({ success: true, messages: formatted });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error fetching chat history', error: err.message });
  }
});

/**
 * POST /api/chat/read/:driverId
 * Marks all incoming messages from driver as 'Read'.
 */
router.post('/read/:driverId', authMiddleware, (req, res) => {
  try {
    const { driverId } = req.params;
    getDb().prepare(
      'UPDATE chat_messages SET status = "Read" WHERE driverId = ? AND sender = "driver" AND status != "Read"'
    ).run(driverId);
    
    // Broadcast chatReadReceipt to the driver so their screen updates their ticks to read
    const wsServer = req.app.get('wsServer');
    if (wsServer) {
      const sockets = wsServer.userSockets.get(driverId);
      if (sockets && sockets.size > 0) {
        sockets.forEach(s => {
          if (s.readyState === WebSocket.OPEN) {
            s.send(JSON.stringify({
              type: 'chatReadReceipt',
              data: { driverId }
            }));
          }
        });
      }
    }
    
    res.json({ success: true, message: 'Messages marked as read' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating read statuses', error: err.message });
  }
});

module.exports = router;
