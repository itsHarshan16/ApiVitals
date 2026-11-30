-- V3: Add HTTP method, expected status code, headers and incidents tracking table
ALTER TABLE monitored_endpoints
  ADD COLUMN IF NOT EXISTS http_method ENUM('GET','POST','PUT','DELETE','PATCH','HEAD','OPTIONS') NOT NULL DEFAULT 'GET' AFTER url,
  ADD COLUMN IF NOT EXISTS expected_status_code SMALLINT UNSIGNED NULL AFTER check_interval_seconds,
  ADD COLUMN IF NOT EXISTS headers TEXT NULL AFTER expected_status_code;

CREATE TABLE IF NOT EXISTS incidents (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    endpoint_id BIGINT NOT NULL,
    status ENUM('OPEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    error_message VARCHAR(500) NULL,
    opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP NULL,
    CONSTRAINT fk_incidents_endpoint FOREIGN KEY (endpoint_id) REFERENCES monitored_endpoints (id) ON DELETE CASCADE,
    INDEX idx_incidents_endpoint (endpoint_id, status),
    INDEX idx_incidents_opened (opened_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
