const { v4: uuidv4 } = require('uuid');
const { logEvent } = require('../middleware/logging');

/**
 * Notification Service
 * Handles all notification operations across stages 1-6
 */
class NotificationService {
  constructor(db) {
    this.db = db;
  }

  /**
   * Stage 1: Create a single notification
   */
  async createNotification(studentId, type, message) {
    const id = uuidv4();
    const sql = `
      INSERT INTO notifications (id, student_id, type, message, is_read, created_at)
      VALUES (?, ?, ?, ?, 0, datetime('now'))
    `;
    
    await this.db.execute(sql, [id, studentId, type, message]);
    logEvent('INFO', 'Notification created', { id, studentId, type });
    
    return { id, studentId, type, message, is_read: false };
  }

  /**
   * Stage 1: Get notifications for a student
   */
  async getNotifications(studentId, limit = 50, offset = 0) {
    const sql = `
      SELECT id, student_id, type, message, is_read, created_at
      FROM notifications
      WHERE student_id = ?
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `;
    
    const notifications = await this.db.query(sql, [studentId, limit, offset]);
    logEvent('INFO', 'Notifications retrieved', { studentId, count: notifications.length });
    
    return notifications;
  }

  /**
   * Stage 1: Get unread notifications count
   */
  async getUnreadCount(studentId) {
    const sql = `
      SELECT COUNT(*) as count
      FROM notifications
      WHERE student_id = ? AND is_read = 0
    `;
    
    const result = await this.db.queryOne(sql, [studentId]);
    return result?.count || 0;
  }

  /**
   * Stage 1: Mark notification as read
   */
  async markAsRead(notificationId) {
    const sql = `UPDATE notifications SET is_read = 1 WHERE id = ?`;
    await this.db.execute(sql, [notificationId]);
    logEvent('INFO', 'Notification marked as read', { id: notificationId });
  }

  /**
   * Stage 1: Mark all as read for student
   */
  async markAllAsRead(studentId) {
    const sql = `UPDATE notifications SET is_read = 1 WHERE student_id = ? AND is_read = 0`;
    const result = await this.db.execute(sql, [studentId]);
    logEvent('INFO', 'All notifications marked as read', { studentId, changes: result.changes });
    return result.changes;
  }

  /**
   * Stage 3: Optimized query to get unread notifications for a student
   * Uses proper indexing: idx_notifications_student_id_is_read
   */
  async getUnreadNotifications(studentId, limit = 20) {
    const sql = `
      SELECT id, student_id, type, message, is_read, created_at
      FROM notifications
      WHERE student_id = ? AND is_read = 0
      ORDER BY created_at DESC
      LIMIT ?
    `;
    
    const notifications = await this.db.query(sql, [studentId, limit]);
    return notifications;
  }

  /**
   * Stage 3: Get notifications from last N days
   * Optimized with idx_notifications_student_type_created index
   */
  async getNotificationsFromLastDays(studentId, days = 7, type = null) {
    const daysAgo = new Date();
    daysAgo.setDate(daysAgo.getDate() - days);
    
    let sql = `
      SELECT id, student_id, type, message, is_read, created_at
      FROM notifications
      WHERE student_id = ? AND created_at >= ?
    `;
    let params = [studentId, daysAgo.toISOString()];

    if (type) {
      sql += ` AND type = ?`;
      params.push(type);
    }

    sql += ` ORDER BY created_at DESC`;
    
    const notifications = await this.db.query(sql, params);
    logEvent('INFO', 'Notifications from last days retrieved', { 
      studentId, 
      days, 
      type, 
      count: notifications.length 
    });
    
    return notifications;
  }

  /**
   * Stage 5: Queue a bulk notification for reliability
   * Implements Stage 5: Reliable Notification System
   */
  async queueBulkNotification(studentIds, message, type) {
    const id = uuidv4();
    const sql = `
      INSERT INTO notification_queue (id, student_ids, message, type, status, created_at)
      VALUES (?, ?, ?, ?, 'pending', datetime('now'))
    `;
    
    await this.db.execute(sql, [
      id,
      JSON.stringify(studentIds),
      message,
      type
    ]);
    
    logEvent('INFO', 'Bulk notification queued', { 
      id, 
      studentCount: studentIds.length,
      type 
    });
    
    return id;
  }

