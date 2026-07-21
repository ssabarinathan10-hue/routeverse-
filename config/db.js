const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');

// Store the SQLite file in the database directory (project root level)
const DB_DIR = process.env.DB_DIR || path.join(__dirname, '..', '..', 'database');
const DB_PATH = path.join(DB_DIR, 'saferide.db');

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

// ─── Schema Creation ─────────────────────────────────────────────────────────

function createTables() {
  const database = getDb();

  database.exec(`
    CREATE TABLE IF NOT EXISTS schools (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT,
      contactEmail TEXT,
      contactPhone TEXT
    );

    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      schoolId TEXT,
      createdAt TEXT,
      FOREIGN KEY (schoolId) REFERENCES schools(id)
    );

    CREATE TABLE IF NOT EXISTS parents (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'parent',
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS drivers_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'driver',
      schoolId TEXT,
      driverId TEXT,
      assignedBusId TEXT,
      createdAt TEXT,
      FOREIGN KEY (schoolId) REFERENCES schools(id)
    );

    CREATE TABLE IF NOT EXISTS drivers (
      id TEXT PRIMARY KEY,
      schoolId TEXT,
      name TEXT NOT NULL,
      phone TEXT,
      license TEXT,
      status TEXT DEFAULT 'Active',
      FOREIGN KEY (schoolId) REFERENCES schools(id)
    );

    CREATE TABLE IF NOT EXISTS buses (
      id TEXT PRIMARY KEY,
      schoolId TEXT,
      busNumber TEXT NOT NULL,
      plateNumber TEXT,
      driverId TEXT,
      capacity INTEGER DEFAULT 30,
      status TEXT DEFAULT 'Idle',
      speed INTEGER DEFAULT 0,
      latitude REAL,
      longitude REAL,
      currentRouteIndex INTEGER DEFAULT 0,
      routePoints TEXT DEFAULT '[]',
      FOREIGN KEY (schoolId) REFERENCES schools(id),
      FOREIGN KEY (driverId) REFERENCES drivers(id)
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      schoolId TEXT,
      rfid TEXT UNIQUE,
      name TEXT NOT NULL,
      age INTEGER,
      grade TEXT,
      parentPhone TEXT,
      parentEmail TEXT,
      busId TEXT,
      status TEXT DEFAULT 'Checked Out',
      address TEXT,
      gender TEXT,
      lastVerifiedBy TEXT,
      lastVerifiedAt TEXT,
      FOREIGN KEY (schoolId) REFERENCES schools(id),
      FOREIGN KEY (busId) REFERENCES buses(id)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id TEXT PRIMARY KEY,
      studentId TEXT NOT NULL,
      studentName TEXT,
      rfid TEXT,
      busId TEXT,
      date TEXT NOT NULL,
      timeIn TEXT,
      timeOut TEXT,
      status TEXT DEFAULT 'Absent',
      verificationMethod TEXT,
      faceConfidence REAL,
      absentMarkedAt TEXT,
      FOREIGN KEY (studentId) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS class_attendance (
      id TEXT PRIMARY KEY,
      studentId TEXT NOT NULL,
      studentName TEXT NOT NULL,
      class TEXT NOT NULL,
      date TEXT NOT NULL,
      checkInTime TEXT,
      checkOutTime TEXT,
      status TEXT DEFAULT 'Absent',
      FOREIGN KEY (studentId) REFERENCES students(id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      studentId TEXT,
      studentName TEXT,
      parentPhone TEXT,
      parentEmail TEXT,
      busId TEXT,
      type TEXT,
      title TEXT,
      body TEXT,
      status TEXT,
      messageId TEXT,
      sentAt TEXT,
      createdAt TEXT
    );

    CREATE TABLE IF NOT EXISTS delay_history (
      id TEXT PRIMARY KEY,
      schoolId TEXT,
      busId TEXT,
      busNumber TEXT,
      reason TEXT,
      customMessage TEXT,
      expectedArrival TEXT,
      sentAt TEXT,
      deliveryStatus TEXT DEFAULT 'Sent',
      parentCount INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS delay_requests (
      id TEXT PRIMARY KEY,
      schoolId TEXT,
      busId TEXT,
      busNumber TEXT,
      driverId TEXT,
      driverName TEXT,
      reason TEXT NOT NULL,
      customMessage TEXT,
      expectedArrival TEXT NOT NULL,
      status TEXT DEFAULT 'Pending',
      createdAt TEXT NOT NULL,
      updatedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      date TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      description TEXT,
      createdBy TEXT,
      createdAt TEXT,
      updatedAt TEXT
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      driverId TEXT NOT NULL,
      sender TEXT NOT NULL,
      text TEXT NOT NULL,
      type TEXT DEFAULT 'text',
      duration TEXT,
      status TEXT DEFAULT 'Sent',
      timestamp INTEGER NOT NULL
    );
  `);
}

// ─── Seed Data ────────────────────────────────────────────────────────────────

