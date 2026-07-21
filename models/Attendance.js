const { getDb } = require('../config/db');

const Attendance = {
  getAll() {
    return getDb().prepare('SELECT * FROM attendance').all();
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM attendance WHERE id = ?').get(id) || null;
  },

  getByStudentId(studentId) {
    return getDb().prepare('SELECT * FROM attendance WHERE studentId = ? ORDER BY date DESC').all(studentId);
  },

  getByStudentIdAndDate(studentId, date) {
    return getDb().prepare('SELECT * FROM attendance WHERE studentId = ? AND date = ?').get(studentId, date) || null;
  },

  getByBusId(busId) {
    return getDb().prepare('SELECT * FROM attendance WHERE busId = ?').all(busId);
  },

  create(data) {
    if (!data.id) data.id = `${data.date}-${data.studentId}`;
    getDb().prepare(
      `INSERT OR IGNORE INTO attendance (id, studentId, studentName, rfid, busId, date, timeIn, timeOut, status, verificationMethod, faceConfidence, absentMarkedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      data.id, data.studentId, data.studentName || '', data.rfid || '',
      data.busId || null, data.date, data.timeIn || null, data.timeOut || null,
      data.status || 'Absent', data.verificationMethod || null,
      data.faceConfidence || null, data.absentMarkedAt || null
    );
    return this.getById(data.id);
  },

  update(id, updates) {
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    getDb().prepare(
      `UPDATE attendance SET studentId=?, studentName=?, rfid=?, busId=?, date=?, timeIn=?,
       timeOut=?, status=?, verificationMethod=?, faceConfidence=?, absentMarkedAt=? WHERE id=?`
    ).run(
      merged.studentId, merged.studentName, merged.rfid, merged.busId, merged.date,
      merged.timeIn || null, merged.timeOut || null, merged.status,
      merged.verificationMethod || null, merged.faceConfidence || null,
      merged.absentMarkedAt || null, id
    );
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM attendance WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Attendance;
