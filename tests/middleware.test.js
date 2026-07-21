const authMiddleware = require('../middleware/authMiddleware');
const jwt = require('jsonwebtoken');

describe('Authentication Middleware', () => {
  let req, res, next;

  beforeEach(() => {
    req = {
      headers: {}
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis()
    };
    next = jest.fn();
  });

  it('should pass with valid token', () => {
    const token = jwt.sign(
      { userId: 'U1234', email: 'test@example.com', role: 'parent' },
      process.env.JWT_SECRET
    );

    req.headers['authorization'] = `Bearer ${token}`;

    authMiddleware(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.user).toBeDefined();
    expect(req.user.userId).toBe('U1234');
  });

  it('should fail with missing authorization header', () => {
    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'Authorization token missing'
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('should fail with invalid token', () => {
    req.headers['authorization'] = 'Bearer invalid-token';

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('should fail with expired token', () => {
    const expiredToken = jwt.sign(
      { userId: 'U1234', email: 'test@example.com', role: 'parent' },
      process.env.JWT_SECRET,
      { expiresIn: '-1s' }
    );

    req.headers['authorization'] = `Bearer ${expiredToken}`;

    authMiddleware(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: 'Token expired'
    });
    expect(next).not.toHaveBeenCalled();
  });
});
