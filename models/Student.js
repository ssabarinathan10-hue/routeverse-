const { getDb } = require('../config/db');

const Student = {
  getAll() {
    return getDb().prepare('SELECT * FROM students').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM students WHERE id = ?').get(id) || null;
  },

  getByRfid(rfid) {
    return getDb().prepare('SELECT * FROM students WHERE rfid = ?').get(rfid) || null;
  },

  getByParentEmail(email) {
    return getDb().prepare('SELECT * FROM students WHERE parentEmail = ? COLLATE NOCASE').all(email);
  },

  getByBusId(busId) {
    return getDb().prepare('SELECT * FROM students WHERE busId = ?').all(busId);
  },

  create(data) {
    if (!data.id) data.id = 'S' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    getDb().prepare(
      `INSERT INTO students (id, schoolId, rfid, name, age, grade, parentPhone, parentEmail, busId, status, address, gender)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      data.id, data.schoolId || null, data.rfid, data.name,
      data.age || 0, data.grade || 'Unassigned', data.parentPhone || '',
      data.parentEmail || '', data.busId || null, data.status || 'Checked Out',
      data.address || '', data.gender || 'other'
    );
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      `UPDATE students SET schoolId=?, rfid=?, name=?, age=?, grade=?, parentPhone=?,
       parentEmail=?, busId=?, status=?, address=?, gender=?, lastVerifiedBy=?, lastVerifiedAt=? WHERE id=?`
    ).run(
      merged.schoolId || null, merged.rfid, merged.name, merged.age,
      merged.grade, merged.parentPhone, merged.parentEmail, merged.busId,
      merged.status, merged.address, merged.gender,
      merged.lastVerifiedBy || null, merged.lastVerifiedAt || null, id
    );
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM students WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Student;
