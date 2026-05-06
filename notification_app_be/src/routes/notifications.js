const express = require('express');
const { v4: uuidv4 } = require('uuid');
const NotificationService = require('../services/notificationService');
const { logEvent } = require('../middleware/logging');

const router = express.Router();

/**
 * Stage 1: API Endpoints for Notification System
 */

/**
 * POST /api/notifications
 * Create a notification for a student
 */
router.post('/notifications', async (req, res, next) => {
  try {
    const { studentId, type, message } = req.body;
    
    if (!studentId || !type || !message) {
      return res.status(400).json({ 
        error: 'Missing required fields: studentId, type, message' 
      });
    }

    if (!['Event', 'Result', 'Placement'].includes(type)) {
      return res.status(400).json({ 
        error: 'Invalid type. Must be one of: Event, Result, Placement' 
      });
    }

    const service = new NotificationService(req.app.locals.db);
    const notification = await service.createNotification(studentId, type, message);

    res.status(201).json({
      data: notification,
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to create notification', { error: error.message });
    next(error);
  }
});

/**
 * GET /api/notifications/:studentId
 * Get all notifications for a student (with pagination)
 */
router.get('/notifications/:studentId', async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const { page = 1, pageSize = 20 } = req.query;

    const service = new NotificationService(req.app.locals.db);
    const result = await service.getPaginatedNotifications(
      studentId, 
      parseInt(page), 
      parseInt(pageSize)
    );

    res.json({
      data: result.notifications,
      pagination: result.pagination,
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to get notifications', { error: error.message });
    next(error);
  }
});

/**
 * GET /api/notifications/:studentId/unread
 * Get unread notifications for a student
 */
router.get('/notifications/:studentId/unread', async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const { limit = 20 } = req.query;

    const service = new NotificationService(req.app.locals.db);
    const [notifications, count] = await Promise.all([
      service.getUnreadNotifications(studentId, parseInt(limit)),
      service.getUnreadCount(studentId)
    ]);

    res.json({
      data: notifications,
      unreadCount: count,
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to get unread notifications', { error: error.message });
    next(error);
  }
});

/**
 * GET /api/notifications/:studentId/priority-inbox
 * Stage 6: Get priority inbox (top 10 with weighted scoring)
 */
router.get('/notifications/:studentId/priority-inbox', async (req, res, next) => {
  try {
    const { studentId } = req.params;
    const { limit = 10 } = req.query;

    const service = new NotificationService(req.app.locals.db);
    const notifications = await service.getPriorityInbox(studentId, parseInt(limit));

    res.json({
      data: notifications,
      count: notifications.length,
      message: 'Priority inbox ordered by type weight (Placement > Result > Event) and recency',
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to get priority inbox', { error: error.message });
    next(error);
  }
});

/**
 * GET /api/notifications/:studentId/last-days/:days
 * Stage 3: Get notifications from last N days (optimized)
 */
router.get('/notifications/:studentId/last-days/:days', async (req, res, next) => {
  try {
    const { studentId, days } = req.params;
    const { type } = req.query;

    const service = new NotificationService(req.app.locals.db);
    const notifications = await service.getNotificationsFromLastDays(
      studentId, 
      parseInt(days),
      type
    );

    res.json({
      data: notifications,
      count: notifications.length,
      days: parseInt(days),
      type: type || 'all',
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to get notifications from last days', { error: error.message });
    next(error);
  }
});

/**
 * PUT /api/notifications/:notificationId/read
 * Mark a notification as read
 */
router.put('/notifications/:notificationId/read', async (req, res, next) => {
  try {
    const { notificationId } = req.params;

    const service = new NotificationService(req.app.locals.db);
    await service.markAsRead(notificationId);

    res.json({
      data: { id: notificationId, is_read: true },
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to mark notification as read', { error: error.message });
    next(error);
  }
});

/**
 * PUT /api/notifications/:studentId/read-all
 * Mark all notifications as read for a student
 */
router.put('/notifications/:studentId/read-all', async (req, res, next) => {
  try {
    const { studentId } = req.params;

    const service = new NotificationService(req.app.locals.db);
    const changesCount = await service.markAllAsRead(studentId);

    res.json({
      data: { studentId, markedAsRead: changesCount },
      timestamp: new Date().toISOString(),
      status: 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to mark all as read', { error: error.message });
    next(error);
  }
});

/**
 * POST /api/notifications/bulk
 * Stage 5: Queue bulk notifications for reliable delivery
 */
router.post('/notifications/bulk', async (req, res, next) => {
  try {
    const { studentIds, message, type } = req.body;

    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ 
        error: 'Missing or invalid studentIds (must be non-empty array)' 
      });
    }

    if (!message || !type) {
      return res.status(400).json({ 
        error: 'Missing required fields: message, type' 
      });
    }

    const service = new NotificationService(req.app.locals.db);
    const queueId = await service.queueBulkNotification(studentIds, message, type);

    // Process immediately
    const result = await service.processBulkNotification(queueId);

    res.status(202).json({
      data: result,
      queueId,
      message: 'Bulk notification processed',
      timestamp: new Date().toISOString(),
      status: result.failed > 0 ? 'partial_success' : 'success'
    });
  } catch (error) {
    logEvent('ERROR', 'Failed to queue bulk notifications', { error: error.message });
    next(error);
  }
});

module.exports = router;
