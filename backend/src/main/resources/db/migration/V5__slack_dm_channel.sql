-- V5: Support direct Slack DM alerts resolved by linked email address
ALTER TABLE alert_logs
  MODIFY COLUMN channel ENUM('WEBHOOK', 'EMAIL', 'SLACK_DM') NOT NULL;
