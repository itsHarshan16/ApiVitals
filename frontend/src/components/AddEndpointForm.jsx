import React, { useState } from 'react';
import api, { getErrorMessage } from '../api/client.js';

export default function AddEndpointForm({ onEndpointAdded }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState('GET');
  const [interval, setInterval] = useState(300);
  const [expectedStatus, setExpectedStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      setError('Endpoint URL must start with http:// or https://');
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
      });

      onEndpointAdded(response.data);
      setName('');
      setUrl('');
      setMethod('GET');
      setInterval(300);
      setExpectedStatus('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card">
      <h2>Register New Monitored Endpoint</h2>
      {error && <p className="error" style={{ marginBottom: '1rem' }}>{error}</p>}
      <form onSubmit={handleSubmit} className="form-row">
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
      </form>
    </div>
  );
}

