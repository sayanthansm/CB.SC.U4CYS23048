# Campus Notification System Design

## Overview
A microservice for managing real-time notifications for campus students across three notification types: Events, Results, and Placements.

---

## Stage 1: REST API Design & Contract

### API Endpoints

#### 1. Create Notification
```
POST /api/notifications
Content-Type: application/json

Request:
{
  "studentId": "student-123",
  "type": "Placement",
  "message": "CSX Corporation hiring - Apply now!"
}

Response (201):
{
  "data": {
    "id": "uuid",
    "studentId": "student-123",
    "type": "Placement",
    "message": "CSX Corporation hiring - Apply now!",
    "is_read": false
  },
  "timestamp": "2026-04-22T10:30:00.000Z",
  "status": "success"
}
```

#### 2. Get Notifications (with Pagination)
```
GET /api/notifications/{studentId}?page=1&pageSize=20

Response (200):
{
  "data": [
    {
      "id": "uuid",
      "student_id": "student-123",
      "type": "Placement",
      "message": "CSX Corporation hiring",
      "is_read": false,
      "created_at": "2026-04-22T10:30:00.000Z"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 20,
    "total": 100,
    "totalPages": 5
  },
  "timestamp": "2026-04-22T10:30:00.000Z",
  "status": "success"
}
```

#### 3. Get Unread Notifications
```
GET /api/notifications/{studentId}/unread?limit=20

Response (200):
{
  "data": [...],
  "unreadCount": 5,
  "timestamp": "2026-04-22T10:30:00.000Z",
  "status": "success"
}
```

#### 4. Mark as Read
```
PUT /api/notifications/{notificationId}/read

Response (200):
{
  "data": {
    "id": "uuid",
    "is_read": true
  },
  "status": "success"
}
```

#### 5. Mark All as Read
```
PUT /api/notifications/{studentId}/read-all

Response (200):
{
  "data": {
    "studentId": "student-123",
    "markedAsRead": 5
  },
  "status": "success"
}
```

### Real-Time Notification Mechanism

**Proposed Solution:** WebSocket Connection
```javascript
// Client connects
const socket = io('http://notification-service:3001', {
  auth: { studentId: 'student-123' }
});

// Server broadcasts notification
socket.emit('notification', {
  id: 'uuid',
  type: 'Placement',
  message: 'New opportunity!',
  createdAt: timestamp
});

// Client receives
socket.on('notification', (data) => {
  console.log('New notification:', data);
});
```

**Alternative:** Long Polling for clients that don't support WebSockets
```
GET /api/notifications/{studentId}/stream?since={timestamp}
```

---

## Stage 2: Database Schema Design

### Schema Rationale

#### students Table
- Stores student information
- Primary key: `id` (UUID) for distributed systems
- `email` is unique for authentication

```sql
CREATE TABLE students (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### notifications Table
- Core table for all notifications
- `type` restricted to enum values for data integrity
- `is_read` boolean for quick unread queries
- Foreign key ensures referential integrity

```sql
CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(student_id) REFERENCES students(id),
  CONSTRAINT valid_type CHECK(type IN ('Event', 'Result', 'Placement'))
);
```

#### notification_queue Table
- Stage 5: Ensures reliable bulk notifications
- `status` tracks processing state
- `failed_students` stores JSON array of failures for retry logic

```sql
CREATE TABLE notification_queue (
  id TEXT PRIMARY KEY,
  student_ids TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  failed_students TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT valid_status CHECK(status IN ('pending', 'processing', 'completed', 'failed'))
);
```

### Scalability Considerations

**Current Design (SQLite):**
- Good for: Development, testing, single-server deployments
- Limitations at scale: ~10,000 concurrent connections

**Production Scaling (PostgreSQL/MySQL):**

1. **Partition by student_id** for horizontal scaling
2. **Partitioning Strategy:**
   ```sql
   -- Range partition by student_id hash
   CREATE TABLE notifications_partition_1 PARTITION OF notifications
   FOR VALUES FROM (0) TO (10000);
   ```

3. **Archive old notifications:**
   ```sql
   -- Move notifications older than 90 days to archive
   ALTER TABLE notifications
   ADD CONSTRAINT check_created_at CHECK (created_at > NOW() - INTERVAL '90 days');
   ```

4. **Sharding across multiple databases:**
   - Route based on student_id % number_of_shards
   - Each shard handles ~100,000 students

---

## Stage 3: Query Optimization

### Problem Query (Slow)
```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

**Why it's slow:**
- No index on `(studentID, isRead)` combination
- Full table scan required
- With 5M+ notifications, this scans millions of rows

### Optimized Query
```sql
SELECT id, student_id, type, message, is_read, created_at
FROM notifications
WHERE student_id = ? AND is_read = 0
ORDER BY created_at DESC
LIMIT 20;
```

### Index Strategy

**Index 1: Composite index for student + read status**
```sql
CREATE INDEX idx_notifications_student_id_is_read 
ON notifications(student_id, is_read);
-- Allows quick filtering: WHERE student_id = ? AND is_read = 0
```

