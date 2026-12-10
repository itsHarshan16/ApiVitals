import { pool } from './db.js';
import { validateUrlSafety } from './urlSafetyValidator.js';
import { notifyIncidentTransition } from './alertNotifier.js';

/**
 * Executes a single health check probe against an endpoint.
 * Supports configurable HTTP methods, custom request headers, expected status codes,
 * and tracks incidents when endpoints go DOWN or recover back UP.
 */
export async function executeHealthCheck(endpoint) {
  const startTime = performance.now();
  let status = 'UP';
  let httpStatusCode = null;
  let responseTimeMs = null;
  let errorMessage = null;

  const method = (endpoint.http_method || endpoint.httpMethod || 'GET').toUpperCase();
  const expectedStatus = endpoint.expected_status_code || endpoint.expectedStatusCode || null;
  const timeoutMs = Math.min(Math.max(Number(endpoint.timeout_ms || endpoint.timeoutMs) || 5000, 1000), 30000);

  // Parse custom headers if configured
  const requestHeaders = {
    'User-Agent': 'APIVitals-Monitor/1.0',
    'Accept': '*/*',
  };
  const blockedHeaders = new Set(['host', 'content-length', 'connection']);

  if (endpoint.headers) {
    try {
      const parsed = typeof endpoint.headers === 'string' ? JSON.parse(endpoint.headers) : endpoint.headers;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
          if (k && !blockedHeaders.has(k.toLowerCase())) {
            requestHeaders[k] = String(v);
          }
        }
      }
    } catch (_) {
      // If plain text key:value format
      const lines = endpoint.headers.split('\n');
      for (const line of lines) {
        const idx = line.indexOf(':');
        if (idx > 0) {
          const k = line.substring(0, idx).trim();
          const v = line.substring(idx + 1).trim();
          if (k && !blockedHeaders.has(k.toLowerCase())) {
            requestHeaders[k] = v;
          }
        }
      }
    }
  }

  try {
    // Edge case 1: SSRF Validation
    await validateUrlSafety(endpoint.url);

    // Edge case 2: Configurable timeout (1s-30s, default 5s via AbortController)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(endpoint.url, {
      method: method,
      headers: requestHeaders,
      redirect: 'manual', // Edge case 3: Prevent silent unsafe open redirect following
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    const duration = Math.round(performance.now() - startTime);
    responseTimeMs = duration;
    httpStatusCode = response.status;

    // Status evaluation based on expected status code or standard 2xx/3xx
    if (expectedStatus) {
      if (response.status === Number(expectedStatus)) {
        status = 'UP';
      } else {
        status = 'HTTP_ERROR';
        errorMessage = `Expected HTTP ${expectedStatus} but received ${response.status} ${response.statusText || ''}`.trim();
      }
    } else {
      if (response.status >= 200 && response.status < 400) {
        status = 'UP';
      } else {
        status = 'HTTP_ERROR';
        errorMessage = `Server responded with HTTP status ${response.status} ${response.statusText || ''}`.trim();
      }
    }
  } catch (err) {
    const duration = Math.round(performance.now() - startTime);
    responseTimeMs = duration;

    if (err.name === 'AbortError') {
      status = 'TIMEOUT';
      errorMessage = `Connection timed out after ${timeoutMs}ms`;
    } else if (err.message && err.message.startsWith('SSRF Protection:')) {
      status = 'BLOCKED';
      errorMessage = err.message;
    } else {
      status = 'CONNECTION_ERROR';
      errorMessage = err.message || 'Connection failed';
    }
  }

  // Persist probe execution into MySQL monitoring_results and manage Incidents
  try {
    const [insertResult] = await pool.query(
      `INSERT INTO monitoring_results (endpoint_id, status, http_status_code, response_time_ms, error_message, checked_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [endpoint.id, status, httpStatusCode, responseTimeMs, errorMessage ? errorMessage.substring(0, 500) : null]
    );

    // Incident lifecycle management & alert dispatch:
    // If check failed (status != 'UP'), open an incident if none is open and notify.
    if (status !== 'UP') {
      const [openIncidents] = await pool.query(
        `SELECT id FROM incidents WHERE endpoint_id = ? AND status = 'OPEN' LIMIT 1`,
        [endpoint.id]
      );
      if (openIncidents.length === 0) {
        const incidentReason = errorMessage ? errorMessage.substring(0, 500) : `Check failed with status ${status}`;
        const [incResult] = await pool.query(
          `INSERT INTO incidents (endpoint_id, status, error_message, opened_at) VALUES (?, 'OPEN', ?, NOW())`,
          [endpoint.id, incidentReason]
        );
        await notifyIncidentTransition(endpoint, 'OPEN', incResult.insertId, incidentReason, {
          checkStatus: status,
          httpStatusCode,
          responseTimeMs,
        });
      }
    } else {
      // If check succeeded (status == 'UP'), resolve any active OPEN incidents and notify recovery
      const [openIncidents] = await pool.query(
        `SELECT id FROM incidents WHERE endpoint_id = ? AND status = 'OPEN' ORDER BY opened_at DESC`,
        [endpoint.id]
      );
      if (openIncidents.length > 0) {
        await pool.query(
          `UPDATE incidents SET status = 'RESOLVED', resolved_at = NOW() WHERE endpoint_id = ? AND status = 'OPEN'`,
          [endpoint.id]
        );
        await notifyIncidentTransition(endpoint, 'RESOLVED', openIncidents[0].id, null, {
          checkStatus: status,
          httpStatusCode,
          responseTimeMs,
        });
      }
    }

    return {
      id: insertResult.insertId,
      endpointId: endpoint.id,
      status,
      httpStatusCode,
      responseTimeMs,
      errorMessage,
      checkedAt: new Date().toISOString(),
    };
  } catch (dbErr) {
    console.error(`[HealthChecker] Failed to persist check for endpoint #${endpoint.id}:`, dbErr.message);
    return {
      id: 0,
      endpointId: endpoint.id,
      status,
      httpStatusCode,
      responseTimeMs,
      errorMessage,
      checkedAt: new Date().toISOString(),
    };
  }
}

