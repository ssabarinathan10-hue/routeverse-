const { getDb } = require('../config/db');

const DriverUser = {
  getAll() {
    return getDb().prepare('SELECT * FROM drivers_users').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM drivers_users WHERE id = ?').get(id) || null;
  },

  getByEmail(email) {
    return getDb().prepare('SELECT * FROM drivers_users WHERE email = ? COLLATE NOCASE').get(email) || null;
  },

  create(data) {
    if (!data.id) data.id = 'DU' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    data.role = 'driver';
    data.createdAt = data.createdAt || new Date().toISOString();
    getDb().prepare(
      'INSERT INTO drivers_users (id, email, password, name, role, schoolId, driverId, assignedBusId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(data.id, data.email, data.password, data.name, data.role, data.schoolId || null, data.driverId || null, data.assignedBusId || null, data.createdAt);
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      'UPDATE drivers_users SET email=?, name=?, schoolId=?, driverId=?, assignedBusId=? WHERE id=?'
    ).run(merged.email, merged.name, merged.schoolId || null, merged.driverId || null, merged.assignedBusId || null, id);
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM drivers_users WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = DriverUser;