**Index 2: Timestamp index for range queries**
```sql
CREATE INDEX idx_notifications_created_at 
ON notifications(created_at DESC);
-- Enables efficient sorting: ORDER BY created_at DESC
```

**Index 3: Multi-column composite for both filters and type**
```sql
CREATE INDEX idx_notifications_student_type_created 
ON notifications(student_id, type, created_at DESC);
-- Covers: WHERE student_id = ? AND type = ? ORDER BY created_at DESC
```

### Query Optimization Examples

**Stage 3 Query: Find placement notifications in last 7 days**
```sql
SELECT id, student_id, type, message, is_read, created_at
FROM notifications
WHERE student_id = ? 
  AND type = 'Placement'
  AND created_at >= datetime('now', '-7 days')
ORDER BY created_at DESC;
-- Uses: idx_notifications_student_type_created (most selective first)
```

**Index Effectiveness:**
- Without index: ~2000ms (full scan of 5M rows)
- With composite index: ~5ms (seeks directly to matching rows)
- 400x performance improvement

---

## Stage 4: Performance Optimization

### Problem
Notifications fetched on every page load causing DB overwhelming and bad UX.

### Solution 1: Pagination (Recommended)
**Tradeoff:** Minimal performance gain, better UX
```
GET /api/notifications/{studentId}?page=1&pageSize=20
```
- Only fetch 20 items instead of all
- Results in 100x faster queries
- Better memory usage

### Solution 2: Caching Layer
**Tradeoff:** Stale data, complex invalidation
```javascript
// Cache unread notifications for 5 minutes
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

app.get('/api/notifications/:studentId/unread', (req, res) => {
  const key = `unread:${studentId}`;
  
  // Check cache
  if (cache.has(key) && Date.now() - cache.get(key).time < CACHE_TTL) {
    return res.json(cache.get(key).data);
  }
  
  // Fetch from DB
  const data = fetchFromDB(studentId);
  cache.set(key, { data, time: Date.now() });
  res.json(data);
});
```

### Solution 3: Lazy Loading / Infinite Scroll
**Tradeoff:** Better UX, slightly higher DB load
- Load 20 items initially
- Load 20 more on scroll
- Infinite scroll pattern

### Solution 4: Read Status Aggregation
**Tradeoff:** Need separate updates
```sql
-- Cache unread count separately
CREATE TABLE notification_stats (
  student_id TEXT PRIMARY KEY,
  unread_count INT DEFAULT 0,
  last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(student_id) REFERENCES students(id)
);

-- Update on notification create/read
UPDATE notification_stats 
SET unread_count = unread_count + 1 
WHERE student_id = ?;
```

### Recommended Implementation Stack
1. **Pagination** for main list (prevents overload)
2. **Separate cache** for unread count (5-min TTL)
3. **Composite indexes** from Stage 3
4. **Connection pooling** to limit DB connections

---

## Stage 5: Reliable Notification System

### Problem
The pseudocode implementation fails midway:
```javascript
function notify_all(student_ids, message) {
  for (student_id in student_ids) {
    send_email(student_id, message)      // Fails after 200
    save_to_db(student_id, message)
    push_to_app(student_id, message)     // May not execute
  }
}
```

**Issues:**
- If send_email fails at #200, remaining students get no notification
- No retry logic for failures
- No tracking of partial failures
- Inconsistent state across systems

### Solution: Queue-Based Architecture

```
┌─────────────┐
│ notify_all  │
│   request   │
└──────┬──────┘
       │
       ▼
┌─────────────────────────┐
│ Queue Entry Created     │  (Persistent)
│ status: 'pending'       │
└──────┬──────────────────┘
       │
       ▼
┌─────────────────────────┐
│ Process Queue           │  (Reliable)
│ status: 'processing'    │
└──────┬──────────────────┘
       │
       ├─────┬─────┬─────┐
       ▼     ▼     ▼     ▼
    [S1] [S2] [S3] [S4] ...
    
    Success: Save to DB
    Failure: Add to failed list
       │
       ▼
┌──────────────────────────┐
│ Update Queue Status      │
│ status: 'completed'/'failed'
│ failed_students: [...]   │
└──────────────────────────┘
```

### Implementation

```javascript
// Stage 5: Reliable notification queue
async function processBulkNotification(queueId) {
  const queue = await db.getQueueEntry(queueId);
  
  // Mark as processing
  await db.updateQueueStatus(queueId, 'processing');
  
  const studentIds = JSON.parse(queue.student_ids);
  const failedStudents = [];
  
  // Process with retry logic
  for (const studentId of studentIds) {
    try {
      // Try to create notification
      await createNotification(studentId, queue.type, queue.message);
    } catch (error) {
      // Log failure but continue
      failedStudents.push({
        studentId,
        error: error.message,
        timestamp: new Date()
      });
    }
  }
  
  // Mark complete with failure list
  const status = failedStudents.length === 0 ? 'completed' : 'failed';
  await db.updateQueue(queueId, {
    status,
    failed_students: JSON.stringify(failedStudents)
  });
  
  // Retry failed students later
  if (failedStudents.length > 0) {
    scheduleRetry(queueId, failedStudents);
  }
}
```