  /**
   * Stage 5: Process notification queue with retry logic
   * Implements fault tolerance
   */
  async processBulkNotification(queueId) {
    // Get queue entry
    const queue = await this.db.queryOne(
      'SELECT * FROM notification_queue WHERE id = ?',
      [queueId]
    );

    if (!queue) {
      logEvent('ERROR', 'Queue entry not found', { queueId });
      throw new Error('Queue entry not found');
    }

    // Update status to processing
    await this.db.execute(
      'UPDATE notification_queue SET status = ? WHERE id = ?',
      ['processing', queueId]
    );

    const studentIds = JSON.parse(queue.student_ids);
    const failedStudents = [];

    // Process each student
    for (const studentId of studentIds) {
      try {
        await this.createNotification(studentId, queue.type, queue.message);
      } catch (error) {
        logEvent('WARN', 'Failed to create notification for student', { 
          studentId, 
          error: error.message 
        });
        failedStudents.push(studentId);
      }
    }

    // Update queue status
    const status = failedStudents.length === 0 ? 'completed' : 'failed';
    await this.db.execute(
      'UPDATE notification_queue SET status = ?, failed_students = ? WHERE id = ?',
      [status, JSON.stringify(failedStudents), queueId]
    );

    logEvent('INFO', 'Bulk notification processing complete', {
      queueId,
      total: studentIds.length,
      succeeded: studentIds.length - failedStudents.length,
      failed: failedStudents.length
    });

    return {
      queueId,
      total: studentIds.length,
      succeeded: studentIds.length - failedStudents.length,
      failed: failedStudents.length,
      failedStudents
    };
  }

  /**
   * Stage 6: Get priority inbox - Top 10 notifications with weighted scoring
   * Weight: Placement (weight 3) > Result (weight 2) > Event (weight 1)
   * Recent notifications score higher
   */
  async getPriorityInbox(studentId, limit = 10) {
    const sql = `
      SELECT 
        id, 
        student_id, 
        type, 
        message, 
        is_read, 
        created_at,
        CASE 
          WHEN type = 'Placement' THEN 3
          WHEN type = 'Result' THEN 2
          WHEN type = 'Event' THEN 1
          ELSE 0
        END as type_weight,
        CAST((julianday('now') - julianday(created_at)) as INTEGER) as days_old,
        (CASE 
          WHEN type = 'Placement' THEN 3
          WHEN type = 'Result' THEN 2
          WHEN type = 'Event' THEN 1
          ELSE 0
        END * (1.0 / (1.0 + CAST((julianday('now') - julianday(created_at)) as REAL)))) as priority_score
      FROM notifications
      WHERE student_id = ?
      ORDER BY priority_score DESC, created_at DESC
      LIMIT ?
    `;

    const notifications = await this.db.query(sql, [studentId, limit]);
    
    logEvent('INFO', 'Priority inbox retrieved', { 
      studentId, 
      count: notifications.length 
    });

    // Remove internal scoring fields from response
    return notifications.map(n => ({
      id: n.id,
      student_id: n.student_id,
      type: n.type,
      message: n.message,
      is_read: n.is_read,
      created_at: n.created_at
    }));
  }

  /**
   * Stage 4: Pagination helper for better performance
   */
  async getPaginatedNotifications(studentId, page = 1, pageSize = 20) {
    const offset = (page - 1) * pageSize;
    
    const notifications = await this.getNotifications(studentId, pageSize, offset);
    const countResult = await this.db.queryOne(
      'SELECT COUNT(*) as total FROM notifications WHERE student_id = ?',
      [studentId]
    );

    return {
      notifications,
      pagination: {
        page,
        pageSize,
        total: countResult?.total || 0,
        totalPages: Math.ceil((countResult?.total || 0) / pageSize)
      }
    };
  }
}

module.exports = NotificationService;
