// Test setup file for Jest
const fs = require('fs');
const path = require('path');

// Mock database directory for tests
const TEST_DB_DIR = path.join(__dirname, '..', '..', 'database-test');

// Set environment variable for test database
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key';
process.env.DB_DIR = TEST_DB_DIR;

const { closeDb, initDb } = require('../config/db');

// Clean up test database before each test
beforeEach(() => {
  closeDb();
  if (fs.existsSync(TEST_DB_DIR)) {
    fs.rmSync(TEST_DB_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(TEST_DB_DIR, { recursive: true });
  
  // Create subdirectories
  ['students', 'drivers', 'buses', 'attendance', 'users'].forEach(folder => {
    fs.mkdirSync(path.join(TEST_DB_DIR, folder), { recursive: true });
  });

  initDb();
});

// Clean up after all tests
afterAll(() => {
  closeDb();
  if (fs.existsSync(TEST_DB_DIR)) {
    fs.rmSync(TEST_DB_DIR, { recursive: true, force: true });
  }
});
