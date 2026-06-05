# Event-Driven User Activity Service with RabbitMQ and Rate Limiting

A production-ready microservice architecture for tracking user activities using event-driven patterns with RabbitMQ, rate limiting, and persistent storage.

## Overview

This project demonstrates a scalable, resilient activity tracking system that:

- **Ingests events** via a REST API with input validation and rate limiting
- **Queues messages** asynchronously using RabbitMQ for decoupling
- **Processes events** in a separate worker service for data persistence
- **Stores activities** in MongoDB with proper indexing
- **Containerizes everything** with Docker Compose for easy deployment
- **Includes comprehensive tests** for reliability and quality assurance

## Architecture

````
┌─────────────────────────────────────────────────────────────────┐
│                        Client Applications                      │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         │ HTTP POST /api/v1/activities
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API Service                                │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  • Input Validation (Joi)                              │   │
│  │  • IP-based Rate Limiting (50 req/min)                 │   │
│  │  • RabbitMQ Publisher                                  │   │
│  │  • Health Check Endpoint                               │   │
│  └─────────────────────────────────────────────────────────┘   │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         │ Publish Messages
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                    RabbitMQ Broker                              │
│  Queue: user_activities (Durable)                              │
│  Management UI: http://localhost:15672                         │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         │ Consume Messages
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                  Consumer Service                               │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  • RabbitMQ Consumer                                    │   │
│  │  • Message Parsing & Validation                        │   │
│  │  • Activity Processor                                  │   │
│  │  • Database Persistence                                │   │
│  └─────────────────────────────────────────────────────────┘   │
└────────────────────────┬────────────────────────────────────────┘
│   │   ├── utils/
│   │   └── consumer.test.js               # Unit tests
│
# API Configuration

### RabbitMQ Management Dashboard

Access the RabbitMQ management UI at `http://localhost:15672`:

1. **Username:** guest
2. **Password:** guest

Here you can:

- Monitor queue depth
- View message rates
- Check consumer status
- Inspect message payloads

### View Logs

```bash
# API service logs
docker-compose logs -f api

# Consumer service logs
docker-compose logs -f consumer

# RabbitMQ logs
docker-compose logs -f rabbitmq

# Database logs
docker-compose logs -f database

# All logs
docker-compose logs -f
````

### MongoDB Shell Access

```bash
# Access MongoDB shell
docker-compose exec database mongosh -u user -p password activity_db

# List all databases
show dbs

# Use activity_db
use activity_db

# View activities collection
db.activities.find().limit(10)

# Count total activities
db.activities.countDocuments()

# Find activities by user
db.activities.find({ userId: "a1b2c3d4-e5f6-7890-1234-567890abcdef" })

# Aggregate by event type
db.activities.aggregate([
  { $group: { _id: "$eventType", count: { $sum: 1 } } }
])
```

## Performance Considerations

### Rate Limiting

- **Algorithm:** Token Bucket
- **Limit:** 50 requests per 60 seconds per IP
- **Headers:** Rate limit info included in all responses
- **Retry-After:** Provided on 429 responses

### Message Processing

- **Queue:** Durable queue persists to disk
- **Acknowledgment:** Automatic after successful processing
- **Requeue:** Failed messages requeued automatically
- **Throughput:** Single worker with prefetch=1 for fairness

### Database Optimization

- **Indexes:**
  - `id` (unique, primary identifier)
  - `userId` (user lookups)
  - `eventType` (event filtering)
  - `timestamp` (time-based queries)
  - Compound: `userId + timestamp`, `eventType + timestamp`

- **TTL Index (Optional):**
  ```javascript
  db.activities.createIndex(
    { processedAt: 1 },
    { expireAfterSeconds: 2592000 },
  ); // 30 days
  ```

## Development Workflow

### Local Development (without Docker)

```bash
# Install dependencies
npm install --prefix api
npm install --prefix consumer

# Start MongoDB (requires local MongoDB)
# Start RabbitMQ (requires local RabbitMQ)

# Run API service
npm start --prefix api

# In another terminal, run consumer
npm start --prefix consumer
```

### Development with Docker

```bash
# Build and start services
docker-compose up -d --build

# Rebuild after code changes
docker-compose up -d --build --force-recreate

# Restart specific service
docker-compose restart api
docker-compose restart consumer

# Stop all services
docker-compose down

# Stop and remove volumes (clean slate)
docker-compose down -v
```

## Security Considerations

1. **Environment Variables:** Never commit `.env` files; use `.env.example`
2. **MongoDB Credentials:** Should be strong in production
3. **RabbitMQ Credentials:** Change default guest/guest in production
4. **Input Validation:** All inputs validated with Joi
5. **Rate Limiting:** Protects API from abuse
6. **Message Persistence:** Durable queues prevent message loss

## 🚨 Troubleshooting

### Service won't start

```bash
# Check logs
docker-compose logs

# Verify all services are running
docker-compose ps

# Restart services
docker-compose restart
```

### RabbitMQ connection error

```bash
# Wait for RabbitMQ to start
docker-compose logs rabbitmq

# Verify RabbitMQ is healthy
docker-compose exec rabbitmq rabbitmq-diagnostics ping
```

### MongoDB connection issues

```bash
# Check MongoDB logs
docker-compose logs database

# Verify MongoDB is running
docker-compose exec database mongosh -u user -p password --eval "db.runCommand({ping: 1})"
```

### Rate limiting too strict/permissive

Modify environment variables:

```env
RATE_LIMIT_WINDOW_MS=60000     # Change window (ms)
RATE_LIMIT_MAX_REQUESTS=100    # Change request limit
```

## Additional Documentation

- [API_DOCS.md](./API_DOCS.md) - Detailed API specifications
- [ARCHITECTURE.md](./ARCHITECTURE.md) - Detailed architecture decisions

## Key Design Decisions

1. **Event-Driven Pattern:** Decouples API from processing for scalability
2. **RabbitMQ:** Reliable message queuing with persistence
3. **MongoDB:** Flexible schema for variable payloads
4. **In-Memory Rate Limiter:** Simple, fast, sufficient for single-instance
5. **Health Checks:** Built-in for container orchestration
6. **Graceful Shutdown:** Proper cleanup on service termination

## Scaling Recommendations

### Horizontal Scaling

1. **Multiple API Instances:** Use load balancer (Nginx, AWS ELB)
2. **Redis-based Rate Limiting:** For distributed rate limiting across instances
3. **Multiple Consumer Instances:** Each gets prefetched messages for parallelism
4. **MongoDB Replication:** For high availability

### Vertical Scaling

1. Increase `RATE_LIMIT_MAX_REQUESTS` for higher throughput
2. Increase consumer `prefetch` count for faster processing
3. Add MongoDB indexes for frequently queried fields