function seedData() {
  const database = getDb();

  // Check if already seeded
  const adminCount = database.prepare('SELECT COUNT(*) as count FROM admins').get();
  if (adminCount.count > 0) return;

  console.log('[SQLite] Seeding initial system data (no demo students/buses)...');

  // 1. Schools
  const insertSchool = database.prepare(
    'INSERT OR IGNORE INTO schools (id, name, address, contactEmail, contactPhone) VALUES (?, ?, ?, ?, ?)'
  );
  insertSchool.run('SCH01', 'Oakwood Elementary', '123 Oak St, Austin, TX', 'admin@oakwood.org', '555-0001');
  insertSchool.run('SCH02', 'Maplewood High', '456 Maple Ave, Austin, TX', 'admin@maplewood.org', '555-0002');

  // 2. Admins only — all other data to be created by admin via portal
  const insertAdmin = database.prepare(
    'INSERT OR IGNORE INTO admins (id, email, password, name, role, schoolId, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const now = new Date().toISOString();
  insertAdmin.run('U0001', 'admin@oakwood.org', bcrypt.hashSync('Admin@123', 10), 'Oakwood Admin', 'admin', 'SCH01', now);
  insertAdmin.run('U0002', 'admin@maplewood.org', bcrypt.hashSync('Admin@123', 10), 'Maplewood Admin', 'admin', 'SCH02', now);

  // 3. Twilio WhatsApp settings defaults
  const insertSetting = database.prepare(
    'INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)'
  );
  insertSetting.run('whatsapp_mode', process.env.WHATSAPP_MODE || 'simulate');
  insertSetting.run('twilio_account_sid', process.env.TWILIO_ACCOUNT_SID || 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx');
  insertSetting.run('twilio_auth_token', process.env.TWILIO_AUTH_TOKEN || 'your_auth_token_here');
  insertSetting.run('twilio_whatsapp_from', process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886');

  console.log('[SQLite] Seeding complete — awaiting admin-created data.');
}

// ─── Init ─────────────────────────────────────────────────────────────────────

function initDb() {
  createTables();
  seedData();
  console.log(`[SQLite] Database ready at: ${DB_PATH}`);
}

// ─── Generic Helpers (for backward compat with old code that uses readCollection) ───

function readCollection(collection) {
  try {
    const database = getDb();
    // Map collection names to table names
    const tableMap = {
      schools: 'schools',
      admins: 'admins',
      parents: 'parents',
      users_drivers: 'drivers_users',
      drivers: 'drivers',
      buses: 'buses',
      students: 'students',
      attendance: 'attendance',
      class_attendance: 'class_attendance',
      notifications: 'notifications',
      delay_history: 'delay_history',
      delay_requests: 'delay_requests',
      holidays: 'holidays'
    };
    const table = tableMap[collection];
    if (!table) throw new Error(`Unknown collection: ${collection}`);
    const rows = database.prepare(`SELECT * FROM ${table}`).all();
    // Parse JSON fields for buses
    if (collection === 'buses') {
      return rows.map(r => ({ ...r, routePoints: JSON.parse(r.routePoints || '[]') }));
    }
    return rows;
  } catch (err) {
    console.error(`[SQLite] Error reading collection ${collection}:`, err.message);
    return [];
  }
}

function writeDocument(collection, id, data) {
  // This is a compatibility shim - models should use direct SQL where possible
  const database = getDb();
  const tableMap = {
    schools: 'schools',
    admins: 'admins',
    parents: 'parents',
    users_drivers: 'drivers_users',
    drivers: 'drivers',
    buses: 'buses',
    students: 'students',
    attendance: 'attendance',
    class_attendance: 'class_attendance',
    notifications: 'notifications',
    delay_requests: 'delay_requests',
    holidays: 'holidays'
  };
  const table = tableMap[collection];
  if (!table) throw new Error(`Unknown collection: ${collection}`);

  const cols = Object.keys(data);
  const placeholders = cols.map(() => '?').join(', ');
  const values = cols.map(k => {
    const v = data[k];
    return (typeof v === 'object' && v !== null) ? JSON.stringify(v) : v;
  });

  const updateSet = cols.filter(c => c !== 'id').map(c => `${c} = excluded.${c}`).join(', ');

  database.prepare(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})
     ON CONFLICT(id) DO UPDATE SET ${updateSet}`
  ).run(...values);

  return data;
}

function deleteDocument(collection, id) {
  const tableMap = {
    admins: 'admins', parents: 'parents', users_drivers: 'drivers_users',
    drivers: 'drivers', buses: 'buses', students: 'students',
    attendance: 'attendance', class_attendance: 'class_attendance', notifications: 'notifications',
    delay_requests: 'delay_requests',
    holidays: 'holidays'
  };
  const table = tableMap[collection];
  if (!table) return false;
  const result = getDb().prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  return result.changes > 0;
}

module.exports = {
  getDb,
  closeDb,
  initDb,
  readCollection,
  writeDocument,
  deleteDocument
};
