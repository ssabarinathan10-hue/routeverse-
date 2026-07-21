const { getDb } = require('../config/db');

const Notification = {
  getAll() {
    return getDb().prepare('SELECT * FROM notifications ORDER BY sentAt DESC').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM notifications WHERE id = ?').get(id) || null;
  },

  getByParentEmail(email) {
    return getDb().prepare('SELECT * FROM notifications WHERE parentEmail = ? COLLATE NOCASE ORDER BY sentAt DESC').all(email);
  },

  getByBusId(busId) {
    return getDb().prepare('SELECT * FROM notifications WHERE busId = ? ORDER BY sentAt DESC').all(busId);
  },

  create(data) {
    if (!data.id) data.id = 'N' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    data.createdAt = data.createdAt || new Date().toISOString();
    data.sentAt = data.sentAt || data.createdAt;
    getDb().prepare(
      `INSERT INTO notifications (id, studentId, studentName, parentPhone, parentEmail, busId, type, title, body, status, messageId, sentAt, createdAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      data.id, data.studentId || null, data.studentName || '',
      data.parentPhone || '', data.parentEmail || '',
      data.busId || null, data.type || 'info',
      data.title || '', data.body || '',
      data.status || '', data.messageId || null,
      data.sentAt, data.createdAt
    );
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      'UPDATE notifications SET title=?, body=?, status=?, sentAt=? WHERE id=?'
    ).run(merged.title, merged.body, merged.status, merged.sentAt, id);
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM notifications WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Notification;
