const express = require('express');
const path = require('path');
const loggingMiddleware = require('./middleware/logging');
const notificationRoutes = require('./routes/notifications');
const Database = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(express.json());
app.use(loggingMiddleware);

// Initialize database
const db = new Database();
db.initialize();

// Make db available to routes
app.locals.db = db;

// Routes
app.use('/api', notificationRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'campus-notifications',
    timestamp: new Date().toISOString() 
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
    timestamp: new Date().toISOString()
  });
});

app.listen(PORT, () => {
  console.log(`Campus Notifications Microservice running on port ${PORT}`);
});
