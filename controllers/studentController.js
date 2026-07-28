const Student = require('../models/Student');

const DriverUser = require('../models/DriverUser');

exports.getAllStudents = (req, res) => {
  try {
    let students = Student.getAll();
    const user = req.user;

    if (user.role === 'parent') {
      students = students.filter(s => s.parentEmail === user.email);
    } else if (user.role === 'driver') {
      const driver = DriverUser.getByEmail(user.email);
      if (driver && driver.assignedBusId) {
        students = students.filter(s => s.busId === driver.assignedBusId);
      } else {
        students = []; // No assigned bus, see no students
      }
    }
    // admins see all

    res.json({ success: true, students });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error retrieving student roster' });
  }
};

exports.registerStudent = (req, res) => {
  try {
    const { name, rfid, age, grade, parentPhone, parentEmail, busId, address, gender } = req.body;
    if (!name || !rfid || !parentPhone) {
      return res.status(400).json({ success: false, message: 'Student Name, RFID, and Parent Contact are required' });
    }

    // Check if RFID already exists
    const duplicate = Student.getByRfid(rfid);
    if (duplicate) {
      return res.status(400).json({ success: false, message: 'RFID card is already assigned to another student' });
    }

    const newStudent = Student.create({
      name,
      rfid,
      age: parseInt(age) || 0,
      grade: grade || 'Unassigned',
      parentPhone,
      parentEmail: parentEmail || '',
      busId: (busId === 'Unassigned' || !busId) ? null : busId,
      address: address || 'Not Provided',
      gender: gender || 'female',
      status: 'Checked Out' // default
    });

    res.status(201).json({ success: true, message: 'Student registered successfully', student: newStudent });
  } catch (error) {
    console.log(error);
    res.status(500).json({
        success: false,
        message: error.message
    });
}
};

exports.getStudentById = (req, res) => {
  try {
    const student = Student.getById(req.params.id);
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
    res.json({ success: true, student });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving student' });
  }
};

exports.getStudentByRfid = (req, res) => {
  try {
    const student = Student.getByRfid(req.params.rfid);
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
    res.json({ success: true, student });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving student by RFID' });
  }
};

exports.updateStudent = (req, res) => {
  try {
    const updated = Student.update(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Student not found' });
    res.json({ success: true, message: 'Student updated', student: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error updating student' });
  }
};

exports.deleteStudent = (req, res) => {
  try {
    const removed = Student.delete(req.params.id);
    if (!removed) return res.status(404).json({ success: false, message: 'Student not found' });
    res.json({ success: true, message: 'Student deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error deleting student' });
  }
};
