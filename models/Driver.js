const { getDb } = require('../config/db');

const Driver = {
  getAll() {
    return getDb().prepare('SELECT * FROM drivers').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM drivers WHERE id = ?').get(id) || null;
  },

  create(data) {
    if (!data.id) data.id = 'D' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    getDb().prepare(
      'INSERT INTO drivers (id, schoolId, name, phone, license, status) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(data.id, data.schoolId || null, data.name, data.phone || '', data.license || '', data.status || 'Active');
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      'UPDATE drivers SET schoolId=?, name=?, phone=?, license=?, status=? WHERE id=?'
    ).run(merged.schoolId || null, merged.name, merged.phone, merged.license, merged.status, id);
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM drivers WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Driver;
