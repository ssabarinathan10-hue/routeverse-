const WebSocket = require('ws');
const url = require('url');
const jwt = require('jsonwebtoken');
const Bus = require('../models/Bus');
const { getDb } = require('./db');
const JWT_SECRET = process.env.JWT_SECRET || 'school-bus-tracking-secret-key-2024';

class WebSocketServer {
  constructor(server) {
    this.wss = new WebSocket.Server({ server });
    this.clients = new Set();
    this.userSockets = new Map(); // clientId -> Set of sockets
    
    this.wss.on('connection', (ws, req) => {
      // Authenticate socket connection via query parameter token
      let clientId = null;
      try {
        const parsedUrl = url.parse(req.url, true);
        const token = parsedUrl.query.token || req.headers['sec-websocket-protocol'];
        
        if (!token) {
          ws.close(4001, 'Unauthorized - Missing token');
          return;
        }

        const decoded = jwt.verify(token, JWT_SECRET);
        ws.user = decoded;
        clientId = decoded.role === 'admin' ? 'admin' : decoded.driverId;
      } catch (err) {
        ws.close(4002, 'Unauthorized - Invalid token');
        return;
      }

      console.log(`WebSocket client authenticated successfully: ${ws.user.email} (ID: ${clientId})`);
      this.clients.add(ws);
      
      // Register in userSockets map
      if (clientId) {
        if (!this.userSockets.has(clientId)) {
          this.userSockets.set(clientId, new Set());
        }
        this.userSockets.get(clientId).add(ws);
        
        // Broadcast online status if a driver connects
        if (ws.user.role === 'driver') {
          this.broadcastOnlineStatus(clientId, 'online');
        }
      }
      
      ws.on('message', (message) => {
        try {
          const data = JSON.parse(message);
          this.handleMessage(ws, data);
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      });
      
      const cleanup = () => {
        this.clients.delete(ws);
        if (clientId) {
          const sockets = this.userSockets.get(clientId);
          if (sockets) {
            sockets.delete(ws);
            if (sockets.size === 0) {
              this.userSockets.delete(clientId);
              
              // Broadcast offline status if driver disconnects
              if (ws.user.role === 'driver') {
                this.broadcastOnlineStatus(clientId, 'offline');
              }
            }
          }
        }
      };
      
      ws.on('close', cleanup);
      ws.on('error', cleanup);
      
      // Send initial bus data to new authenticated client
      this.sendBusData(ws);
    });
  }
  
  handleMessage(ws, data) {
    const db = getDb();
    
    switch (data.type) {
      case 'subscribe':
        ws.subscription = data.channels || ['buses'];
        break;
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong' }));
        break;
      case 'chatMessage':
        try {
          const msgId = 'MSG' + Date.now() + Math.floor(Math.random() * 1000);
          const driverId = ws.user.role === 'admin' ? data.to : ws.user.driverId;
          const sender = ws.user.role;
          const text = data.text;
          const msgType = data.msgType || 'text';
          const duration = data.duration || null;
          const timestamp = Date.now();
          
          const recipientId = data.to;
          const sockets = this.userSockets.get(recipientId);
          const status = (sockets && sockets.size > 0) ? 'Delivered' : 'Sent';
          
          // Save message to SQLite database
          db.prepare(
            'INSERT INTO chat_messages (id, driverId, sender, text, type, duration, status, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          ).run(msgId, driverId, sender, text, msgType, duration, status, timestamp);
          
          const msgData = {
            id: msgId,
            driverId,
            sender,
            text,
            type: msgType,
            duration,
            status,
            timestamp,
            time: new Date(timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
          };
          
          // Deliver message if recipient is online
          if (sockets && sockets.size > 0) {
            sockets.forEach(s => {
              if (s.readyState === WebSocket.OPEN) {
                s.send(JSON.stringify({
                  type: 'chatMessage',
                  data: msgData
                }));
              }
            });
          }
          
          // Reply back with ACK confirmation to sender
          ws.send(JSON.stringify({
            type: 'chatMessageAck',
            data: {
              id: msgId,
              driverId,
              sender,
              status,
              timestamp
            }
          }));
        } catch (err) {
          console.error('Error handling chatMessage:', err);
        }
        break;
      case 'typing':
        try {
          const recipientId = data.to;
          const sockets = this.userSockets.get(recipientId);
          if (sockets && sockets.size > 0) {
            const payload = JSON.stringify({
              type: 'typing',
              driverId: ws.user.role === 'admin' ? 'admin' : ws.user.driverId,
              isTyping: data.isTyping
            });
            sockets.forEach(s => {
              if (s.readyState === WebSocket.OPEN) {
                s.send(payload);
              }
            });
          }
        } catch (err) {
          console.error('Error handling typing state:', err);
        }
        break;
      default:
        console.log('Unknown message type:', data.type);
    }
  }
  
  isDriverOnline(driverId) {
    return this.userSockets.has(driverId);
  }
  
  broadcastOnlineStatus(driverId, status) {
    const message = JSON.stringify({
      type: 'onlineStatus',
      data: { driverId, status },
      timestamp: new Date().toISOString()
    });
    this.broadcast(message);
  }
  
  sendBusData(ws = null) {
    const buses = Bus.getAll();
    const message = JSON.stringify({
      type: 'busUpdate',
      data: buses,
      timestamp: new Date().toISOString()
    });
    
    if (ws) {
      ws.send(message);
    } else {
      this.broadcast(message);
    }
  }
  
  broadcast(message) {
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }
  
  broadcastAlert(alert) {
    const message = JSON.stringify({
      type: 'alert',
      data: alert,
      timestamp: new Date().toISOString()
    });
    this.broadcast(message);
  }
  
  broadcastAttendance(attendance) {
    const message = JSON.stringify({
      type: 'attendanceUpdate',
      data: attendance,
      timestamp: new Date().toISOString()
    });
    this.broadcast(message);
  }
}

module.exports = WebSocketServer;
