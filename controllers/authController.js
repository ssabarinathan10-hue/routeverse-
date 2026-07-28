const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const Admin = require('../models/Admin');
const Parent = require('../models/Parent');
const DriverUser = require('../models/DriverUser');
const { readCollection, getDb } = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'school-bus-tracking-secret-key-2024';
const JWT_EXPIRES_IN = '24h';

function getModelByRole(role) {
  if (role === 'admin' || role === 'teacher' || role === 'school') return Admin;
  if (role === 'parent') return Parent;
  if (role === 'driver') return DriverUser;
  return Admin;
}

exports.register = async (req, res) => {
  try {
    const { email, password, name, role } = req.body;

    if (!email || !password || !name || !role) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    const Model = getModelByRole(role);
    if (!Model) {
      return res.status(400).json({ success: false, message: 'Invalid role' });
    }

    const existingUser = Model.getByEmail(email);
    if (existingUser) {
      return res.status(409).json({ success: false, message: 'User already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userData = {
      email,
      password: hashedPassword,
      name,
      role,
      createdAt: new Date().toISOString()
    };

    if (role === 'driver') {
      userData.schoolId = 'SCH01';
      userData.driverId = 'D' + Math.floor(1000 + Math.random() * 9000);
      userData.assignedBusId = 'BUS01';
      getDb().prepare(
        'INSERT OR IGNORE INTO drivers (id, schoolId, name, phone, license, status) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(userData.driverId, userData.schoolId, name, '+1-555-0100', 'DL-TEMP', 'Active');
    } else if (role === 'admin') {
      userData.schoolId = 'SCH01';
    }

    const newUser = Model.create(userData);

    const token = jwt.sign(
      { 
        userId: newUser.id, 
        email: newUser.email, 
        role: newUser.role, 
        schoolId: newUser.schoolId || null,
        driverId: newUser.role === 'driver' ? newUser.driverId : null
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.status(201).json({
      success: true,
      message: 'Registration successful',
      token,
      user: {
        id: newUser.role === 'driver' ? newUser.driverId : newUser.id,
        email: newUser.email,
        name: newUser.name,
        role: newUser.role,
        schoolId: newUser.schoolId || null,
        driverId: newUser.role === 'driver' ? newUser.driverId : null
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }

    // Check all collections
    let user = Admin.getByEmail(email);
    let Model = Admin;

    if (!user) {
      user = Parent.getByEmail(email);
      Model = Parent;
    }

    if (!user) {
      user = DriverUser.getByEmail(email);
      Model = DriverUser;
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'No account found with that email address.' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ success: false, message: 'Incorrect password. Please try again.' });
    }

    // Look up school name if applicable
    let schoolName = null;
    if (user.schoolId) {
      const schools = readCollection('schools');
      const school = schools.find(s => s.id === user.schoolId);
      if (school) schoolName = school.name;
    }

    // Generate JWT token including schoolId and driverId for data scoping
    const token = jwt.sign(
      { 
        userId: user.id, 
        email: user.email, 
        role: user.role, 
        schoolId: user.schoolId || null,
        driverId: user.role === 'driver' ? user.driverId : null
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.role === 'driver' ? user.driverId : user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        schoolId: user.schoolId || null,
        schoolName: schoolName,
        driverId: user.role === 'driver' ? user.driverId : null
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.logout = (req, res) => {
  return res.status(200).json({ success: true, message: 'Logout successful' });
};

exports.refreshToken = (req, res) => {
  try {
    const { userId, email, role, schoolId, driverId } = req.user;
    const token = jwt.sign(
      { userId, email, role, schoolId: schoolId || null, driverId: driverId || null },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );
    return res.status(200).json({ success: true, token });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.getProfile = (req, res) => {
  try {
    const Model = getModelByRole(req.user.role);
    if (!Model) {
      return res.status(404).json({ success: false, message: 'Invalid role in token' });
    }

    const user = Model.getById(req.user.userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    let schoolName = null;
    if (user.schoolId) {
      const schools = readCollection('schools');
      const school = schools.find(s => s.id === user.schoolId);
      if (school) schoolName = school.name;
    }

    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        schoolId: user.schoolId || null,
        schoolName: schoolName,
        createdAt: user.createdAt
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.googleLogin = async (req, res) => {
  try {
    const { email, name, role } = req.body;
    const Model = getModelByRole(role);
    if (!Model) {
      return res.status(400).json({ success: false, message: 'Invalid role' });
    }

    let user = Model.getByEmail(email);
    if (!user) {
      const placeholderPassword = 'GoogleAuthPlaceholderPassWord!123';
      const hashedPassword = await bcrypt.hash(placeholderPassword, 10);
      const userData = {
        email,
        password: hashedPassword,
        name,
        role,
        createdAt: new Date().toISOString()
      };

      if (role === 'driver') {
        userData.schoolId = 'SCH01';
        userData.driverId = 'D' + Math.floor(1000 + Math.random() * 9000);
        userData.assignedBusId = 'BUS01';
        getDb().prepare(
          'INSERT OR IGNORE INTO drivers (id, schoolId, name, phone, license, status) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(userData.driverId, userData.schoolId, name, '+1-555-0100', 'DL-TEMP', 'Active');
      } else if (role === 'admin') {
        userData.schoolId = 'SCH01';
      }

      user = Model.create(userData);
    }

    let schoolName = null;
    if (user.schoolId) {
      const schools = readCollection('schools');
      const school = schools.find(s => s.id === user.schoolId);
      if (school) schoolName = school.name;
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role, schoolId: user.schoolId || null },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.status(200).json({
      success: true,
      message: 'Google login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        schoolId: user.schoolId || null,
        schoolName: schoolName
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.checkEmail = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email address is required' });
    }

    const database = getDb();
    const admin = database.prepare('SELECT email FROM admins WHERE email = ? COLLATE NOCASE').get(email);
    const parent = database.prepare('SELECT email FROM parents WHERE email = ? COLLATE NOCASE').get(email);
    const driver = database.prepare('SELECT email FROM drivers_users WHERE email = ? COLLATE NOCASE').get(email);

    const exists = Boolean(admin || parent || driver);

    return res.status(200).json({
      success: true,
      exists,
      message: exists ? 'An account with this email address already exists.' : 'Email address is available.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

// ─── Forgot Password with OTP Verification ───────────────────────────────────

exports.forgotPassword = async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) {
      return res.status(400).json({ success: false, message: 'Email or mobile number is required' });
    }

    const database = getDb();
    // Ensure password_resets table exists
    database.exec(`
      CREATE TABLE IF NOT EXISTS password_resets (
        identifier TEXT PRIMARY KEY,
        otp TEXT,
        expiresAt TEXT,
        role TEXT,
        email TEXT
      );
    `);

    let targetUser = null;
    let targetRole = null;
    let targetEmail = null;
    let targetPhone = null;

    const isEmail = identifier.includes('@');

    if (isEmail) {
      // 1. Check admins
      const admin = database.prepare('SELECT * FROM admins WHERE email = ? COLLATE NOCASE').get(identifier);
      if (admin) {
        targetUser = admin;
        targetRole = 'admin';
        targetEmail = admin.email;
      }
      // 2. Check parents
      if (!targetUser) {
        const parent = database.prepare('SELECT * FROM parents WHERE email = ? COLLATE NOCASE').get(identifier);
        if (parent) {
          targetUser = parent;
          targetRole = 'parent';
          targetEmail = parent.email;
          // Try to get phone from student record
          const student = database.prepare('SELECT parentPhone FROM students WHERE parentEmail = ? COLLATE NOCASE LIMIT 1').get(parent.email);
          if (student) targetPhone = student.parentPhone;
        }
      }
      // 3. Check drivers_users
      if (!targetUser) {
        const driverUser = database.prepare('SELECT * FROM drivers_users WHERE email = ? COLLATE NOCASE').get(identifier);
        if (driverUser) {
          targetUser = driverUser;
          targetRole = 'driver';
          targetEmail = driverUser.email;
          // Get phone from drivers table
          if (driverUser.driverId) {
            const driver = database.prepare('SELECT phone FROM drivers WHERE id = ?').get(driverUser.driverId);
            if (driver) targetPhone = driver.phone;
          }
        }
      }
    } else {
      // Identifier is a phone number
      const cleanPhone = identifier.replace(/\D/g, '');
      if (cleanPhone.length < 8) {
        return res.status(400).json({ success: false, message: 'Invalid phone number format' });
      }
      const last10 = cleanPhone.slice(-10);

      // 1. Check drivers
      const drivers = database.prepare('SELECT * FROM drivers').all();
      const matchedDriver = drivers.find(d => {
        const normalized = (d.phone || '').replace(/\D/g, '');
        return normalized.endsWith(last10) || normalized === cleanPhone;
      });

      if (matchedDriver) {
        const driverUser = database.prepare('SELECT * FROM drivers_users WHERE driverId = ?').get(matchedDriver.id);
        if (driverUser) {
          targetUser = driverUser;
          targetRole = 'driver';
          targetEmail = driverUser.email;
          targetPhone = matchedDriver.phone;
        }
      }

      // 2. Check parents via students
      if (!targetUser) {
        const students = database.prepare('SELECT * FROM students').all();
        const matchedStudent = students.find(s => {
          const normalized = (s.parentPhone || '').replace(/\D/g, '');
          return normalized.endsWith(last10) || normalized === cleanPhone;
        });

        if (matchedStudent && matchedStudent.parentEmail) {
          const parent = database.prepare('SELECT * FROM parents WHERE email = ? COLLATE NOCASE').get(matchedStudent.parentEmail);
          if (parent) {
            targetUser = parent;
            targetRole = 'parent';
            targetEmail = parent.email;
            targetPhone = matchedStudent.parentPhone;
          }
        }
      }
    }

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'No registered account found with that email or mobile number.'
      });
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 minutes validity

    // Save/Replace reset request
    database.prepare(
      'INSERT OR REPLACE INTO password_resets (identifier, otp, expiresAt, role, email) VALUES (?, ?, ?, ?, ?)'
    ).run(identifier, otp, expiresAt, targetRole, targetEmail);

    console.log(`\n=================================================`);
    console.log(`🔑 [RouteVerse OTP Generator]`);
    console.log(`   User       : ${targetEmail} (${targetRole})`);
    console.log(`   Identifier : ${identifier}`);
    console.log(`   OTP Code   : ${otp} (Expires in 5 minutes)`);
    console.log(`=================================================\n`);

    // Try to send via WhatsApp if a phone number is registered
    if (targetPhone) {
      try {
        const whatsappService = require('../../../services/whatsappService');
        const message = `🚍 *RouteVerse Password Recovery*\n\nYour One-Time Password (OTP) code is: *${otp}*.\nThis code will expire in 5 minutes.\n\n— RouteVerse School Transport`;
        await whatsappService.sendWhatsAppMessage(targetPhone, message);
      } catch (waErr) {
        console.warn('[OTP WhatsApp Alert] Could not dispatch WhatsApp message:', waErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'One-Time Password (OTP) has been sent to your registered email or mobile number.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.verifyOtp = async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) {
      return res.status(400).json({ success: false, message: 'Identifier and OTP are required' });
    }

    const database = getDb();
    const record = database.prepare('SELECT * FROM password_resets WHERE identifier = ?').get(identifier);

    if (!record) {
      return res.status(400).json({ success: false, message: 'Invalid OTP. Please check the code or request a new one.' });
    }

    if (new Date() > new Date(record.expiresAt)) {
      return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new code.' });
    }

    if (record.otp !== otp) {
      return res.status(400).json({ success: false, message: 'Incorrect OTP. Please check the code and try again.' });
    }

    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { identifier, otp, newPassword } = req.body;
    if (!identifier || !otp || !newPassword) {
      return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    const database = getDb();
    const record = database.prepare('SELECT * FROM password_resets WHERE identifier = ?').get(identifier);

    if (!record) {
      return res.status(400).json({ success: false, message: 'Invalid reset session or OTP.' });
    }

    if (new Date() > new Date(record.expiresAt)) {
      return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new code.' });
    }

    if (record.otp !== otp) {
      return res.status(400).json({ success: false, message: 'Incorrect OTP. Please check the code and try again.' });
    }

    // Password requirements: min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special char
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&._-])[A-Za-z\d@$!%*?&._-]{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.'
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    if (record.role === 'admin') {
      database.prepare('UPDATE admins SET password = ? WHERE email = ?').run(hashedPassword, record.email);
    } else if (record.role === 'parent') {
      database.prepare('UPDATE parents SET password = ? WHERE email = ?').run(hashedPassword, record.email);
    } else if (record.role === 'driver') {
      database.prepare('UPDATE drivers_users SET password = ? WHERE email = ?').run(hashedPassword, record.email);
    } else {
      return res.status(400).json({ success: false, message: 'Invalid account role.' });
    }

    // Delete OTP record so it can't be reused
    database.prepare('DELETE FROM password_resets WHERE identifier = ?').run(identifier);

    return res.status(200).json({
      success: true,
      message: 'Your password has been reset successfully. Please log in with your new password.'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error', error: error.message });
  }
};

exports.getDebugOtp = async (req, res) => {
  try {
    const database = getDb();
    const record = database.prepare('SELECT * FROM password_resets ORDER BY expiresAt DESC LIMIT 1').get();
    if (!record) {
      return res.json({ success: true, otp: null, message: 'No OTP generated yet.' });
    }
    return res.json({
      success: true,
      otp: record.otp,
      identifier: record.identifier,
      email: record.email,
      expiresAt: record.expiresAt
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

