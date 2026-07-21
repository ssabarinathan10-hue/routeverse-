// Legacy User model — delegates to role-specific models
const Admin = require('./Admin');
const Parent = require('./Parent');
const DriverUser = require('./DriverUser');

const User = {
  getAll() {
    return [
      ...Admin.getAll(),
      ...Parent.getAll(),
      ...DriverUser.getAll()
    ];
  },

  getById(id) {
    return Admin.getById(id) || Parent.getById(id) || DriverUser.getById(id) || null;
  },

  getByEmail(email) {
    return Admin.getByEmail(email) || Parent.getByEmail(email) || DriverUser.getByEmail(email) || null;
  },

  create(data) {
    if (data.role === 'admin') return Admin.create(data);
    if (data.role === 'parent') return Parent.create(data);
    if (data.role === 'driver') return DriverUser.create(data);
    throw new Error('Invalid role for User.create');
  },

  update(id, updates) {
    const user = this.getById(id);
    if (!user) return null;
    if (user.role === 'admin') return Admin.update(id, updates);
    if (user.role === 'parent') return Parent.update(id, updates);
    if (user.role === 'driver') return DriverUser.update(id, updates);
    return null;
  },

  delete(id) {
    const user = this.getById(id);
    if (!user) return false;
    if (user.role === 'admin') return Admin.delete(id);
    if (user.role === 'parent') return Parent.delete(id);
    if (user.role === 'driver') return DriverUser.delete(id);
    return false;
  }
};

module.exports = User;
