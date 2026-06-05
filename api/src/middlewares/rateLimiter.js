/**
 * Rate Limiter Middleware
 * Implements token bucket algorithm for rate limiting
 * Limits: 50 requests per 60 seconds per IP address
 */

class RateLimiter {
  constructor(windowMs = 60000, maxRequests = 50) {
    this.windowMs = windowMs;
    this.maxRequests = maxRequests;
    this.clients = new Map(); // Store client rate limit data
  }

  /**
   * Get client identifier (IP address)
   */
  getClientId(req) {
    return req.ip || req.connection.remoteAddress || req.headers['x-forwarded-for'];
  }

  /**
   * Check and update rate limit for a client
   */
  checkLimit(clientId) {
    const now = Date.now();
    let clientData = this.clients.get(clientId);

    if (!clientData) {
      // First request from this client
      this.clients.set(clientId, {
        requests: 1,
        windowStart: now,
        resetTime: now + this.windowMs
      });
      return {
        allowed: true,
        remaining: this.maxRequests - 1,
        resetTime: now + this.windowMs
      };
    }

    // Check if window has expired
    if (now > clientData.resetTime) {
      clientData = {
        requests: 1,
        windowStart: now,
        resetTime: now + this.windowMs
      };
      this.clients.set(clientId, clientData);
      return {
        allowed: true,
        remaining: this.maxRequests - 1,
        resetTime: now + this.windowMs
      };
    }

    // Check if limit exceeded
    if (clientData.requests >= this.maxRequests) {
      const retryAfter = Math.ceil((clientData.resetTime - now) / 1000);
      return {
        allowed: false,
        remaining: 0,
        resetTime: clientData.resetTime,
        retryAfter
      };
    }

    // Increment request count
    clientData.requests += 1;
    this.clients.set(clientId, clientData);

    return {
      allowed: true,
      remaining: this.maxRequests - clientData.requests,
      resetTime: clientData.resetTime
    };
  }

  /**
   * Cleanup old entries (run periodically to prevent memory leak)
   */
  cleanup() {
    const now = Date.now();
    for (const [clientId, data] of this.clients.entries()) {
      if (now > data.resetTime + this.windowMs) {
        this.clients.delete(clientId);
      }
    }
  }

  /**
   * Middleware function
   */
  middleware() {
    return (req, res, next) => {
      const clientId = this.getClientId(req);
      const limitResult = this.checkLimit(clientId);

      res.set('X-RateLimit-Limit', this.maxRequests);
      res.set('X-RateLimit-Remaining', limitResult.remaining);
      res.set('X-RateLimit-Reset', Math.ceil(limitResult.resetTime / 1000));

      if (!limitResult.allowed) {
        res.set('Retry-After', limitResult.retryAfter);
        return res.status(429).json({
          error: 'Too Many Requests',
          message: `Rate limit exceeded. Max ${this.maxRequests} requests per ${this.windowMs / 1000} seconds.`,
          retryAfter: limitResult.retryAfter
        });
      }

      next();
    };
  }
}

// Cleanup old entries every 5 minutes
const rateLimiter = new RateLimiter(60000, 50);
setInterval(() => {
  rateLimiter.cleanup();
}, 5 * 60 * 1000);

module.exports = rateLimiter;