### Retry Logic
```javascript
async function scheduleRetry(queueId, failedStudents, attemptNum = 1) {
  if (attemptNum > MAX_RETRIES) {
    logEvent('ERROR', 'Max retries exceeded', { queueId });
    return;
  }
  
  // Exponential backoff: 1min, 5min, 30min, ...
  const delay = Math.pow(5, attemptNum - 1) * 60 * 1000;
  
  setTimeout(async () => {
    for (const { studentId } of failedStudents) {
      try {
        await createNotification(studentId, ...);
      } catch (error) {
        // Retry again
        scheduleRetry(queueId, [{ studentId }], attemptNum + 1);
      }
    }
  }, delay);
}
```

---

## Stage 6: Priority Inbox

### Algorithm: Weighted Scoring

**Weight by Type:**
- Placement: 3x weight (most important)
- Result: 2x weight
- Event: 1x weight

**Weight by Recency:**
- Recent notifications score higher
- Formula: `score = type_weight × (1 / (1 + days_old))`

### Examples

```
Notification 1: Placement, 1 day old
Score = 3 × (1 / (1 + 1)) = 3 × 0.5 = 1.5

Notification 2: Result, 1 day old
Score = 2 × (1 / (1 + 1)) = 2 × 0.5 = 1.0

Notification 3: Event, 0 days old (today)
Score = 1 × (1 / (1 + 0)) = 1 × 1.0 = 1.0

Notification 4: Placement, 5 days old
Score = 3 × (1 / (1 + 5)) = 3 × 0.167 = 0.5

Ranking: [1] > [2], [3] > [4]
```

### SQL Query

```sql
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
  (CASE 
    WHEN type = 'Placement' THEN 3
    WHEN type = 'Result' THEN 2
    WHEN type = 'Event' THEN 1
    ELSE 0
  END * (1.0 / (1.0 + CAST((julianday('now') - julianday(created_at)) as REAL)))) 
    as priority_score
FROM notifications
WHERE student_id = ?
ORDER BY priority_score DESC, created_at DESC
LIMIT 10;
```

### Response Format

```json
{
  "data": [
    {
      "id": "uuid1",
      "type": "Placement",
      "message": "Advanced Micro Devices Inc. hiring",
      "is_read": false,
      "created_at": "2026-04-22T17:49:42"
    },
    {
      "id": "uuid2",
      "type": "Placement",
      "message": "CSX Corporation hiring",
      "is_read": false,
      "created_at": "2026-04-22T17:51:18"
    },
    {
      "id": "uuid3",
      "type": "Result",
      "message": "mid-sem results published",
      "is_read": true,
      "created_at": "2026-04-22T17:50:54"
    }
  ],
  "count": 3,
  "message": "Priority inbox ordered by type weight (Placement > Result > Event) and recency",
  "timestamp": "2026-04-22T17:50:42",
  "status": "success"
}
```

### Priority Inbox Endpoint

```
GET /api/notifications/{studentId}/priority-inbox?limit=10

Returns top 10 notifications sorted by priority score
```

---

## Summary of All Stages

| Stage | Focus | Key Deliverable |
|-------|-------|-----------------|
| 1 | API Design | REST endpoints, JSON schemas, real-time mechanism |
| 2 | Database | Schema, foreign keys, enums, queue table |
| 3 | Query Optimization | Composite indexes, query analysis, 400x speedup |
| 4 | Performance | Pagination, caching, lazy loading strategies |
| 5 | Reliability | Queue system, retry logic, failure handling |
| 6 | Priority | Weighted scoring algorithm, top-N retrieval |

---

## Architecture Diagram

```
┌─────────────────┐
│   API Layer     │
├─────────────────┤
│ POST /create    │
│ GET /list       │
│ PUT /read       │
│ GET /priority   │
└────────┬────────┘
         │
┌────────▼────────────┐
│  Service Layer      │
├─────────────────────┤
│ createNotification  │
│ getNotifications    │
│ getPriorityInbox    │
│ processBulkQueue    │
└────────┬────────────┘
         │
┌────────▼──────────────┐
│   Data Layer          │
├───────────────────────┤
│ students              │
│ notifications         │
│ notification_queue    │
└───────────────────────┘
```

---

## Testing Endpoints

```bash
# Create notification
curl -X POST http://localhost:3001/api/notifications \
  -H "Content-Type: application/json" \
  -d '{"studentId":"s1","type":"Placement","message":"New job!"}'

# Get notifications
curl http://localhost:3001/api/notifications/s1?page=1&pageSize=20

# Get priority inbox
curl http://localhost:3001/api/notifications/s1/priority-inbox

# Mark all as read
curl -X PUT http://localhost:3001/api/notifications/s1/read-all
```
