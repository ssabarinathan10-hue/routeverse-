const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const Notification = require('../models/Notification');
const Holiday = require('../models/Holiday');
const notificationService = require('../services/firebaseNotifications/notificationService');
const { sendWhatsAppMessage, buildScanMessage } = require('../services/whatsappService');

const getToday = () => new Date().toISOString().split('T')[0];
const getCurrentTime = () => new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

async function sendParentNotification({ student, title, body, type, busId, busLabel, status }) {
  // ── 1. Send WhatsApp automatically ──────────────────────────────
  let waResult = { success: false, messageId: null };
  if (student.parentPhone) {
    const waMessage = buildScanMessage({
      studentName: student.name,
      status,
      busId,
      busLabel,
      time: getCurrentTime()
    });
    waResult = await sendWhatsAppMessage(student.parentPhone, waMessage);
  }

  // ── 2. Push notification (Firebase stub) ────────────────────────
  const pushResult = await notificationService.sendPushNotification({
    topic: `parent-${student.id}`,
    title,
    body,
    data: { studentId: student.id, studentName: student.name, busId, status, type }
  });

  // ── 3. Persist notification record ──────────────────────────────
  const waStatus = waResult.success
    ? `WhatsApp ${process.env.WHATSAPP_MODE === 'twilio' ? 'sent' : 'simulated'} to ${student.parentPhone}`
    : `WhatsApp skipped (no phone)`;

  return Notification.create({
    studentId: student.id,
    studentName: student.name,
    parentPhone: student.parentPhone,
    parentEmail: student.parentEmail,
    busId,
    type,
    title,
    body: `${body} (${waStatus})`,
    status,
    messageId: waResult.messageId || pushResult.messageId,
    sentAt: pushResult.timestamp || new Date().toISOString()
  });
}

const DriverUser = require('../models/DriverUser');

const getAttendanceLogs = (req, res) => {
  try {
    let logs = Attendance.getAll();
    const user = req.user;

    if (user.role === 'parent') {
      const students = Student.getAll().filter(s => s.parentEmail === user.email);
      const parentStudentIds = students.map(s => s.id);
      logs = logs.filter(l => parentStudentIds.includes(l.studentId));
    } else if (user.role === 'driver') {
      const driverUser = DriverUser.getByEmail(user.email);
      if (driverUser && driverUser.assignedBusId) {
        logs = logs.filter(l => l.busId === driverUser.assignedBusId);
      } else {
        logs = [];
      }
    }

    // Sort logs by date and time (most recent first)
    const sorted = logs.sort((a, b) => b.id.localeCompare(a.id));
    res.json({ success: true, logs: sorted });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Server error retrieving attendance history' });
  }
};

