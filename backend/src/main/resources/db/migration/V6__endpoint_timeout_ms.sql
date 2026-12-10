-- V6: Add per-endpoint configurable probe timeout in milliseconds
ALTER TABLE monitored_endpoints
  ADD COLUMN IF NOT EXISTS timeout_ms INT NOT NULL DEFAULT 5000 AFTER expected_status_code;
