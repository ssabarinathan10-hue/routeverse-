const Holiday = require('../models/Holiday');

const getHolidays = (req, res) => {
  try {
    const list = Holiday.getAll();
    res.json({ success: true, holidays: list });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error retrieving holidays' });
  }
};

const createHoliday = (req, res) => {
  try {
    const { name, date, type, description } = req.body;
    
    // Check duplicate date
    const existing = Holiday.getByDate(date);
    if (existing) {
      return res.status(400).json({ success: false, message: `A holiday is already scheduled on ${date}` });
    }

    const createdBy = req.user ? req.user.email : 'admin';
    const holiday = Holiday.create({
      name,
      date,
      type,
      description,
      createdBy
    });

    res.status(201).json({ success: true, message: 'Holiday created successfully', holiday });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error creating holiday', error: err.message });
  }
};

const updateHoliday = (req, res) => {
  try {
    const { id } = req.params;
    const { name, date, type, description } = req.body;

    const existing = Holiday.getById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Holiday not found' });
    }

    // Check date conflict with other holidays
    if (date !== existing.date) {
      const conflict = Holiday.getByDate(date);
      if (conflict) {
        return res.status(400).json({ success: false, message: `A holiday is already scheduled on ${date}` });
      }
    }

    const updated = Holiday.update(id, {
      name,
      date,
      type,
      description
    });

    res.json({ success: true, message: 'Holiday updated successfully', holiday: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error updating holiday', error: err.message });
  }
};

const deleteHoliday = (req, res) => {
  try {
    const { id } = req.params;
    const existing = Holiday.getById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Holiday not found' });
    }

    Holiday.delete(id);
    res.json({ success: true, message: 'Holiday deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error deleting holiday' });
  }
};

module.exports = {
  getHolidays,
  createHoliday,
  updateHoliday,
  deleteHoliday
};