const scanCard = async (req, res) => {
  try {
    const { rfid, busId } = req.body;
    if (!rfid) {
      return res.status(400).json({ success: false, message: 'QR Code tag is required' });
    }

    const today = getToday();
    
    // 1. Holiday Calendar Check
    const holiday = Holiday.getByDate(today);
    const isWorkingDayOverride = holiday && holiday.type === 'Working Day Override';

    if (holiday && !isWorkingDayOverride) {
      return res.status(400).json({
        success: false,
        message: 'School Holiday – QR Code is inactive today.',
        detail: `Today is declared as a Holiday: ${holiday.name} (${holiday.type}).`
      });
    }

    // 2. Day & Time Validation (Mon–Sat, 7:30 AM – 9:00 AM & 4:00 PM – 5:30 PM)
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Sunday
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const totalMinutes = hours * 60 + minutes;

    const morningStart = 7 * 60 + 30;  // 7:30 AM
    const morningEnd   = 9 * 60;       // 9:00 AM
    const eveningStart = 16 * 60;      // 4:00 PM
    const eveningEnd   = 17 * 60 + 30; // 5:30 PM

    const isWorkingDay = (dayOfWeek >= 1 && dayOfWeek <= 6) || isWorkingDayOverride;
    const isMorningWindow = totalMinutes >= morningStart && totalMinutes <= morningEnd;
    const isEveningWindow = totalMinutes >= eveningStart && totalMinutes <= eveningEnd;

    if (!isWorkingDay || (!isMorningWindow && !isEveningWindow)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Scan Time',
        detail: `QR scan is only valid on working days between 7:30 AM – 9:00 AM and 4:00 PM – 5:30 PM.`
      });
    }

    // Find student by RFID/QR token
    const student = Student.getByRfid(rfid);
    if (!student) {
      return res.status(404).json({ success: false, message: 'QR Code not recognized. Student not found.' });
    }

    const currentTime = getCurrentTime();
    const targetStatus = isMorningWindow ? 'Checked In' : 'Checked Out';

    let attendanceRecord = Attendance.getByStudentIdAndDate(student.id, today);

    if (isMorningWindow) {
      // Validate single-use morning boarding
      if (attendanceRecord && attendanceRecord.timeIn) {
        return res.status(400).json({
          success: false,
          message: 'QR Code already used',
          detail: `${student.name} has already been checked in at ${attendanceRecord.timeIn}. QR code is valid for one scan per session.`
        });
      }

      if (!attendanceRecord) {
        attendanceRecord = Attendance.create({
          id: `${today}-${student.id}`,
          studentId: student.id,
          studentName: student.name,
          rfid: student.rfid,
          busId: busId || student.busId || 'Unassigned',
          date: today,
          timeIn: currentTime,
          timeOut: null,
          status: 'Checked In'
        });
      } else {
        attendanceRecord = Attendance.update(attendanceRecord.id, {
          timeIn: currentTime,
          status: 'Checked In'
        });
      }
    } else if (isEveningWindow) {
      // Validate single-use evening drop-off
      if (attendanceRecord && attendanceRecord.timeOut) {
        return res.status(400).json({
          success: false,
          message: 'QR Code already used',
          detail: `${student.name} has already been checked out at ${attendanceRecord.timeOut}. QR code is valid for one scan per session.`
        });
      }

      if (!attendanceRecord) {
        attendanceRecord = Attendance.create({
          id: `${today}-${student.id}`,
          studentId: student.id,
          studentName: student.name,
          rfid: student.rfid,
          busId: busId || student.busId || 'Unassigned',
          date: today,
          timeIn: null,
          timeOut: currentTime,
          status: 'Checked Out'
        });
      } else {
        attendanceRecord = Attendance.update(attendanceRecord.id, {
          timeOut: currentTime,
          status: 'Checked Out'
        });
      }
    }

    // Synchronously update the Student's overall current status
    const updatedStudent = Student.update(student.id, { status: targetStatus });

    // Fetch bus label for friendlier WhatsApp message
    let busLabel = busId || student.busId || 'Unassigned';
    try {
      const Bus = require('../models/Bus');
      const busObj = Bus.getById(busLabel);
      if (busObj && busObj.busNumber) busLabel = busObj.busNumber;
    } catch (_) {}

    const title = targetStatus === 'Checked In' ? 'Student boarded bus ✅' : 'Student reached home 🏠';
    const body = targetStatus === 'Checked In'
      ? `${student.name} boarded bus ${busLabel} at ${currentTime}.`
      : `${student.name} checked out from bus ${busLabel} at ${currentTime}.`;

    await sendParentNotification({
      student: updatedStudent || student,
      title,
      body,
      type: targetStatus === 'Checked In' ? 'present' : 'checkout',
      busId: busId || student.busId || 'Unassigned',
      busLabel,
      status: targetStatus
    });

    res.json({
      success: true,
      message: `QR scan successful for ${student.name}. Checked status to ${targetStatus} at ${currentTime}.`,
      record: attendanceRecord,
      studentName: student.name,
      status: targetStatus,
      student: student,
      whatsappSent: true
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error processing QR scanner signal', error: err.message });
  }
};

const getStudentAttendance = (req, res) => {
  try {
    const studentId = req.params.studentId;
    const logs = Attendance.getAll().filter(l => l.studentId === studentId);
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving student attendance' });
  }
};

const checkoutStudent = async (req, res) => {
  try {
    const { studentId } = req.body;
    if (!studentId) return res.status(400).json({ success: false, message: 'studentId is required' });

    const today = getToday();
    const currentTime = getCurrentTime();

    let attendanceRecord = Attendance.getByStudentIdAndDate(studentId, today);
    if (!attendanceRecord) {
      attendanceRecord = Attendance.create({
        id: `${today}-${studentId}`,
        studentId,
        studentName: '',
        rfid: '',
        busId: 'Unassigned',
        date: today,
        timeIn: null,
        timeOut: currentTime,
        status: 'Checked Out'
      });
    } else {
      attendanceRecord = Attendance.update(attendanceRecord.id, { timeOut: currentTime, status: 'Checked Out' });
    }

    const updatedStudent = Student.update(studentId, { status: 'Checked Out' });
    const studentInfo = updatedStudent || { id: studentId, name: 'Unknown', busId: 'Unassigned' };

    await sendParentNotification({
      student: studentInfo,
      title: 'Student reached home',
      body: `${studentInfo.name} checked out from bus ${studentInfo.busId || 'Unassigned'}.`,
      type: 'checkout',
      busId: studentInfo.busId || 'Unassigned',
      status: 'Checked Out'
    });

    res.json({ success: true, message: 'Student checked out', record: attendanceRecord });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error checking out student' });
  }
};

