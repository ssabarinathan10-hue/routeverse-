const { readCollection, writeDocument, deleteDocument } = require('../config/db');

const School = {
  getAll() {
    return readCollection('schools');
  },

  getById(id) {
    const schools = this.getAll();
    return schools.find(s => s.id === id);
  },

  create(schoolData) {
    if (!schoolData.id) {
      schoolData.id = 'SCH' + Math.floor(10 + Math.random() * 90);
    }
    return writeDocument('schools', schoolData.id, schoolData);
  },

  update(id, updatedData) {
    const existing = this.getById(id);
    if (!existing) return null;
    const finalData = { ...existing, ...updatedData };
    return writeDocument('schools', id, finalData);
  },

  delete(id) {
    return deleteDocument('schools', id);
  }
};

module.exports = School;
