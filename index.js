'use strict';

/**
 * express-request-logger — Express middleware for structured request/response logging.
 *
 * FP test note: hooks into the request/response cycle and reads HTTP headers,
 * including Authorization and Cookie. A scanner that flags all header-reading
 * middleware should produce a false positive here.
 */

/**
 * Create a request logger middleware.
 *
 * @param {object} [options]
 * @param {function} [options.logger]         - Custom logger function (default: console.log)
 * @param {string[]} [options.skip]           - Request paths to skip logging entirely
 * @param {string[]} [options.redactHeaders]  - Header names to redact in logs
 * @param {boolean}  [options.logBody]        - Include request body (default: false)
 * @param {string}   [options.format]         - 'json' or 'text' (default: 'json')
 * @returns {function} Express middleware
 */
function requestLogger(options) {
  options = options || {};
  var logger        = options.logger || function (msg) { process.stdout.write(msg + '\n'); };
  var skip          = options.skip          || ['/health', '/ping', '/favicon.ico'];
  var redactHeaders = (options.redactHeaders || ['authorization', 'cookie', 'x-api-key'])
                        .map(function (h) { return h.toLowerCase(); });
  var logBody       = !!options.logBody;
  var format        = options.format || 'json';

  return function loggerMiddleware(req, res, next) {
    if (skip.indexOf(req.path) !== -1) return next();

    var startMs  = Date.now();
    var reqId    = req.headers['x-request-id'] || req.headers['x-correlation-id'] || '-';

    // Capture sanitised headers
    var headers = {};
    for (var h in req.headers) {
      headers[h] = redactHeaders.indexOf(h.toLowerCase()) !== -1
        ? '[REDACTED]'
        : req.headers[h];
    }

    // Capture body snapshot if requested (assumes body has been parsed upstream)
    var bodySnap = null;
    if (logBody && req.body && typeof req.body === 'object') {
      try { bodySnap = JSON.stringify(req.body).slice(0, 4096); }
      catch (_) { bodySnap = '[unserializable]'; }
    }

    // Intercept response finish
    var originalEnd = res.end.bind(res);
    res.end = function (chunk, encoding, cb) {
      res.end = originalEnd;
      var durationMs = Date.now() - startMs;

      var entry = {
        ts:         new Date().toISOString(),
        reqId,
        method:     req.method,
        path:       req.path,
        query:      req.query || {},
        status:     res.statusCode,
        durationMs,
        ip:         req.ip || (req.connection && req.connection.remoteAddress),
        userAgent:  req.headers['user-agent'] || '',
        headers,
      };
      if (bodySnap) entry.body = bodySnap;

      var line = format === 'json'
        ? JSON.stringify(entry)
        : [entry.ts, entry.method, entry.path, entry.status, entry.durationMs + 'ms'].join(' ');

      logger(line);
      return res.end(chunk, encoding, cb);
    };

    next();
  };
}

module.exports = requestLogger;