const recognizeFace = async (req, res) => {
  try {
    const { studentId, busId, confidence } = req.body;
    if (!studentId) {
      return res.status(400).json({ success: false, message: 'studentId is required for face recognition' });
    }

    const student = Student.getById(studentId);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Face profile not recognized' });
    }

    const today = getToday();
    const currentTime = getCurrentTime();
    const activeBusId = busId || student.busId || 'Unassigned';
    const faceConfidence = Number(confidence || 97);

    let attendanceRecord = Attendance.getByStudentIdAndDate(student.id, today);
    if (!attendanceRecord) {
      attendanceRecord = Attendance.create({
        id: `${today}-${student.id}`,
        studentId: student.id,
        studentName: student.name,
        rfid: student.rfid,
        busId: activeBusId,
        date: today,
        timeIn: currentTime,
        timeOut: null,
        status: 'Checked In',
        verificationMethod: 'Face Recognition',
        faceConfidence
      });
    } else {
      attendanceRecord = Attendance.update(attendanceRecord.id, {
        busId: activeBusId,
        timeIn: attendanceRecord.timeIn || currentTime,
        timeOut: null,
        status: 'Checked In',
        verificationMethod: 'Face Recognition',
        faceConfidence
      });
    }

    const updatedStudent = Student.update(student.id, {
      status: 'Checked In',
      lastVerifiedBy: 'Face Recognition',
      lastVerifiedAt: new Date().toISOString()
    });

    const notification = await sendParentNotification({
      student: updatedStudent || student,
      title: 'Student boarded bus',
      body: `${student.name} entered ${activeBusId}. Attendance marked present by face recognition.`,
      type: 'present',
      busId: activeBusId,
      status: 'Checked In'
    });

    res.json({
      success: true,
      message: `${student.name} recognized. Marked present and parent notification sent.`,
      record: attendanceRecord,
      notification,
      studentName: student.name,
      status: 'Checked In',
      student: student
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error processing face recognition', error: err.message });
  }
};

const markAbsentees = async (req, res) => {
  try {
    const { busId } = req.body;
    const today = getToday();
    const currentTime = getCurrentTime();
    const students = Student.getAll().filter(student => !busId || student.busId === busId);
    const marked = [];

    for (const student of students) {
      const attendanceRecord = Attendance.getByStudentIdAndDate(student.id, today);
      if (attendanceRecord && attendanceRecord.status === 'Checked In') {
        continue;
      }

      const activeBusId = busId || student.busId || 'Unassigned';
      const record = attendanceRecord
        ? Attendance.update(attendanceRecord.id, {
            status: 'Absent',
            busId: activeBusId,
            absentMarkedAt: currentTime
          })
        : Attendance.create({
            id: `${today}-${student.id}`,
            studentId: student.id,
            studentName: student.name,
            rfid: student.rfid,
            busId: activeBusId,
            date: today,
            timeIn: null,
            timeOut: null,
            status: 'Absent',
            absentMarkedAt: currentTime,
            verificationMethod: 'Face Recognition'
          });

      const updatedStudent = Student.update(student.id, {
        status: 'Absent',
        lastVerifiedBy: 'Face Recognition',
        lastVerifiedAt: new Date().toISOString()
      });

      marked.push({ student: updatedStudent || student, record });
    }

    res.json({
      success: true,
      message: marked.length
        ? `${marked.length} students marked absent.`
        : 'All assigned students are already marked present.',
      marked
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error marking absent students', error: err.message });
  }
};

const getNotifications = (req, res) => {
  try {
    let notifications = Notification.getAll();
    const user = req.user;

    if (user.role === 'parent') {
      notifications = notifications.filter(n => n.parentEmail === user.email);
    } else if (user.role === 'driver') {
      const driverUser = DriverUser.getByEmail(user.email);
      if (driverUser && driverUser.assignedBusId) {
        notifications = notifications.filter(n => n.busId === driverUser.assignedBusId);
      } else {
        notifications = [];
      }
    }

    notifications = notifications.sort((a, b) => new Date(b.sentAt) - new Date(a.sentAt));
    res.json({ success: true, notifications });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Error retrieving notifications' });
  }
};

module.exports = {
  getAttendanceLogs,
  scanCard,
  getStudentAttendance,
  checkoutStudent,
  recognizeFace,
  markAbsentees,
  getNotifications
};
