import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { getErrorMessage } from '../api/client.js';
import LatencyChart from '../components/LatencyChart.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

export default function HistoryPage() {
  const { id } = useParams();
  const [endpoint, setEndpoint] = useState(null);
  const [history, setHistory] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [timeframe, setTimeframe] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;
    const histUrl = timeframe === 'ALL'
      ? `/endpoints/${id}/history`
      : `/endpoints/${id}/history?hours=${timeframe}`;

    Promise.all([
      api.get(`/endpoints/${id}`),
      api.get(histUrl),
    ])
      .then(([epRes, histRes]) => {
        if (isMounted) {
          setEndpoint(epRes.data);
          const histData = Array.isArray(histRes.data) ? histRes.data : (histRes.data?.history || []);
          setHistory(histData);
          setMetrics(histRes.data?.metrics || null);
          setError('');
        }
      })
      .catch((err) => {
        if (isMounted) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [id, timeframe]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const response = await api.get(`/endpoints/${id}/export`, { responseType: 'blob' });
      const blobUrl = window.URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `apivitals-endpoint-${id}-history.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const filteredHistory = history.filter((r) => {
    if (statusFilter === 'ALL') return true;
    return r.status === statusFilter;
  });

  return (
    <div className="page">
      <div style={{ marginBottom: '1.5rem' }}>
        <Link to="/endpoints" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600 }}>
          ← Back to All Monitored Endpoints
        </Link>
      </div>

      {loading && <p className="muted">Retrieving historical telemetry...</p>}
      {error && <div className="card" style={{ background: '#fee2e2' }}><p className="error">{error}</p></div>}

      {endpoint && (
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h2>{endpoint.name}</h2>
              <p className="url" style={{ fontSize: '1rem', color: '#1f2937' }}>{endpoint.url}</p>
            </div>
            <button
              type="button"
              className="secondary small"
              onClick={handleExportCsv}
              disabled={exporting}
            >
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: '1.5rem', marginTop: '1rem', flexWrap: 'wrap' }}>
            <span className="muted small-text">
              Status: <strong>{endpoint.enabled ? 'Active Monitoring' : 'Paused'}</strong>
            </span>
            <span className="muted small-text">
              Method: <strong>{endpoint.httpMethod || 'GET'}</strong>
            </span>
            <span className="muted small-text">
              Cadence: <strong>Every {endpoint.checkIntervalSeconds} seconds</strong>
            </span>
            <span className="muted small-text">
              Timeout: <strong>{endpoint.timeoutMs || 5000} ms</strong>
            </span>
            {endpoint.expectedStatusCode && (
              <span className="muted small-text">
                Expected HTTP: <strong>{endpoint.expectedStatusCode}</strong>
              </span>
            )}
          </div>
        </section>
      )}

      {metrics && (
        <div className="stats" style={{ marginBottom: '1.5rem' }}>
          <div className="stat">
            <div className="stat-value">{metrics.totalChecks}</div>
            <div className="stat-label">Total Checks</div>
          </div>
          <div className={`stat ${metrics.uptimeRate >= 95 ? 'good' : 'bad'}`}>
            <div className="stat-value">{metrics.uptimeRate}%</div>
            <div className="stat-label">Uptime Rate</div>
          </div>
          <div className="stat good">
            <div className="stat-value">{metrics.minLatency} ms</div>
            <div className="stat-label">Min Latency</div>
          </div>
          <div className="stat">
            <div className="stat-value">{metrics.avgLatency} ms</div>
            <div className="stat-label">Avg Latency</div>
          </div>
          <div className="stat">
            <div className="stat-value">{metrics.p95Latency ?? metrics.maxLatency} ms</div>
            <div className="stat-label">P95 Latency</div>
          </div>
          <div className="stat">
            <div className="stat-value">{metrics.maxLatency} ms</div>
            <div className="stat-label">Max Latency</div>
          </div>
        </div>
      )}

      {endpoint && <LatencyChart history={filteredHistory} />}

      {endpoint && (
        <section className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 style={{ margin: 0 }}>Historical Probe Logs (Latest {history.length} Checks)</h2>
            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="small-text muted">Window:</span>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.85rem' }}
              >
                <option value="ALL">Latest 100</option>
                <option value="24">Last 24 Hours</option>
                <option value="168">Last 7 Days</option>
                <option value="720">Last 30 Days</option>
              </select>

              <span className="small-text muted">Filter:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.85rem' }}
              >
                <option value="ALL">All Results</option>
                <option value="UP">UP Only</option>
                <option value="HTTP_ERROR">HTTP Errors</option>
                <option value="TIMEOUT">Timeouts</option>
                <option value="CONNECTION_ERROR">Connection Errors</option>
              </select>
            </div>
          </div>
          {history.length === 0 ? (
            <p className="muted">
              No probe executions recorded yet. Return to the dashboard and click &quot;Check now&quot; to execute an initial test.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Timestamp (UTC)</th>
                  <th>Status</th>
                  <th>HTTP Code</th>
                  <th>Response Time</th>
                  <th>Diagnostic Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.map((record) => (
                  <tr key={record.id}>
                    <td>{new Date(record.checkedAt).toLocaleString()}</td>
                    <td><StatusBadge status={record.status} /></td>
                    <td>{record.httpStatusCode ?? '—'}</td>
                    <td>{record.responseTimeMs !== null ? `${record.responseTimeMs} ms` : '—'}</td>
                    <td className="muted" style={{ maxWidth: '350px' }}>{record.errorMessage || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}

