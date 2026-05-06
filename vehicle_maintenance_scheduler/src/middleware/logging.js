const fs = require('fs');
const path = require('path');

// Ensure logs directory exists
const logsDir = path.join(__dirname, '../../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

const logFile = path.join(logsDir, `app-${new Date().toISOString().split('T')[0]}.log`);

/**
 * Logging Middleware - Records all HTTP requests and application events
 * Implements centralized logging as per requirements
 */
const loggingMiddleware = (req, res, next) => {
  const startTime = Date.now();
  const requestId = generateRequestId();

  // Store request metadata
  req.requestId = requestId;
  req.startTime = startTime;

  // Log request
  const logEntry = {
    timestamp: new Date().toISOString(),
    requestId,
    method: req.method,
    path: req.path,
    query: req.query,
    ip: req.ip,
    level: 'INFO',
    message: `Incoming ${req.method} request to ${req.path}`
  };

  writeLog(logEntry);

  // Intercept response
  const originalSend = res.send;
  res.send = function(data) {
    const duration = Date.now() - startTime;
    const responseLog = {
      timestamp: new Date().toISOString(),
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      level: res.statusCode >= 400 ? 'ERROR' : 'INFO',
      message: `Response sent - ${res.statusCode} ${duration}ms`
    };

    writeLog(responseLog);
    return originalSend.call(this, data);
  };

  next();
};

/**
 * Log application events
 */
const logEvent = (level, message, data = {}) => {
  const logEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    data
  };
  writeLog(logEntry);
};

/**
 * Write log to file
 */
const writeLog = (logEntry) => {
  try {
    fs.appendFileSync(logFile, JSON.stringify(logEntry) + '\n');
  } catch (err) {
    console.error('Failed to write log:', err);
  }
};

/**
 * Generate unique request ID
 */
const generateRequestId = () => {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
};

module.exports = loggingMiddleware;
module.exports.logEvent = logEvent;
