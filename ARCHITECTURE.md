## Architecture (brief)

Flow: API -> RabbitMQ (queue: `user_activities`) -> Consumer -> MongoDB

Components:

- API: validates requests, enforces IP rate limit (50 requests / 60s), publishes messages.
- RabbitMQ: durable queue, message persistence, consumer acknowledgments.
- Consumer: processes messages, writes to DB, sets `processedAt`.
- MongoDB: stores activities with fields `id`, `userId`, `eventType`, `timestamp`, `processedAt`, `payload`.

Message example:

```json
{
  "id": "uuid-v4",
  "userId": "uuid-v4",
  "eventType": "user_login",
  "timestamp": "2023-10-27T10:00:00Z",
  "payload": { "ip": "1.2.3.4" }
}
```

Run: `docker-compose up`.

Notes: durable queue, ack/nack handling, environment-driven config.

- Index management

### Validation: Joi

**Rationale:**

- Powerful schema validation
- Clear error messages
- Chainable API
- Extensible for custom validations

### Client Library: amqplib

**Rationale:**

- Pure Node.js implementation
- No external dependencies
- Excellent RabbitMQ protocol support
- Good error handling

---

## Data Flow

### Request Processing Flow

```
1. Client sends POST /api/v1/activities
                    ↓
2. Express receives request
                    ↓
3. Middleware processes:
   - Body parsing (express.json)
   - Rate limiting check
                    ↓
4. Controller validation:
   - Joi schema validation
   - UUID format check
   - Timestamp validation
                    ↓
5. If validation fails:
   - Return 400 Bad Request
   - Include error details
                    ↓
6. If rate limit exceeded:
   - Return 429 Too Many Requests
   - Include Retry-After header
                    ↓
7. Generate unique event ID (UUID v4)
                    ↓
8. Create activity object:
   - Add metadata (receivedAt)
   - Prepare for RabbitMQ
                    ↓
9. Publish to RabbitMQ:
   - Serialize to JSON
   - Set persistent flag
   - Send to queue
                    ↓
10. If publish succeeds:
    - Return 202 Accepted
    - Include eventId and timestamp
                    ↓
11. If publish fails:
    - Return 503 Service Unavailable
    - Log error
    - Retry on next request
```

### Message Processing Flow

```
1. Consumer starts:
   - Connect to RabbitMQ
   - Assert queue exists
   - Set prefetch=1
                    ↓
2. Wait for messages (blocking)
                    ↓
3. Message arrives:
   - Extract from queue
   - Store message reference
                    ↓
4. Parse message:
   - Convert Buffer to string
   - JSON.parse
   - Handle parse errors
                    ↓
5. Validate message:
   - Check required fields
   - Validate structure
                    ↓
6. If validation fails:
   - NACK with requeue=true
   - Message returns to queue
   - Log error
                    ↓
7. If validation succeeds:
   - Create Activity document
   - Set processedAt timestamp
                    ↓
8. Save to MongoDB:
   - Create document
   - Apply indexes
   - Handle duplicates
                    ↓
9. If save succeeds:
   - ACK message
   - Message removed from queue
   - Log success
                    ↓
10. If save fails:
    - NACK with requeue=true
    - Message returns to queue
    - Log error
    - Retry later
                    ↓
11. Loop back to wait for next message
```

---

## Error Handling Strategy

### API Service Error Handling

**Validation Errors (400 Bad Request):**

```javascript
if (error) {
  return res.status(400).json({
    error: "Bad Request",
    message: `Validation error: ${error.details[0].message}`,
  });
}
```

**Rate Limit Errors (429 Too Many Requests):**

```javascript
if (!limitResult.allowed) {
  res.set("Retry-After", limitResult.retryAfter);
  return res.status(429).json({
    error: "Too Many Requests",
    message: `Rate limit exceeded...`,
    retryAfter: limitResult.retryAfter,
  });
}
```

**Service Errors (503 Service Unavailable):**

```javascript
try {
  await publishMessage(activity);
} catch (pubError) {
  return res.status(503).json({
    error: "Service Unavailable",
    message: "Failed to queue the activity event...",
  });
}
```

### Consumer Service Error Handling

**Message Parsing Errors:**

```javascript
try {
  const message = JSON.parse(content);
} catch (error) {
  // NACK and requeue
  channel.nack(msg, false, true);
  console.error("Error parsing message:", error);
}
```

**Database Errors:**

```javascript
try {
  await activity.save();
} catch (error) {
  if (error.code === 11000) {
    // Duplicate key - don't requeue
    channel.ack(msg);
  } else {
    // Requeue for retry
    channel.nack(msg, false, true);
  }
}
```

### Retry Strategy

**RabbitMQ Message Requeue:**

- Failed processing → NACK with requeue=true
- Message goes back to queue
- Consumer retries indefinitely (consider adding max attempts)

**Future Enhancement - Dead Letter Queue:**

```javascript
// After N failed attempts, send to DLQ
const maxRetries = 3;
if (message.retryCount >= maxRetries) {
  channel.sendToQueue("activities_dlq", msg);
  channel.ack(msg);
} else {
  channel.nack(msg, false, true);
}
```

