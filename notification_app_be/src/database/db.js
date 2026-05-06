const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { logEvent } = require('../middleware/logging');

/**
 * Database initialization and management
 * Stage 2: Database Schema Design
 */
class Database {
  constructor() {
    const dbPath = path.join(__dirname, '../../notifications.db');
    this.db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        logEvent('ERROR', 'Database connection failed', { error: err.message });
        throw err;
      }
      logEvent('INFO', 'Database connected', { path: dbPath });
    });
  }

  initialize() {
    this.createTables();
  }

  /**
   * Create all required database tables with proper indexes
   * Stage 2: DB Schema, Stage 3: Optimization (indexes)
   */
  createTables() {
    this.db.serialize(() => {
      // Students table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS students (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => {
        if (err) logEvent('ERROR', 'Failed to create students table', { error: err.message });
        else logEvent('INFO', 'Students table created');
      });

      // Notifications table
      this.db.run(`
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          type TEXT NOT NULL,
          message TEXT NOT NULL,
          is_read BOOLEAN DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY(student_id) REFERENCES students(id),
          CONSTRAINT valid_type CHECK(type IN ('Event', 'Result', 'Placement'))
        )
      `, (err) => {
        if (err) logEvent('ERROR', 'Failed to create notifications table', { error: err.message });
        else logEvent('INFO', 'Notifications table created');
      });

      // Stage 3: Indexes for query optimization
      this.db.run(`
        CREATE INDEX IF NOT EXISTS idx_notifications_student_id_is_read 
        ON notifications(student_id, is_read)
      `, (err) => {
        if (err) logEvent('ERROR', 'Failed to create index', { error: err.message });
      });

      this.db.run(`
        CREATE INDEX IF NOT EXISTS idx_notifications_created_at 
        ON notifications(created_at DESC)
      `, (err) => {
        if (err) logEvent('ERROR', 'Failed to create index', { error: err.message });
      });

      this.db.run(`
        CREATE INDEX IF NOT EXISTS idx_notifications_student_type_created 
        ON notifications(student_id, type, created_at DESC)
      `, (err) => {
        if (err) logEvent('ERROR', 'Failed to create index', { error: err.message });
        else logEvent('INFO', 'Database indexes created');
      });

      // Notification queue for Stage 5 (reliable notifications)
      this.db.run(`
        CREATE TABLE IF NOT EXISTS notification_queue (
          id TEXT PRIMARY KEY,
          student_ids TEXT NOT NULL,
          message TEXT NOT NULL,
          type TEXT NOT NULL,
          status TEXT DEFAULT 'pending',
          failed_students TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT valid_status CHECK(status IN ('pending', 'processing', 'completed', 'failed'))
        )
      `, (err) => {
        if (err) logEvent('ERROR', 'Failed to create notification_queue table', { error: err.message });
        else logEvent('INFO', 'Notification queue table created');
      });
    });
  }

  /**
   * Run a query and return results
   */
  query(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          logEvent('ERROR', 'Database query failed', { error: err.message, sql });
          reject(err);
        } else {
          resolve(rows || []);
        }
      });
    });
  }

  /**
   * Run a query and return first result
   */
  queryOne(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          logEvent('ERROR', 'Database query failed', { error: err.message });
          reject(err);
        } else {
          resolve(row || null);
        }
      });
    });
  }

  /**
   * Execute without returning results
   */
  execute(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function(err) {
        if (err) {
          logEvent('ERROR', 'Database execute failed', { error: err.message });
          reject(err);
        } else {
          resolve({ lastID: this.lastID, changes: this.changes });
        }
      });
    });
  }

  close() {
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}

module.exports = Database;
