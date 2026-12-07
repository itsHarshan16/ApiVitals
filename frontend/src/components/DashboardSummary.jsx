import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { getErrorMessage } from '../api/client.js';
import StatusBadge from './StatusBadge.jsx';

export default function DashboardSummary({ refreshKey }) {
  const [summary, setSummary] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;
    Promise.all([
      api.get('/dashboard/summary'),
      api.get('/incidents'),
      api.get('/alerts').catch(() => ({ data: [] })),
    ])
      .then(([summaryRes, incidentsRes, alertsRes]) => {
        if (isMounted) {
          setSummary(summaryRes.data);
          setIncidents(incidentsRes.data || []);
          setAlerts(alertsRes.data || []);
          setError('');
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(getErrorMessage(err));
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [refreshKey]);

  if (loading && !summary) {
    return <div className="card"><p className="muted">Calculating real-time telemetry...</p></div>;
  }

  if (error) {
    return <div className="card"><p className="error">{error}</p></div>;
  }

  if (!summary) return null;

  return (
    <section className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h2>System Health &amp; Analytics (24h Overview)</h2>
        <span className="muted small-text">Auto-calculated from MySQL time-series</span>
      </div>

      <div className="stats">
        <div className="stat">
          <div className="stat-value">{summary.totalEndpoints}</div>
          <div className="stat-label">Total Endpoints</div>
        </div>

        <div className="stat good">
          <div className="stat-value">{summary.healthyEndpoints}</div>
          <div className="stat-label">Healthy (UP)</div>
        </div>

        <div className={`stat ${summary.failingEndpoints > 0 ? 'bad' : ''}`}>
          <div className="stat-value">{summary.failingEndpoints}</div>
          <div className="stat-label">Failing / Error</div>
        </div>

        <div className="stat">
          <div className="stat-value">{summary.uncheckedEndpoints}</div>
          <div className="stat-label">Unchecked</div>
        </div>

        <div className="stat good">
          <div className="stat-value">
            {summary.uptimePercentLast24h !== null ? `${summary.uptimePercentLast24h}%` : '—'}
          </div>
          <div className="stat-label">24h Uptime SLA</div>
        </div>

        <div className="stat">
          <div className="stat-value">
            {summary.averageResponseTimeMsLast24h !== null ? `${summary.averageResponseTimeMsLast24h} ms` : '—'}
          </div>
          <div className="stat-label">Avg Latency (24h)</div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.5rem', marginBottom: '0.75rem' }}>
        <h3 style={{ margin: 0 }}>Active Incidents &amp; Outages</h3>
        <span className="small-text" style={{ color: incidents.filter(i => i.status === 'OPEN').length > 0 ? '#b91c1c' : '#15803d', fontWeight: 600 }}>
          {incidents.filter(i => i.status === 'OPEN').length} Open Incident(s)
        </span>
      </div>

      {incidents.filter(i => i.status === 'OPEN').length === 0 ? (
        <p className="muted" style={{ background: '#f0fdf4', padding: '0.6rem 0.8rem', borderRadius: '6px', border: '1px solid #bbf7d0', color: '#166534', margin: 0 }}>
          ✓ All services running normally. No open outages.
        </p>
      ) : (
        <table style={{ marginBottom: '1rem' }}>
          <thead>
            <tr>
              <th>Opened At</th>
              <th>Endpoint</th>
              <th>Status</th>
              <th>Incident Cause</th>
            </tr>
          </thead>
          <tbody>
            {incidents.filter(i => i.status === 'OPEN').map((inc) => (
              <tr key={inc.id}>
                <td>{new Date(inc.openedAt).toLocaleString()}</td>
                <td>
                  <Link to={`/endpoints/${inc.endpointId}`}><strong>{inc.endpointName}</strong></Link>
                  <div className="url">{inc.endpointUrl}</div>
                </td>
                <td><span className="badge badge-down">CRITICAL OUTAGE</span></td>
                <td className="error" style={{ maxWidth: '350px' }}>{inc.errorMessage || 'Connection failure'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 style={{ marginTop: '1.5rem', marginBottom: '0.75rem' }}>Recent Incident &amp; Failure Logs</h3>
      {summary.recentFailures.length === 0 ? (
        <p className="muted">All monitored endpoints are operating within normal operational parameters.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Endpoint</th>
              <th>Status</th>
              <th>Diagnostic Message</th>
            </tr>
          </thead>
          <tbody>
            {summary.recentFailures.map((failure, idx) => (
              <tr key={idx}>
                <td>{new Date(failure.checkedAt).toLocaleTimeString()}</td>
                <td>
                  <Link to={`/endpoints/${failure.endpointId}`}>{failure.endpointName}</Link>
                </td>
                <td><StatusBadge status={failure.status} /></td>
                <td className="muted" style={{ maxWidth: '350px' }}>{failure.errorMessage || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 style={{ marginTop: '1.5rem', marginBottom: '0.75rem' }}>Recent Alert Notifications</h3>
      {alerts.length === 0 ? (
        <p className="muted">No webhook or email alerts dispatched yet. Configure alert targets on an endpoint to receive notifications.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Sent At</th>
              <th>Endpoint</th>
              <th>Channel</th>
              <th>Event</th>
              <th>Delivery</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            {alerts.slice(0, 10).map((alert) => (
              <tr key={alert.id}>
                <td>{new Date(alert.sentAt).toLocaleString()}</td>
                <td>
                  <Link to={`/endpoints/${alert.endpointId}`}>{alert.endpointName}</Link>
                </td>
                <td>
                  <span className="badge badge-neutral">
                    {alert.channel === 'SLACK_DM' ? 'Slack DM' : alert.channel}
                  </span>
                </td>
                <td>
                  <span className={`badge ${alert.eventType === 'OPEN' ? 'badge-down' : alert.eventType === 'RESOLVED' ? 'badge-up' : 'badge-neutral'}`}>
                    {alert.eventType}
                  </span>
                </td>
                <td>
                  <span className={`badge ${alert.delivered ? 'badge-up' : 'badge-blocked'}`}>
                    {alert.delivered ? 'Delivered' : 'Failed / Skipped'}
                  </span>
                </td>
                <td className="muted" style={{ maxWidth: '320px' }}>{alert.details || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

