const { getDb } = require('../config/db');

const ClassAttendance = {
  getAll() {
    return getDb().prepare('SELECT * FROM class_attendance').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM class_attendance WHERE id = ?').get(id) || null;
  },

  getByDate(date) {
    return getDb().prepare('SELECT * FROM class_attendance WHERE date = ?').all(date);
  },

  getByStudentIdAndDate(studentId, date) {
    return getDb().prepare('SELECT * FROM class_attendance WHERE studentId = ? AND date = ?').get(studentId, date) || null;
  },

  getByClassAndDate(className, date) {
    return getDb().prepare('SELECT * FROM class_attendance WHERE class = ? AND date = ?').all(className, date);
  },

  create(data) {
    if (!data.id) data.id = `${data.date}-${data.studentId}`;
    getDb().prepare(
      `INSERT OR IGNORE INTO class_attendance (id, studentId, studentName, class, date, checkInTime, checkOutTime, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      data.id, data.studentId, data.studentName, data.class, data.date,
      data.checkInTime || null, data.checkOutTime || null, data.status || 'Absent'
    );
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      `UPDATE class_attendance SET studentId=?, studentName=?, class=?, date=?,
       checkInTime=?, checkOutTime=?, status=? WHERE id=?`
    ).run(
      merged.studentId, merged.studentName, merged.class, merged.date,
      merged.checkInTime || null, merged.checkOutTime || null, merged.status, id
    );
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM class_attendance WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = ClassAttendance;
