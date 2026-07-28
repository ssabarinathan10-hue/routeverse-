const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const { authRateLimiter, validate, schemas } = require('../middleware/securityMiddleware');

// Public authentication routes (with alias support to prevent 404s)
router.post('/register', authRateLimiter, validate(schemas.register), authController.register);
router.post('/signup', authRateLimiter, validate(schemas.register), authController.register);
router.post('/check-email', authRateLimiter, authController.checkEmail);
router.post('/login', authRateLimiter, validate(schemas.login), authController.login);
router.post('/google', authRateLimiter, validate(schemas.googleLogin), authController.googleLogin);
router.post('/google-login', authRateLimiter, validate(schemas.googleLogin), authController.googleLogin);
router.post('/forgot-password', authRateLimiter, authController.forgotPassword);
router.post('/verify-otp', authRateLimiter, authController.verifyOtp);
router.post('/reset-password', authRateLimiter, authController.resetPassword);
router.get('/debug-otp', authController.getDebugOtp);

// Protected authentication routes
router.post('/logout', authMiddleware, authController.logout);
router.post('/refresh', authMiddleware, authController.refreshToken);
router.get('/profile', authMiddleware, authController.getProfile);
router.get('/me', authMiddleware, authController.getProfile);

module.exports = router;
