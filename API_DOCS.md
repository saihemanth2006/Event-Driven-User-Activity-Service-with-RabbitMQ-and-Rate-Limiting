# API Documentation

## Base URL

```
http://localhost:3000
```

## Overview

The Event-Driven Activity Tracking API provides endpoints for ingesting user activity events. All endpoints return JSON responses and support the standard HTTP status codes.

## Authentication

Currently, the API does not require authentication. In production, consider implementing:

- API Keys
- JWT Bearer tokens
- OAuth 2.0

## Content-Type

All requests should include the `Content-Type: application/json` header.

## Response Format

All responses follow a consistent JSON format:

**Success:**

```json
{
  "message": "Description of success",
  "data": { ... }
}
```

**Error:**

```json
{
  "error": "Error Type",
  "message": "Human-readable error description"
}
```

---

## Endpoints

### 1. POST /api/v1/activities

Create and queue a new user activity event for processing.

API - Minimal Reference

POST /api/v1/activities

- Purpose: validate and queue a user activity event to RabbitMQ.
- Body (JSON): `userId` (UUID), `eventType` (string), `timestamp` (ISO-8601), `payload` (object).
- Success: 202 Accepted (queued). Errors: 400 (validation), 429 (rate limit, `Retry-After` header).

Example:

curl -X POST http://localhost:3000/api/v1/activities -H "Content-Type: application/json" -d '{"userId":"a1b2c3d4","eventType":"user_login","timestamp":"2023-10-27T10:00:00Z","payload":{"ip":"1.2.3.4"}}'

Env vars required: `API_PORT`, `RABBITMQ_URL`, `DATABASE_URL`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX_REQUESTS`.
"timestamp": "2023-10-27T10:30:00Z",
"payload": {
"ipAddress": "192.168.1.100",
"device": "desktop",
"browser": "Chrome",
"osVersion": "Windows 10"
}
}'

````

**Example 2: API Call**

```bash
curl -X POST http://localhost:3000/api/v1/activities \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "b2c3d4e5-f6g7-8901-2345-67890abcdefg",
    "eventType": "api_call",
    "timestamp": "2023-10-27T10:31:00Z",
    "payload": {
      "endpoint": "/api/users",
      "method": "GET",
      "statusCode": 200,
      "responseTime": 45,
      "ipAddress": "203.0.113.1"
    }
  }'
````

**Example 3: Purchase Event**

```bash
curl -X POST http://localhost:3000/api/v1/activities \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "c3d4e5f6-7890-1234-5678-90abcdefghi",
    "eventType": "purchase",
    "timestamp": "2023-10-27T10:32:00Z",
    "payload": {
      "orderId": "ORDER-12345",
      "amount": 99.99,
      "currency": "USD",
      "items": [
        {
          "productId": "PROD-001",
          "quantity": 2,
          "price": 49.99
        }
      ],
      "paymentMethod": "credit_card"
    }
  }'
```

#### Success Response

**Status Code:** `202 Accepted`

**Response Body:**

```json
{
  "message": "Event successfully received and queued",
  "eventId": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": "2023-10-27T10:30:00.123Z"
}
```

#### Error Responses

##### 400 Bad Request

**Condition:** Invalid request data

**Response Example:**

```json
{
  "error": "Bad Request",
  "message": "Validation error: userId must be a valid UUID"
}
```

**Common Validation Errors:**

- `userId must be a valid UUID` - userId is not a valid UUID v4
- `eventType is required` - eventType field is missing
- `eventType must be a string with 1-255 characters` - eventType is empty or too long
- `timestamp must be a valid ISO 8601 date` - timestamp is not ISO-8601 format
- `payload is required` - payload field is missing or not an object

##### 429 Too Many Requests

**Condition:** Rate limit exceeded

**Response Example:**

```json
{
  "error": "Too Many Requests",
  "message": "Rate limit exceeded. Max 50 requests per 60 seconds.",
  "retryAfter": 45
}
```

**Response Headers:**

```
X-RateLimit-Limit: 50
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1698404400
Retry-After: 45
```

**Details:**

- **Rate Limit:** 50 requests per minute per IP address
- **X-RateLimit-Limit:** Maximum requests allowed in window
- **X-RateLimit-Remaining:** Requests remaining in current window
- **X-RateLimit-Reset:** Unix timestamp when limit resets
- **Retry-After:** Seconds to wait before retrying

##### 503 Service Unavailable

**Condition:** RabbitMQ or database service unavailable

**Response Example:**

```json
{
  "error": "Service Unavailable",
  "message": "Failed to queue the activity event. Please try again later."
}
```

##### 500 Internal Server Error

**Condition:** Unexpected server error

**Response Example:**

```json
{
  "error": "Internal Server Error",
  "message": "An unexpected error occurred"
}
```

---

### 2. GET /health

Health check endpoint for monitoring service status.

#### Request

**Method:** `GET`

**URL:** `/health`

**Headers:** None required

#### Success Response

**Status Code:** `200 OK`

**Response Body:**

```json
{
  "status": "healthy",
  "timestamp": "2023-10-27T10:30:00.123Z",
  "uptime": 3600.5
}
```

**Field Descriptions:**

| Field       | Description                                      |
| ----------- | ------------------------------------------------ |
| `status`    | Service health status ("healthy" or "unhealthy") |
| `timestamp` | Current server timestamp (ISO-8601)              |
| `uptime`    | Service uptime in seconds                        |

#### Request Example

```bash
curl http://localhost:3000/health
```

