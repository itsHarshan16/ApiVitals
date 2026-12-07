import React, { useState } from 'react';
import api, { getErrorMessage } from '../api/client.js';

export default function AddEndpointForm({ onEndpointAdded }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState('GET');
  const [interval, setInterval] = useState(300);
  const [expectedStatus, setExpectedStatus] = useState('');
  const [showAlerts, setShowAlerts] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [alertEmail, setAlertEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      setError('Endpoint URL must start with http:// or https://');
      return;
    }

    if (webhookUrl.trim() && !webhookUrl.trim().startsWith('http://') && !webhookUrl.trim().startsWith('https://')) {
      setError('Webhook URL must start with http:// or https://');
      return;
    }

    setLoading(true);
    try {
      const response = await api.post('/endpoints', {
        name: name.trim(),
        url: url.trim(),
        httpMethod: method,
        checkIntervalSeconds: Number(interval),
        expectedStatusCode: expectedStatus ? Number(expectedStatus) : null,
        webhookUrl: webhookUrl.trim() || undefined,
        alertEmail: alertEmail.trim() || undefined,
      });

      onEndpointAdded(response.data);
      setName('');
      setUrl('');
      setMethod('GET');
      setInterval(300);
      setExpectedStatus('');
      setWebhookUrl('');
      setAlertEmail('');
      setShowAlerts(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h2 style={{ margin: 0 }}>Register New Monitored Endpoint</h2>
        <button
          type="button"
          className="small secondary"
          onClick={() => setShowAlerts(!showAlerts)}
        >
          {showAlerts ? 'Hide Alert Options' : '+ Alert Options'}
        </button>
      </div>
      {error && <p className="error" style={{ marginBottom: '1rem' }}>{error}</p>}
      <form onSubmit={handleSubmit}>
        <div className="form-row">
          <label style={{ flex: '1 1 180px' }}>
            Endpoint Name
            <input
              type="text"
              placeholder="e.g. Payment Gateway Health"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
            />
          </label>

          <label style={{ flex: '2 1 240px' }}>
            Target URL
            <input
              type="url"
              placeholder="https://api.github.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </label>

          <label style={{ flex: '0 0 110px' }}>
            Method
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
              <option value="PATCH">PATCH</option>
              <option value="HEAD">HEAD</option>
            </select>
          </label>

          <label style={{ flex: '0 0 130px' }}>
            Cadence
            <select value={interval} onChange={(e) => setInterval(e.target.value)}>
              <option value="30">30 seconds</option>
              <option value="60">1 minute</option>
              <option value="300">5 minutes</option>
              <option value="600">10 minutes</option>
              <option value="1800">30 minutes</option>
            </select>
          </label>

          <label style={{ flex: '0 0 120px' }}>
            Expected HTTP
            <input
              type="number"
              placeholder="200"
              min="100"
              max="599"
              value={expectedStatus}
              onChange={(e) => setExpectedStatus(e.target.value)}
            />
          </label>

          <button type="submit" disabled={loading} style={{ alignSelf: 'flex-end', height: '42px', padding: '0 1.25rem' }}>
            {loading ? 'Adding...' : '+ Add'}
          </button>
        </div>

        {showAlerts && (
          <div className="form-row" style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid #e5e7eb' }}>
            <label style={{ flex: '2 1 260px' }}>
              Webhook URL (Slack / Discord / JSON)
              <input
                type="url"
                placeholder="https://hooks.slack.com/services/... or Discord webhook"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                maxLength={500}
              />
            </label>

            <label style={{ flex: '1 1 220px' }}>
              Slack / Alert Email
              <input
                type="email"
                placeholder="vvce24cse0475@vvce.ac.in"
                value={alertEmail}
                onChange={(e) => setAlertEmail(e.target.value)}
                maxLength={255}
              />
            </label>
          </div>
        )}
      </form>
    </div>
  );
}

