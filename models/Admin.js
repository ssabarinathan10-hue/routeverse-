const { getDb } = require('../config/db');

const Admin = {
  getAll() {
    return getDb().prepare('SELECT * FROM admins').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM admins WHERE id = ?').get(id) || null;
  },

  getByEmail(email) {
    return getDb().prepare('SELECT * FROM admins WHERE email = ? COLLATE NOCASE').get(email) || null;
  },

  create(data) {
    if (!data.id) data.id = 'A' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    data.role = 'admin';
    data.createdAt = data.createdAt || new Date().toISOString();
    getDb().prepare(
      'INSERT INTO admins (id, email, password, name, role, schoolId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(data.id, data.email, data.password, data.name, data.role, data.schoolId || null, data.createdAt);
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      'UPDATE admins SET email=?, name=?, schoolId=?, createdAt=? WHERE id=?'
    ).run(merged.email, merged.name, merged.schoolId || null, merged.createdAt, id);
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM admins WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Admin;
