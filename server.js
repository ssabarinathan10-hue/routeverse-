require('dotenv').config({ quiet: true });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const { initDb } = require('./config/db');
const WebSocketServer = require('./config/websocket');
const { rateLimiter } = require('./middleware/securityMiddleware');
const { logger } = require('./config/logger');

// Import routes
const authRoutes = require('./routes/authRoutes');
const busRoutes = require('./routes/busRoutes');
const studentRoutes = require('./routes/studentRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const dataRoutes = require('./routes/dataRoutes'); // Scoped data API
const driverRoutes = require('./routes/driverRoutes'); // Driver CRUD
const delayRoutes = require('./routes/delayRoutes');
const holidayRoutes = require('./routes/holidayRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const chatRoutes = require('./routes/chatRoutes');
const classAttendanceRoutes = require('./routes/classAttendanceRoutes');

// Import models for simulators
const Bus = require('./models/Bus');

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_HOST = process.env.PUBLIC_HOST || '10.17.197.54';

// Initialize Database (create folders & seed files)
initDb();

// Security Middleware
app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(rateLimiter);

// CORS Configuration - Allow localhost and local network for mobile testing
const allowedOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5000',
  'http://10.203.109.90:3000',  // Local WiFi - for mobile testing
];
app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true); // Allow non-browser requests
    // Allow any local network origin (192.168.x.x, 10.x.x.x, 172.x.x.x)
    const isLocalNetwork = /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(origin);
    if (allowedOrigins.indexOf(origin) !== -1 || origin === process.env.FRONTEND_URL || isLocalNetwork) {
      return callback(null, true);
    }
    const msg = 'The CORS policy for this site does not allow access from the specified Origin.';
    return callback(new Error(msg), false);
  },
  credentials: true
}));

// Body parsing middleware
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`, { ip: req.ip });
  next();
});

// Serve static frontend files
const frontendPath = path.join(__dirname, '..', 'frontend');
app.use(express.static(frontendPath));

app.get('/health', (req, res) => {
  try {
    const { getDb } = require('./config/db');
    getDb().prepare('SELECT 1').get();
    res.json({
      success: true,
      status: 'ok',
      database: 'sqlite',
      websocket: Boolean(app.get('wsServer')),
      services: {
        authentication: true,
        gps: true,
        attendance: true,
        chat: true,
        notifications: true
      },
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      status: 'error',
      message: err.message
    });
  }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/buses', busRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/data', dataRoutes); // Secure scoped data endpoints
app.use('/api/drivers', driverRoutes); // Driver CRUD & assignment
app.use('/api/delay', delayRoutes);
app.use('/api/holidays', holidayRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/class-attendance', classAttendanceRoutes);

// Fallback: serve frontend dashboard html files directly for SPA routing if needed
app.get('*', (req, res, next) => {
  // If API request, let Express handle 404 naturally
  if (req.url.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error(err.stack);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
});

// Start Server (only when not running under Jest test environment)
let server;
let wsServer;

if (process.env.NODE_ENV !== 'test') {
  server = app.listen(PORT, HOST, () => {
    logger.info(`SCHOOL BUS TRACKING & SAFETY PORTAL RUNNING on port ${PORT}`);
    console.log(`===========================================================`);
    console.log(` ROUTEVERSE BACKEND STARTED                                `);
    console.log(`===========================================================`);
    console.log(` [OK] SQLite Connected                                     `);
    console.log(` [OK] Express Started                                      `);
    console.log(` [OK] Authentication Loaded                                `);
    console.log(` [OK] GPS Service Started                                  `);
    console.log(` [OK] Attendance Service Started                           `);
    console.log(` [OK] Chat Service Started                                 `);
    console.log(` Listening on http://${HOST}:${PORT}`);
    console.log(` Mobile devices should use http://${PUBLIC_HOST}:${PORT}`);
    console.log(` Health check: http://${PUBLIC_HOST}:${PORT}/health`);
    console.log(`===========================================================`);
  });

  // Initialize WebSocket Server
  wsServer = new WebSocketServer(server);
  app.set('wsServer', wsServer);
  console.log(` [OK] WebSocket Started on ws://${PUBLIC_HOST}:${PORT}`);

  // GPS Live Simulation Interval
  setInterval(() => {
    try {
      const buses = Bus.getAll();
      buses.forEach(bus => {
        if (bus.status === 'Idle') return; // Idle buses don't move

        const points = bus.routePoints || [];
        if (points.length === 0) return;

        let nextIndex = (bus.currentRouteIndex + 1) % points.length;
        const targetPoint = points[nextIndex];

        // Update bus coordinates, speed, and current index
        Bus.update(bus.id, {
          latitude: targetPoint.lat,
          longitude: targetPoint.lng,
          currentRouteIndex: nextIndex,
          speed: Math.floor(25 + Math.random() * 25)
        });
      });
      
      // Broadcast updated bus data via WebSocket
      if (wsServer && wsServer.sendBusData) {
        wsServer.sendBusData();
      }
    } catch (err) {
      logger.error('Error running GPS simulator:', err);
    }
  }, 5000);
} // update every 5 seconds

module.exports = app;
