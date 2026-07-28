const rateLimit = require('express-rate-limit');
const Joi = require('joi');

// Rate limiting configuration: strict in production, relaxed for local/test runs.
const isProduction = process.env.NODE_ENV === 'production';
const rateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isProduction ? 100 : 1000,
  message: { success: false, message: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false
});

// Stricter rate limiting for authentication endpoints (relaxed on dev)
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isProduction ? 5 : 200,
  message: { success: false, message: 'Too many authentication attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false
});

// Input validation schemas with .unknown(true) to accept role-customized fields without 400 Bad Request
const schemas = {
  register: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(6).required(),
    name: Joi.string().min(2).max(50).required(),
    role: Joi.string().valid('admin', 'parent', 'driver', 'teacher', 'school').required()
  }).unknown(true),
  
  login: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required(),
    role: Joi.string().valid('admin', 'parent', 'driver', 'teacher', 'school').optional()
  }).unknown(true),

  googleLogin: Joi.object({
    email: Joi.string().email().required(),
    name: Joi.string().min(2).max(50).required(),
    role: Joi.string().valid('admin', 'parent', 'driver', 'teacher', 'school').required()
  }).unknown(true),
  
  bus: Joi.object({
    id: Joi.string().optional(),
    busNumber: Joi.string().required(),
    plateNumber: Joi.string().allow('', null).optional(),
    driverId: Joi.string().allow('', null).optional(),
    capacity: Joi.number().integer().min(1).max(100).optional(),
    status: Joi.string().valid('On Route', 'Idle', 'Delayed', 'Maintenance').optional(),
    schoolId: Joi.string().optional()
  }).unknown(true),
  
  student: Joi.object({
    rfid: Joi.string().required(),
    name: Joi.string().min(2).max(50).required(),
    age: Joi.number().integer().min(1).max(100).optional(),
    grade: Joi.string().allow('', null).optional(),
    parentPhone: Joi.string().allow('', null).optional(),
    parentEmail: Joi.string().allow('', null).optional(),
    busId: Joi.string().allow('Unassigned', '', null).optional(),
    address: Joi.string().allow('', null).optional(),
    gender: Joi.string().allow('', null).optional(),
    photo: Joi.string().allow('', null).optional(),
    schoolId: Joi.string().optional()
  }).unknown(true),
  
  attendance: Joi.object({
    rfid: Joi.string().required(),
    busId: Joi.string().optional(),
    studentId: Joi.string().optional(),
    status: Joi.string().valid('Checked In', 'Checked Out', 'Absent').optional()
  }).unknown(true),
  checkout: Joi.object({
    studentId: Joi.string().required()
  }).unknown(true),
  faceRecognition: Joi.object({
    studentId: Joi.string().required(),
    busId: Joi.string().allow('', null).optional(),
    confidence: Joi.number().min(0).max(100).optional()
  }).unknown(true),
  markAbsent: Joi.object({
    busId: Joi.string().allow('', null).optional()
  }).unknown(true),
  holiday: Joi.object({
    id: Joi.string().optional(),
    name: Joi.string().min(2).max(100).required(),
    date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required().messages({
      'string.pattern.base': 'Date must be in YYYY-MM-DD format'
    }),
    type: Joi.string().valid('Government Holiday', 'School Holiday', 'Special Leave', 'Working Day Override').required(),
    description: Joi.string().allow('', null).optional()
  }).unknown(true)
};

// Validation middleware factory
const validate = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        details: error.details.map(detail => detail.message)
      });
    }
    next();
  };
};

// Sanitize middleware
const sanitize = (req, res, next) => {
  if (req.body && typeof req.sanitize === 'function') {
    req.body = req.sanitize(req.body);
  }
  next();
};

module.exports = {
  rateLimiter,
  authRateLimiter,
  validate,
  sanitize,
  schemas
};
