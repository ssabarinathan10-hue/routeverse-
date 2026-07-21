const { getDb } = require('../config/db');

const Holiday = {
  getAll() {
    return getDb().prepare('SELECT * FROM holidays ORDER BY date ASC').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM holidays WHERE id = ?').get(id) || null;
  },

  getByDate(date) {
    return getDb().prepare('SELECT * FROM holidays WHERE date = ?').get(date) || null;
  },

  create(data) {
    if (!data.id) data.id = 'H' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    const now = new Date().toISOString();
    getDb().prepare(
      `INSERT INTO holidays (id, name, date, type, description, createdBy, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      data.id,
      data.name,
      data.date,
      data.type,
      data.description || '',
      data.createdBy || 'system',
      data.createdAt || now,
      data.updatedAt || now
    );
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    const now = new Date().toISOString();
    getDb().prepare(
      `UPDATE holidays SET name = ?, date = ?, type = ?, description = ?, updatedAt = ? WHERE id = ?`
    ).run(
      merged.name,
      merged.date,
      merged.type,
      merged.description || '',
      now,
      id
    );
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM holidays WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Holiday;
