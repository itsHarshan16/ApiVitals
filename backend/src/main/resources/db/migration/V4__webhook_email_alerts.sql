-- V4: Add per-endpoint webhook/email alert targets and alert delivery logs
ALTER TABLE monitored_endpoints
  ADD COLUMN IF NOT EXISTS webhook_url VARCHAR(500) NOT NULL DEFAULT '' AFTER headers,
  ADD COLUMN IF NOT EXISTS alert_email VARCHAR(255) NOT NULL DEFAULT '' AFTER webhook_url;

CREATE TABLE IF NOT EXISTS alert_logs (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    incident_id BIGINT NULL,
    endpoint_id BIGINT NOT NULL,
    channel ENUM('WEBHOOK', 'EMAIL') NOT NULL,
    recipient VARCHAR(500) NOT NULL DEFAULT '',
    event_type ENUM('OPEN', 'RESOLVED', 'TEST') NOT NULL,
    delivered BOOLEAN NOT NULL DEFAULT FALSE,
    response_status INT NOT NULL DEFAULT 0,
    details VARCHAR(500) NOT NULL DEFAULT '',
    sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_alerts_incident FOREIGN KEY (incident_id) REFERENCES incidents (id) ON DELETE SET NULL,
    CONSTRAINT fk_alerts_endpoint FOREIGN KEY (endpoint_id) REFERENCES monitored_endpoints (id) ON DELETE CASCADE,
    INDEX idx_alerts_endpoint_sent (endpoint_id, sent_at DESC),
    INDEX idx_alerts_sent (sent_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
