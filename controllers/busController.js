const Bus = require('../models/Bus');
const Driver = require('../models/Driver');

const DriverUser = require('../models/DriverUser');
const Student = require('../models/Student');

exports.getAllBuses = (req, res) => {
  try {
    let buses = Bus.getAll();
    const drivers = Driver.getAll();
    const user = req.user;

    if (user.role === 'parent') {
      const students = Student.getAll().filter(s => s.parentEmail === user.email);
      const parentBusIds = [...new Set(students.map(s => s.busId))];
      buses = buses.filter(b => parentBusIds.includes(b.id));
    } else if (user.role === 'driver') {
      const driverUser = DriverUser.getByEmail(user.email);
      if (driverUser && driverUser.assignedBusId) {
        buses = buses.filter(b => b.id === driverUser.assignedBusId);
      } else {
        buses = [];
      }
    }

    // Map driver details to their respective buses
    const busesWithDrivers = buses.map(bus => {
      const driver = drivers.find(d => d.id === bus.driverId);
      return { ...bus, driver };
    });

    res.json({ success: true, buses: busesWithDrivers });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error retrieving buses', error: err.message });
  }
};

exports.getBusById = (req, res) => {
  try {
    const bus = Bus.getById(req.params.id);
    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found' });
    }
    const driver = Driver.getById(bus.driverId);
    res.json({ success: true, bus: { ...bus, driver } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error retrieving bus details' });
  }
};

exports.updateBusGps = (req, res) => {
  try {
    const { latitude, longitude, speed, status } = req.body;
    const bus = Bus.getById(req.params.id);
    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found' });
    }

    const updated = Bus.update(req.params.id, {
      latitude: parseFloat(latitude),
      longitude: parseFloat(longitude),
      speed: parseInt(speed) || 0,
      status: status || bus.status
    });

    res.json({ success: true, message: 'GPS updated successfully', bus: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating GPS data' });
  }
};

// Create a new bus
exports.createBus = (req, res) => {
  try {
    const busData = req.body || {};
    const created = Bus.create(busData);
    res.status(201).json({ success: true, message: 'Bus created', bus: created });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error creating bus' });
  }
};

// Update existing bus
exports.updateBus = (req, res) => {
  try {
    const updated = Bus.update(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Bus not found' });
    res.json({ success: true, message: 'Bus updated', bus: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating bus' });
  }
};

// Delete a bus
exports.deleteBus = (req, res) => {
  try {
    const removed = Bus.delete(req.params.id);
    if (!removed) return res.status(404).json({ success: false, message: 'Bus not found' });
    res.json({ success: true, message: 'Bus deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error deleting bus' });
  }
};
