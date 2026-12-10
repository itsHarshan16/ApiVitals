import React, { useState } from 'react';

export default function LatencyChart({ history = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!history || history.length === 0) {
    return null;
  }

  // API returns newest-first; chart reads left-to-right chronologically
  const points = [...history].reverse();
  const width = 920;
  const height = 220;
  const padLeft = 52;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const latencies = points.map((p) => Math.max(0, Number(p.responseTimeMs) || 0));
  const rawMax = Math.max(...latencies, 10);
  const maxVal = Math.ceil(rawMax / 50) * 50 || 100;
  const midVal = Math.round(maxVal / 2);

  const coords = points.map((p, idx) => {
    const val = Math.max(0, Number(p.responseTimeMs) || 0);
    const x = points.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - (val / maxVal) * plotH;
    return { x, y, val, record: p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
    : '';

  const hovered = hoveredIdx !== null ? coords[hoveredIdx] : null;

  return (
    <section className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h2 style={{ margin: 0 }}>Response Time Trend</h2>
          <span className="muted small-text">Chronological probe latency across {points.length} check(s)</span>
        </div>
        <div style={{ display: 'flex', gap: '1rem', fontSize: '0.8rem', color: '#4b5563' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#16a34a', display: 'inline-block' }} />
            UP
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#dc2626', display: 'inline-block' }} />
            Issue / Timeout
          </span>
        </div>
      </div>

      <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
        <svg viewBox={`0 0 ${width} ${height}`} style={{ width: '100%', minWidth: '520px', height: 'auto', display: 'block' }}>
          <defs>
            <linearGradient id="latencyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines */}
          {[
            { val: maxVal, y: padTop },
            { val: midVal, y: padTop + plotH / 2 },
            { val: 0, y: padTop + plotH },
          ].map((g, i) => (
            <g key={i}>
              <line
                x1={padLeft}
                y1={g.y}
                x2={width - padRight}
                y2={g.y}
                stroke="#e5e7eb"
                strokeDasharray={g.val === 0 ? undefined : '4 4'}
              />
              <text
                x={padLeft - 8}
                y={g.y + 4}
                textAnchor="end"
                fontSize="11"
                fill="#6b7280"
              >
                {g.val}ms
              </text>
            </g>
          ))}

          {/* Area & Line */}
          {areaPath && <path d={areaPath} fill="url(#latencyFill)" />}
          {coords.length > 1 && (
            <path d={linePath} fill="none" stroke="#2563eb" strokeWidth="2.2" strokeLinejoin="round" />
          )}

          {/* Data Points */}
          {coords.map((c, idx) => {
            const isUp = c.record.status === 'UP';
            const isActive = hoveredIdx === idx;
            return (
              <g
                key={c.record.id || idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ cursor: 'pointer' }}
              >
                <circle cx={c.x} cy={c.y} r="10" fill="transparent" />
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isActive ? 5.5 : 3.5}
                  fill={isUp ? '#16a34a' : '#dc2626'}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              </g>
            );
          })}

          {/* X-axis Start / End Labels */}
          <text x={padLeft} y={height - 6} fontSize="11" fill="#6b7280" textAnchor="start">
            {new Date(points[0].checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </text>
          <text x={width - padRight} y={height - 6} fontSize="11" fill="#6b7280" textAnchor="end">
            {new Date(points[points.length - 1].checkedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </text>
        </svg>

        {/* Uptime Tick Strip */}
        <div style={{ display: 'flex', gap: '2px', marginTop: '0.5rem', paddingLeft: '52px', paddingRight: '20px' }} title="Chronological check health strip">
          {coords.map((c, idx) => (
            <div
              key={c.record.id || idx}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{
                flex: 1,
                height: '8px',
                borderRadius: '2px',
                background: c.record.status === 'UP' ? '#22c55e' : '#ef4444',
                opacity: hoveredIdx === idx ? 1 : 0.85,
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      </div>

      {/* Hover Details Bar */}
      <div style={{ marginTop: '0.75rem', minHeight: '22px', fontSize: '0.825rem', color: '#4b5563' }}>
        {hovered ? (
          <span>
            <strong>{new Date(hovered.record.checkedAt).toLocaleString()}</strong>
            {' • '}
            Status: <strong>{hovered.record.status}</strong>
            {hovered.record.httpStatusCode ? ` (HTTP ${hovered.record.httpStatusCode})` : ''}
            {' • '}
            Latency: <strong>{hovered.val} ms</strong>
          </span>
        ) : (
          <span className="muted">Hover over any point or status bar to inspect exact check telemetry.</span>
        )}
      </div>
    </section>
  );
}
