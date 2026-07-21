const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const authRoutes = require('../routes/authRoutes');
const User = require('../models/User');

// Mock the database for testing
jest.mock('../config/db', () => ({
  readCollection: jest.fn(),
  writeDocument: jest.fn(),
  deleteDocument: jest.fn(),
  initDb: jest.fn(),
  getDb: jest.fn().mockReturnValue({
    prepare: jest.fn().mockReturnValue({
      run: jest.fn().mockReturnValue({ changes: 1 }),
      get: jest.fn(),
      all: jest.fn().mockReturnValue([])
    })
  })
}));

const Admin = require('../models/Admin');
const Parent = require('../models/Parent');
const DriverUser = require('../models/DriverUser');

jest.mock('../models/Admin', () => ({
  getByEmail: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  getAll: jest.fn()
}));
jest.mock('../models/Parent', () => ({
  getByEmail: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  getAll: jest.fn()
}));
jest.mock('../models/DriverUser', () => ({
  getByEmail: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  getAll: jest.fn()
}));

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);

describe('Authentication API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/auth/register', () => {
    it('should register a new user successfully', async () => {
      const mockUser = {
        id: 'U1234',
        email: 'test@example.com',
        name: 'Test User',
        role: 'parent',
        password: 'hashedPassword'
      };

      Parent.getByEmail.mockReturnValue(null);
      Parent.create.mockReturnValue(mockUser);

      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'test@example.com',
          password: 'Password123!',
          name: 'Test User',
          role: 'parent'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Registration successful');
      expect(response.body.token).toBeDefined();
    });

    it('should return error for missing fields', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'test@example.com',
          password: 'Password123!'
          // missing name and role
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should return error for invalid email format', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'invalid-email',
          password: 'Password123!',
          name: 'Test User',
          role: 'parent'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should return error for weak password', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'test@example.com',
          password: 'weak',
          name: 'Test User',
          role: 'parent'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/auth/login', () => {
    it('should login successfully with valid credentials', async () => {
      const mockUser = {
        id: 'U1234',
        email: 'test@example.com',
        password: '$2a$10$hashedPassword',
        name: 'Test User',
        role: 'parent'
      };

      Admin.getByEmail.mockReturnValue(null);
      Parent.getByEmail.mockReturnValue(mockUser);

      const bcrypt = require('bcryptjs');
      jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'test@example.com',
          password: 'Password123!'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.token).toBeDefined();
    });

    it('should return error for missing credentials', async () => {
      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'test@example.com'
          // missing password
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('should return error for invalid credentials', async () => {
      Admin.getByEmail.mockReturnValue(null);
      Parent.getByEmail.mockReturnValue(null);
      DriverUser.getByEmail.mockReturnValue(null);

      const response = await request(app)
        .post('/api/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: 'Password123!'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });
  });

  describe('POST /api/auth/logout', () => {
    it('should logout successfully', async () => {
      const token = jwt.sign(
        { userId: 'U1234', email: 'test@example.com', role: 'parent' },
        process.env.JWT_SECRET
      );

      const response = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Logout successful');
    });
  });
});