#### Usage

This endpoint is primarily for:

- Docker health checks
- Load balancer health probes
- Monitoring systems (Prometheus, New Relic, etc.)
- Kubernetes liveness probes

---

## Response Headers

All responses include standard HTTP headers:

```
Content-Type: application/json
Date: Fri, 27 Oct 2023 10:30:00 GMT
```

Rate-limited endpoints additionally include:

```
X-RateLimit-Limit: 50
X-RateLimit-Remaining: 49
X-RateLimit-Reset: 1698404400
```

---

## Rate Limiting

### Algorithm

Token Bucket with sliding window

### Limits

- **Requests per Window:** 50
- **Window Duration:** 60 seconds (1 minute)
- **Scope:** Per unique client IP address

### Headers

- `X-RateLimit-Limit`: Total requests allowed per window
- `X-RateLimit-Remaining`: Requests remaining in current window
- `X-RateLimit-Reset`: Unix timestamp when counter resets
- `Retry-After`: Seconds to wait (only in 429 response)

### Example Rate Limit Flow

```
Request 1: 49 remaining
Request 2: 48 remaining
...
Request 50: 0 remaining
Request 51: 429 Too Many Requests (Retry-After: 45)
Request 52: 429 Too Many Requests (Retry-After: 44)
[Wait 45+ seconds]
Request 53: Window resets, 49 remaining
```

---

## Validation Rules

### userId

- **Type:** String
- **Format:** UUID v4
- **Example:** `a1b2c3d4-e5f6-7890-1234-567890abcdef`
- **Error if:** Not a valid UUID

### eventType

- **Type:** String
- **Min Length:** 1 character
- **Max Length:** 255 characters
- **Examples:** `user_login`, `api_call`, `purchase`, `error_logged`
- **Error if:** Empty, missing, or > 255 characters

### timestamp

- **Type:** String
- **Format:** ISO-8601 (RFC 3339)
- **Examples:**
  - `2023-10-27T10:30:00Z`
  - `2023-10-27T10:30:00+00:00`
  - `2023-10-27T10:30:00.123Z`
- **Error if:** Not valid ISO-8601 format

### payload

- **Type:** Object (JSON)
- **Min:** Empty object `{}` is valid
- **Max:** No size limit (within HTTP request limits)
- **Examples:**
  ```json
  {}
  {
    "key": "value"
  }
  {
    "nested": {
      "deeply": {
        "nested": "value"
      }
    },
    "array": [1, 2, 3],
    "boolean": true,
    "number": 42
  }
  ```
- **Error if:** Not a valid JSON object or missing

---

## Error Codes

| Code                  | HTTP Status | Description                      |
| --------------------- | ----------- | -------------------------------- |
| `VALIDATION_ERROR`    | 400         | Request validation failed        |
| `INVALID_UUID`        | 400         | userId is not a valid UUID       |
| `INVALID_TIMESTAMP`   | 400         | timestamp is not ISO-8601 format |
| `RATE_LIMIT_EXCEEDED` | 429         | Too many requests from this IP   |
| `SERVICE_UNAVAILABLE` | 503         | RabbitMQ or database is down     |
| `INTERNAL_ERROR`      | 500         | Unexpected server error          |

---

## Idempotency

The API does not currently implement idempotency keys. Each request is processed independently.

**Note:** To implement idempotency, include a unique `Idempotency-Key` header in future versions.

---

## Data Flow

### Request Journey

```
1. Client sends HTTP POST to /api/v1/activities
2. Request validation (rate limit, input schema)
3. Generate unique event ID
4. Publish to RabbitMQ queue
5. Return 202 Accepted
6. Consumer picks up from queue
7. Parse and validate message
8. Save to MongoDB
9. ACK message
```

### Error Handling

- **Validation errors:** Return 400 immediately
- **Rate limit errors:** Return 429 immediately
- **Queue errors:** Return 503 (service unavailable)
- **Processing errors:** Message requeued by consumer

---

## Integration Examples

### Python

```python
import requests
import uuid
from datetime import datetime

url = "http://localhost:3000/api/v1/activities"

payload = {
    "userId": str(uuid.uuid4()),
    "eventType": "user_login",
    "timestamp": datetime.utcnow().isoformat() + "Z",
    "payload": {
        "ipAddress": "192.168.1.1",
        "device": "desktop"
    }
}

response = requests.post(url, json=payload)
print(response.status_code)
print(response.json())
```

### JavaScript/Node.js

```javascript
const fetch = require("node-fetch");
const { v4: uuidv4 } = require("uuid");

const activity = {
  userId: uuidv4(),
  eventType: "user_login",
  timestamp: new Date().toISOString(),
  payload: {
    ipAddress: "192.168.1.1",
    device: "desktop",
  },
};

fetch("http://localhost:3000/api/v1/activities", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(activity),
})
  .then((res) => res.json())
  .then((data) => console.log(data));
```

### cURL

```bash
curl -X POST http://localhost:3000/api/v1/activities \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "a1b2c3d4-e5f6-7890-1234-567890abcdef",
    "eventType": "user_login",
    "timestamp": "2023-10-27T10:30:00Z",
    "payload": {
      "ipAddress": "192.168.1.1",
      "device": "desktop"
    }
  }'
```

---

## Version History

| Version | Date         | Changes         |
| ------- | ------------ | --------------- |
| 1.0.0   | Oct 27, 2023 | Initial release |

---

## Support

For issues or questions, please refer to the [README.md](./README.md) or create an issue in the repository.
