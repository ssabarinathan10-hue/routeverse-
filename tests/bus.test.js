const request = require('supertest');
const express = require('express');
const busRoutes = require('../routes/busRoutes');

jest.mock('../middleware/authMiddleware', () => (req, res, next) => {
  req.user = { userId: 'U1234', role: 'admin', schoolId: 'SCH01', email: 'admin@oakwood.org' };
  next();
});

const Bus = require('../models/Bus');
jest.mock('../models/Bus', () => ({
  getAll: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn()
}));

const Driver = require('../models/Driver');
jest.mock('../models/Driver', () => ({
  getAll: jest.fn().mockReturnValue([]),
  getById: jest.fn().mockReturnValue(null),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn()
}));

jest.mock('../config/db', () => ({
  readCollection: jest.fn(),
  writeDocument: jest.fn(),
  deleteDocument: jest.fn(),
  initDb: jest.fn(),
  getDb: jest.fn()
}));

const app = express();
app.use(express.json());
app.use('/api/buses', busRoutes);

describe('Bus API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('GET /api/buses', () => {
    it('should return all buses', async () => {
      const mockBuses = [
        { id: 'BUS01', busNumber: 'Route 101', status: 'On Route' },
        { id: 'BUS02', busNumber: 'Route 202', status: 'Idle' }
      ];

      Bus.getAll.mockReturnValue(mockBuses);

      const response = await request(app).get('/api/buses');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.buses)).toBe(true);
      expect(response.body.buses.length).toBe(2);
    });
  });

  describe('GET /api/buses/:id', () => {
    it('should return a specific bus by ID', async () => {
      const mockBus = { id: 'BUS01', busNumber: 'Route 101', status: 'On Route' };

      Bus.getById.mockReturnValue(mockBus);

      const response = await request(app).get('/api/buses/BUS01');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.bus.id).toBe('BUS01');
    });

    it('should return 404 for non-existent bus', async () => {
      Bus.getById.mockReturnValue(null);

      const response = await request(app).get('/api/buses/BUS99');

      expect(response.status).toBe(404);
    });
  });
});
