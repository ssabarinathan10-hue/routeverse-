const ClassAttendance = require('../models/ClassAttendance');
const Student = require('../models/Student');
const Holiday = require('../models/Holiday');

// Class Attendance is active all day on working days (no time restrictions)
const getSessionStatus = (todayStr) => {
  const date = todayStr || new Date().toISOString().split('T')[0];
  const holiday = Holiday.getByDate(date);
  const isWorkingDayOverride = holiday && holiday.type === 'Working Day Override';

  if (holiday && !isWorkingDayOverride) {
    return { available: false, isHoliday: true, holidayName: holiday.name };
  }
  return { available: true, isHoliday: false };
};

const getClassAttendanceLogs = async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const filterDate = req.query.date || today;
    const filterClass = req.query.class; 
    const filterStatus = req.query.status; 
    const search = req.query.search || ''; 

    // Fetch all students
    let students = Student.getAll();

    // Fetch all logs in DB for this date
    const logs = ClassAttendance.getByDate(filterDate);
    const logsMap = new Map(logs.map(log => [log.studentId, log]));

    // Construct the combined list of attendance entries
    let entries = students.map(student => {
      const log = logsMap.get(student.id);
      return {
        studentId: student.id,
        studentName: student.name,
        class: student.grade || 'Unassigned',
        date: filterDate,
        checkInTime: log ? log.checkInTime : null,
        checkOutTime: log ? log.checkOutTime : null,
        status: log ? log.status : 'Absent' 
      };
    });

    // Apply filters
    if (filterClass) {
      entries = entries.filter(e => e.class === filterClass);
    }
    if (filterStatus) {
      entries = entries.filter(e => e.status === filterStatus);
    }
    if (search) {
      const query = search.toLowerCase();
      entries = entries.filter(e => 
        e.studentName.toLowerCase().includes(query) || 
        e.studentId.toLowerCase().includes(query)
      );
    }

    res.json({
      success: true,
      logs: entries,
      sessionInfo: getSessionStatus(filterDate)
    });
  } catch (err) {
    console.error('[ClassAttendance] Error fetching logs:', err);
    res.status(500).json({ success: false, message: 'Server error retrieving class attendance' });
  }
};

const scanClassAttendance = async (req, res) => {
  try {
    const { studentId } = req.body;
    if (!studentId) {
      return res.status(400).json({ success: false, message: 'Student ID is required' });
    }

    const today = new Date().toISOString().split('T')[0];

    // 1. Holiday Check
    const holiday = Holiday.getByDate(today);
    const isWorkingDayOverride = holiday && holiday.type === 'Working Day Override';

    if (holiday && !isWorkingDayOverride) {
      return res.status(400).json({
        success: false,
        message: 'School Holiday – Class Attendance is inactive today.',
        detail: `Today is declared as a Holiday: ${holiday.name} (${holiday.type}).`
      });
    }

    // 2. Find student by Student ID (or RFID if token scanned)
    let student = Student.getById(studentId);
    if (!student) {
      student = Student.getByRfid(studentId);
    }

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    // 3. Duplicate Attendance Check
    const existingRecord = ClassAttendance.getByStudentIdAndDate(student.id, today);
    if (existingRecord && existingRecord.status === 'Present') {
      return res.status(400).json({
        success: false,
        message: `${student.name} (${student.id}) is already marked Present for today.`,
        record: existingRecord
      });
    }

    const currentTime = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    const recordId = `${today}-${student.id}`;

    let record;
    if (!existingRecord) {
      record = ClassAttendance.create({
        id: recordId,
        studentId: student.id,
        studentName: student.name,
        class: student.grade || 'Unassigned',
        date: today,
        checkInTime: currentTime,
        checkOutTime: null,
        status: 'Present'
      });
    } else {
      record = ClassAttendance.update(existingRecord.id, {
        checkInTime: existingRecord.checkInTime || currentTime,
        status: 'Present'
      });
    }

    res.json({
      success: true,
      message: `Class attendance marked Present for ${student.name} at ${currentTime}.`,
      record,
      studentName: student.name,
      studentId: student.id,
      status: 'Present'
    });
  } catch (err) {
    console.error('[ClassAttendance] Error scanning class attendance:', err);
    res.status(500).json({ success: false, message: 'Server error scanning class attendance' });
  }
};

const markClassAttendance = async (req, res) => {
  try {
    const { studentId, status } = req.body;
    if (!studentId || !status) {
      return res.status(400).json({ success: false, message: 'studentId and status are required' });
    }

    const today = new Date().toISOString().split('T')[0];
    
    // Holiday check
    const holiday = Holiday.getByDate(today);
    const isWorkingDayOverride = holiday && holiday.type === 'Working Day Override';

    if (holiday && !isWorkingDayOverride) {
      return res.status(400).json({
        success: false,
        message: 'School Holiday – Class Attendance is inactive today.'
      });
    }

    const student = Student.getById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    const currentTime = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

    let record = ClassAttendance.getByStudentIdAndDate(studentId, today);
    const recordId = `${today}-${studentId}`;

    if (!record) {
      record = ClassAttendance.create({
        id: recordId,
        studentId: student.id,
        studentName: student.name,
        class: student.grade || 'Unassigned',
        date: today,
        checkInTime: status === 'Present' ? currentTime : null,
        checkOutTime: null,
        status
      });
    } else {
      record = ClassAttendance.update(record.id, {
        checkInTime: status === 'Present' ? (record.checkInTime || currentTime) : null,
        status
      });
    }

    res.json({ success: true, message: `Successfully marked student ${status}`, record });
  } catch (err) {
    console.error('[ClassAttendance] Error marking attendance:', err);
    res.status(500).json({ success: false, message: 'Server error marking class attendance' });
  }
};

module.exports = {
  getClassAttendanceLogs,
  scanClassAttendance,
  markClassAttendance
};