---

## Security Considerations

### 1. Input Validation

**Implemented:**

- Joi schema validation on all inputs
- Type checking (UUID v4, ISO-8601 dates)
- Length limits on strings
- Payload size limits (HTTP)

**Not Implemented (Future):**

- SQL injection (not applicable - using MongoDB)
- XSS (not applicable - backend API)

### 2. Rate Limiting

**Current Implementation:**

- In-memory token bucket
- Per-IP limiting
- 50 requests/minute

**Limitations:**

- Single instance only
- Data lost on restart
- No distributed rate limiting

**Future Enhancement:**

```javascript
// Redis-based distributed rate limiting
const redis = require("redis");
const redisClient = redis.createClient();
// Implement sliding window counter in Redis
```

### 3. Database Security

**Current:**

- MongoDB credentials in environment variables
- Basic authentication

**Recommendations:**

- Use MongoDB Atlas IP whitelist
- Enable authentication in production
- Use strong, auto-generated passwords
- Enable encryption at rest
- Enable encryption in transit (TLS)

### 4. RabbitMQ Security

**Current:**

- Default credentials (guest/guest)
- No SSL/TLS

**Recommendations:**

- Change default credentials
- Use certificate-based authentication
- Enable SSL/TLS for connections
- Restrict management UI access
- Enable per-queue permissions

### 5. API Security

**Current:**

- No authentication/authorization
- No HTTPS (development only)
- No CORS configuration

**Recommendations:**

- Implement API key authentication
- Use HTTPS in production
- Configure CORS headers
- Implement request signing
- Add DDoS protection (CloudFlare)

### 6. Secrets Management

**Current:**

- Environment variables in .env file
- Not tracked in git

**Recommendations:**

- Use Docker secrets
- Use HashiCorp Vault
- Use AWS Secrets Manager
- Rotate credentials regularly

---

## Scalability Strategy

### Horizontal Scaling

**API Service:**

```yaml
# docker-compose.yml with scaling
api:
  deploy:
    replicas: 3
  environment:
    # Redis-based distributed rate limiting
    REDIS_URL: redis://redis:6379
```

**Consumer Service:**

```yaml
consumer:
  deploy:
    replicas: 5 # Process 5 messages in parallel
  environment:
    PREFETCH: 1 # Fair distribution
```

**RabbitMQ:**

- Enable RabbitMQ clustering
- Distributed across nodes
- Disk-based persistence

**MongoDB:**

- Enable replication set
- Multiple secondaries for read scaling
- Horizontal sharding for write scaling

### Load Balancing

```
Internet
    ↓
[Nginx Load Balancer]
    ↓
├─→ API Instance 1
├─→ API Instance 2
└─→ API Instance 3
```

### Performance Optimization

**1. Database Indexing:**

- Covered indexes for common queries
- Index on `(userId, timestamp DESC)` for user history

**2. Caching (Future):**

```javascript
// Cache frequently accessed user data
const cache = new Map();
cache.set(userId, userData);
```

**3. Batch Processing (Future):**

```javascript
// Process multiple messages in batch
await Activity.insertMany(messages, { ordered: false });
```

**4. Connection Pooling:**

- MongoDB connection pool: 100 (configurable)
- RabbitMQ channel reuse

### Monitoring & Observability

**Metrics to Track:**

- Request rate (requests/second)
- Error rate (errors/requests)
- Latency (p50, p95, p99)
- Queue depth
- Consumer lag
- Database query performance

**Tools:**

- Prometheus (metrics collection)
- Grafana (visualization)
- ELK Stack (log aggregation)
- Jaeger (distributed tracing)

---

## Monitoring and Observability

### Logging Strategy

**API Service:**

```javascript
console.log("API Server is running on port", PORT);
console.error("Failed to connect to MongoDB:", err.message);
```

**Consumer Service:**

```javascript
console.log(`Processing message ${message.id}...`);
console.error("Error processing activity:", error.message);
```

### Health Checks

**API Health Endpoint:**

```
GET /health → 200 OK
```

**Docker Compose Health Check:**

```yaml
healthcheck:
  test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
  interval: 30s
  timeout: 10s
  retries: 3
```

### Monitoring Points

**RabbitMQ Management UI:**

- Queue depth
- Message rates
- Consumer count
- Connection status

**MongoDB:**

- Connection pool status
- Query performance
- Index usage
- Database size

**Docker Compose:**

```bash
docker-compose ps              # Service status
docker-compose logs -f        # Live logs
docker stats                  # Resource usage
```

---

## Conclusion

This architecture provides a solid foundation for:

- Scalable event ingestion
- Asynchronous processing
- Reliable message delivery
- Persistent data storage
- Rate limiting and abuse protection

Future enhancements should focus on:

- Distributed rate limiting (Redis)
- Dead letter queue handling
- Comprehensive monitoring (Prometheus/Grafana)
- Advanced retry strategies
- Multi-instance coordination
