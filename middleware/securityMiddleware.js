const rateLimit = require('express-rate-limit');
const Joi = require('joi');
const expressSanitizer = require('express-sanitizer');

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

// Input validation schemas (relaxed for development)
const schemas = {
  register: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string()
      .min(8)
      .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*])/)
      .required()
      .messages({
        'string.pattern.base': 'Password must include uppercase, lowercase, number, and special character'
      }),
    name: Joi.string().min(2).max(50).required(),
    role: Joi.string().valid('admin', 'parent', 'driver', 'school').required()
  }),
  
  login: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required(),
    role: Joi.string().valid('admin', 'parent', 'driver', 'school').optional()
  }),

  googleLogin: Joi.object({
    email: Joi.string().email().required(),
    name: Joi.string().min(2).max(50).required(),
    role: Joi.string().valid('admin', 'parent', 'driver').required()
  }),
  
  bus: Joi.object({
    id: Joi.string().optional(),
    busNumber: Joi.string().required(),
    plateNumber: Joi.string().allow('', null).optional(),
    driverId: Joi.string().allow('', null).optional(),
    capacity: Joi.number().integer().min(1).max(100).optional(),
    status: Joi.string().valid('On Route', 'Idle', 'Delayed', 'Maintenance').optional(),
    schoolId: Joi.string().optional()
  }),
  
  student: Joi.object({
    rfid: Joi.string().required(),
    name: Joi.string().min(2).max(50).required(),
    age: Joi.number().integer().min(1).max(100).optional(),
    grade: Joi.string().required(),
    parentPhone: Joi.string().pattern(/^\+?[\d\s-]+$/).required(),
    parentEmail: Joi.string().email().required(),
    busId: Joi.string().allow('Unassigned', '', null).optional(),
    address: Joi.string().allow('', null).optional(),
    gender: Joi.string().valid('male', 'female').optional(),
    photo: Joi.string().allow('', null).optional(),
    schoolId: Joi.string().optional()
  }),
  
  attendance: Joi.object({
    rfid: Joi.string().required(),
    busId: Joi.string().optional(),
    studentId: Joi.string().optional(),
    status: Joi.string().valid('Checked In', 'Checked Out', 'Absent').optional()
  }),
  checkout: Joi.object({
    studentId: Joi.string().required()
  }),
  faceRecognition: Joi.object({
    studentId: Joi.string().required(),
    busId: Joi.string().allow('', null).optional(),
    confidence: Joi.number().min(0).max(100).optional()
  }),
  markAbsent: Joi.object({
    busId: Joi.string().allow('', null).optional()
  }),
  holiday: Joi.object({
    id: Joi.string().optional(),
    name: Joi.string().min(2).max(100).required(),
    date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required().messages({
      'string.pattern.base': 'Date must be in YYYY-MM-DD format'
    }),
    type: Joi.string().valid('Government Holiday', 'School Holiday', 'Special Leave', 'Working Day Override').required(),
    description: Joi.string().allow('', null).optional()
  })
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
