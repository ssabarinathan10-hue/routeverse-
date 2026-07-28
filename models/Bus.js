const { getDb } = require('../config/db');

const Bus = {
  _parse(row) {
    if (!row) return null;
    return { ...row, routePoints: JSON.parse(row.routePoints || '[]') };
  },

  getAll() {
    return getDb().prepare('SELECT * FROM buses').all().map(r => this._parse(r));
  },

  getById(id) {
    return this._parse(getDb().prepare('SELECT * FROM buses WHERE id = ?').get(id));
  },

  create(data) {
    if (!data.id) data.id = 'BUS' + Date.now() + Math.floor(1000 + Math.random() * 9000);
    const routePoints = typeof data.routePoints === 'string' ? data.routePoints : JSON.stringify(data.routePoints || []);
    getDb().prepare(
      `INSERT INTO buses (id, schoolId, busNumber, plateNumber, driverId, capacity, status, speed, latitude, longitude, currentRouteIndex, routePoints)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      data.id, data.schoolId || null, data.busNumber || '', data.plateNumber || '',
      data.driverId || null, data.capacity || 30, data.status || 'Idle',
      data.speed || 0, data.latitude || 0, data.longitude || 0,
      data.currentRouteIndex || 0, routePoints
    );
    return this.getById(data.id);
  },

  update(id, updates) {
    console.log("BUS UPDATE DATA:", id, updates);
    const existing = this.getById(id);
    if (!existing) return null;
    const merged = { ...existing, ...updates };
    const routePoints = typeof merged.routePoints === 'string' ? merged.routePoints : JSON.stringify(merged.routePoints || []);
    getDb().prepare(
      `UPDATE buses SET schoolId=?, busNumber=?, plateNumber=?, driverId=?, capacity=?,
       status=?, speed=?, latitude=?, longitude=?, currentRouteIndex=?, routePoints=? WHERE id=?`
    ).run(
      merged.schoolId || null, merged.busNumber, merged.plateNumber,
      merged.driverId || null, merged.capacity, merged.status,
      merged.speed, merged.latitude, merged.longitude,
      merged.currentRouteIndex, routePoints, id
    );
    return this.getById(id);
  },

  delete(id) {
    const result = getDb().prepare('DELETE FROM buses WHERE id = ?').run(id);
    return result.changes > 0;
  }
};

module.exports = Bus;
