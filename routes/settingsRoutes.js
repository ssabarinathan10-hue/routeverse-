const express = require('express');
const router = express.Router();
const { getDb } = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

// GET Twilio Settings (Admin restricted)
router.get('/twilio', authMiddleware, requireRole('admin'), (req, res) => {
  try {
    const db = getDb();
    
    // Query parameters
    const getSetting = (key) => {
      const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key);
      return row ? row.value : '';
    };

    const mode = getSetting('whatsapp_mode') || 'simulate';
    const sid = getSetting('twilio_account_sid') || '';
    const token = getSetting('twilio_auth_token') || '';
    const from = getSetting('twilio_whatsapp_from') || '';

    // Mask sensitive auth token (preserve display that it's configured)
    let maskedToken = '';
    if (token && token !== 'your_auth_token_here') {
      maskedToken = '••••••••••••••••';
    }

    res.json({
      success: true,
      settings: {
        whatsapp_mode: mode,
        twilio_account_sid: sid,
        twilio_auth_token: maskedToken,
        twilio_whatsapp_from: from
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving Twilio settings', error: err.message });
  }
});

// POST Twilio Settings (Admin restricted)
router.post('/twilio', authMiddleware, requireRole('admin'), (req, res) => {
  try {
    const db = getDb();
    const { whatsapp_mode, twilio_account_sid, twilio_auth_token, twilio_whatsapp_from } = req.body;

    if (!whatsapp_mode || !twilio_account_sid || !twilio_auth_token || !twilio_whatsapp_from) {
      return res.status(400).json({ success: false, message: 'All configuration settings fields are required.' });
    }

    const saveSetting = db.prepare('INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)');

    // Save mode, sid, and from
    saveSetting.run('whatsapp_mode', whatsapp_mode);
    saveSetting.run('twilio_account_sid', twilio_account_sid);
    saveSetting.run('twilio_whatsapp_from', twilio_whatsapp_from);

    // Only save auth token if it isn't the mask string
    if (twilio_auth_token !== '••••••••••••••••') {
      saveSetting.run('twilio_auth_token', twilio_auth_token);
    }

    res.json({ success: true, message: 'Twilio WhatsApp settings saved successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error saving Twilio settings', error: err.message });
  }
});

module.exports = router;
