import nodemailer from 'nodemailer';
import { pool } from './db.js';
import { validateUrlSafety } from './urlSafetyValidator.js';

/**
 * Builds a webhook payload compatible with Slack, Discord, and generic JSON receivers.
 */
function buildWebhookPayload(webhookUrl, alertData) {
  const { eventType, incidentId, endpoint, errorMessage, timestamp } = alertData;
  const isDown = eventType === 'OPEN';
  const isTest = eventType === 'TEST';

  const headline = isTest
    ? `[TEST] APIVitals alert check for ${endpoint.name}`
    : isDown
      ? `[DOWN] Incident opened for ${endpoint.name}`
      : `[RESOLVED] ${endpoint.name} has recovered`;

  const detailLine = isDown
    ? `Reason: ${errorMessage || 'Health probe failed'}`
    : isTest
      ? 'This is a test alert notification from APIVitals.'
      : 'Endpoint returned a healthy response and the incident is now resolved.';

  const lowerUrl = webhookUrl.toLowerCase();

  if (lowerUrl.includes('discord.com/api/webhooks') || lowerUrl.includes('discordapp.com/api/webhooks')) {
    return {
      content: `**${headline}**\nURL: ${endpoint.url}\n${detailLine}`,
      embeds: [
        {
          title: headline,
          color: isDown ? 15158332 : isTest ? 3447003 : 3066993,
          fields: [
            { name: 'Endpoint', value: endpoint.name, inline: true },
            { name: 'Event', value: eventType, inline: true },
            { name: 'Target URL', value: endpoint.url, inline: false },
            { name: 'Details', value: detailLine, inline: false },
          ],
          timestamp,
        },
      ],
    };
  }

  if (lowerUrl.includes('hooks.slack.com')) {
    return {
      text: `*${headline}*\n• *URL:* ${endpoint.url}\n• *Event:* ${eventType}\n• ${detailLine}`,
    };
  }

  return {
    event: eventType,
    incidentId: incidentId || null,
    endpointId: endpoint.id,
    endpointName: endpoint.name,
    endpointUrl: endpoint.url,
    errorMessage: errorMessage || null,
    timestamp,
    text: `${headline} - ${endpoint.url} (${detailLine})`,
    content: `${headline} - ${endpoint.url} (${detailLine})`,
  };
}

/**
 * Sends a single webhook HTTP POST notification with SSRF validation and timeout.
 */
export async function sendWebhookAlert(webhookUrl, alertData) {
  try {
    await validateUrlSafety(webhookUrl);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const payload = buildWebhookPayload(webhookUrl, alertData);

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'APIVitals-AlertEngine/1.0',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (response.ok) {
      return {
        channel: 'WEBHOOK',
        recipient: webhookUrl,
        delivered: true,
        responseStatus: response.status,
        details: `Webhook delivered (HTTP ${response.status})`,
      };
    }

    return {
      channel: 'WEBHOOK',
      recipient: webhookUrl,
      delivered: false,
      responseStatus: response.status,
      details: `Webhook endpoint returned HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      channel: 'WEBHOOK',
      recipient: webhookUrl,
      delivered: false,
      responseStatus: 0,
      details: err.name === 'AbortError' ? 'Webhook request timed out after 5000ms' : (err.message || 'Webhook delivery failed'),
    };
  }
}

/**
 * Sends an incident email alert using configured SMTP credentials.
 */
export async function sendEmailAlert(toEmail, alertData) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user || 'alerts@apivitals.local';

  if (!host || !user || !pass) {
    return {
      channel: 'EMAIL',
      recipient: toEmail,
      delivered: false,
      responseStatus: 0,
      details: 'SMTP not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS in server/.env)',
    };
  }

  const { eventType, incidentId, endpoint, errorMessage, timestamp } = alertData;
  const isDown = eventType === 'OPEN';
  const isTest = eventType === 'TEST';

  const subject = isTest
    ? `[APIVitals TEST] Alert verification for ${endpoint.name}`
    : isDown
      ? `[APIVitals DOWN] ${endpoint.name} is unreachable`
      : `[APIVitals RESOLVED] ${endpoint.name} is back UP`;

  const bodyText = [
    subject,
    `Endpoint: ${endpoint.name}`,
    `URL: ${endpoint.url}`,
    `Event: ${eventType}`,
    incidentId ? `Incident ID: #${incidentId}` : null,
    errorMessage ? `Error: ${errorMessage}` : null,
    `Time: ${timestamp}`,
  ].filter(Boolean).join('\n');

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === 'true' || port === 465,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to: toEmail,
      subject,
      text: bodyText,
    });

    return {
      channel: 'EMAIL',
      recipient: toEmail,
      delivered: true,
      responseStatus: 250,
      details: `Email sent to ${toEmail}`,
    };
  } catch (err) {
    return {
      channel: 'EMAIL',
      recipient: toEmail,
      delivered: false,
      responseStatus: 0,
      details: err.message || 'Failed to send email alert',
    };
  }
}

/**
 * Persists a single alert delivery record into alert_logs.
 */
async function recordAlertLog(endpointId, incidentId, eventType, result) {
  try {
    await pool.query(
      `INSERT INTO alert_logs (incident_id, endpoint_id, channel, recipient, event_type, delivered, response_status, details, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        incidentId || null,
        endpointId,
        result.channel,
        result.recipient.substring(0, 500),
        eventType,
        result.delivered ? 1 : 0,
        result.responseStatus || 0,
        (result.details || '').substring(0, 500),
      ]
    );
  } catch (err) {
    console.error(`[AlertNotifier] Failed to write alert_logs for endpoint #${endpointId}:`, err.message);
  }
}

/**
 * Dispatches webhook and/or email notifications for OPEN, RESOLVED, or TEST events.
 */
export async function notifyIncidentTransition(endpoint, eventType, incidentId = null, errorMessage = null) {
  const webhookUrl = (endpoint.webhook_url || endpoint.webhookUrl || '').trim();
  const alertEmail = (endpoint.alert_email || endpoint.alertEmail || '').trim();

  if (!webhookUrl && !alertEmail) {
    return [];
  }

  const alertData = {
    eventType,
    incidentId,
    endpoint,
    errorMessage,
    timestamp: new Date().toISOString(),
  };

  const results = [];

  if (webhookUrl) {
    const res = await sendWebhookAlert(webhookUrl, alertData);
    await recordAlertLog(endpoint.id, incidentId, eventType, res);
    results.push(res);
  }

  if (alertEmail) {
    const res = await sendEmailAlert(alertEmail, alertData);
    await recordAlertLog(endpoint.id, incidentId, eventType, res);
    results.push(res);
  }

  return results;
}
