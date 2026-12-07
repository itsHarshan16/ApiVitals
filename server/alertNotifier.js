import nodemailer from 'nodemailer';
import { pool } from './db.js';
import { validateUrlSafety } from './urlSafetyValidator.js';

function formatCheckDetails(alertData) {
  const { eventType, errorMessage, checkMeta = {} } = alertData;
  const parts = [];
  if (checkMeta.checkStatus) parts.push(`Status: ${checkMeta.checkStatus}`);
  if (checkMeta.httpStatusCode) parts.push(`HTTP: ${checkMeta.httpStatusCode}`);
  if (checkMeta.responseTimeMs !== null && checkMeta.responseTimeMs !== undefined) {
    parts.push(`Latency: ${checkMeta.responseTimeMs}ms`);
  }

  if (eventType === 'OPEN') {
    const base = `Reason: ${errorMessage || 'Health probe failed'}`;
    return parts.length > 0 ? `${base} (${parts.join(', ')})` : base;
  }
  if (eventType === 'TEST') {
    return 'Automated Slack alerting is active for APIVitals.';
  }
  const recovery = 'Endpoint returned a healthy response and the incident is now resolved.';
  return parts.length > 0 ? `${recovery} (${parts.join(', ')})` : recovery;
}

/**
 * Resolves all team members (including supervising manager) responsible for an endpoint.
 */
async function getTeamRecipients(userId) {
  if (!userId) return [];
  try {
    const [owners] = await pool.query(
      'SELECT id, username, email, role, developer_code, manager_id FROM users WHERE id = ?',
      [userId]
    );
    if (owners.length === 0) return [];

    const owner = owners[0];
    const teamManagerId = owner.role === 'MANAGER' ? owner.id : owner.manager_id;

    if (!teamManagerId) {
      return [owner];
    }

    const [teamRows] = await pool.query(
      `SELECT id, username, email, role, developer_code
       FROM users
       WHERE id = ? OR (manager_id = ? AND status = 'APPROVED')
       ORDER BY FIELD(role, 'MANAGER', 'DEVELOPER'), username ASC`,
      [teamManagerId, teamManagerId]
    );
    return teamRows;
  } catch (err) {
    console.error('[AlertNotifier] Failed to resolve team members:', err.message);
    return [];
  }
}

function formatTeamRoster(teamMembers, targetEmails) {
  if (!teamMembers || teamMembers.length === 0) {
    return targetEmails.length > 0 ? targetEmails.join(', ') : 'Default Alert Channel';
  }
  const roster = teamMembers
    .map(m => `${m.username || m.email} (${m.role}${m.developer_code ? ` • ${m.developer_code}` : ''})`)
    .join(', ');
  if (targetEmails.length > 0) {
    return `${roster} | Active Target: ${targetEmails.join(', ')}`;
  }
  return roster;
}

/**
 * Builds a webhook payload compatible with Slack, Discord, and generic JSON receivers.
 */
function buildWebhookPayload(webhookUrl, alertData) {
  const { eventType, incidentId, endpoint, errorMessage, timestamp, checkMeta = {}, teamSummary } = alertData;
  const isDown = eventType === 'OPEN';
  const isTest = eventType === 'TEST';

  const headline = isTest
    ? `[TEST] APIVitals Slack Alert Check: ${endpoint.name}`
    : isDown
      ? `[DOWN] API Failure Alert: ${endpoint.name}`
      : `[RESOLVED] API Recovered: ${endpoint.name}`;

  const detailLine = formatCheckDetails(alertData);
  const lowerUrl = webhookUrl.toLowerCase();

  if (lowerUrl.includes('discord.com/api/webhooks') || lowerUrl.includes('discordapp.com/api/webhooks')) {
    return {
      content: `**${headline}**\nURL: ${endpoint.url}\n${detailLine}\nTeam: ${teamSummary}`,
      embeds: [
        {
          title: headline,
          color: isDown ? 15158332 : isTest ? 3447003 : 3066993,
          fields: [
            { name: 'Endpoint', value: endpoint.name, inline: true },
            { name: 'Event', value: eventType, inline: true },
            { name: 'Target URL', value: endpoint.url, inline: false },
            { name: 'Team & Manager', value: teamSummary, inline: false },
            { name: 'Details', value: detailLine, inline: false },
          ],
          timestamp,
        },
      ],
    };
  }

  if (lowerUrl.includes('hooks.slack.com')) {
    return {
      text: `*${headline}*\n• *URL:* ${endpoint.url}\n• *Event:* ${eventType}\n• *Team Scope:* ${teamSummary}\n• ${detailLine}`,
      attachments: [
        {
          color: isDown ? '#dc2626' : isTest ? '#2563eb' : '#16a34a',
          fields: [
            { title: 'Endpoint', value: endpoint.name, short: true },
            { title: 'HTTP Code', value: String(checkMeta.httpStatusCode || 'N/A'), short: true },
            { title: 'Notified Team / Target', value: teamSummary, short: false },
            { title: 'Failure / Detail Log', value: detailLine, short: false },
          ],
          ts: Math.floor(Date.now() / 1000),
        },
      ],
    };
  }

  return {
    event: eventType,
    incidentId: incidentId || null,
    endpointId: endpoint.id,
    endpointName: endpoint.name,
    endpointUrl: endpoint.url,
    teamSummary,
    httpStatusCode: checkMeta.httpStatusCode || null,
    responseTimeMs: checkMeta.responseTimeMs ?? null,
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
 * Sends a direct Slack message to the Slack account linked to an email address.
 * Requires SLACK_BOT_TOKEN with users:read.email, im:write, and chat:write scopes.
 */
export async function sendSlackDmByEmail(email, alertData) {
  const token = (process.env.SLACK_BOT_TOKEN || '').trim();
  if (!token) {
    return {
      channel: 'SLACK_DM',
      recipient: email,
      delivered: false,
      responseStatus: 0,
      details: `SLACK_BOT_TOKEN not configured in server/.env (needed to DM Slack account ${email})`,
    };
  }

  const { eventType, incidentId, endpoint, timestamp, checkMeta = {}, teamSummary } = alertData;
  const isDown = eventType === 'OPEN';
  const isTest = eventType === 'TEST';
  const detailLine = formatCheckDetails(alertData);

  const headline = isTest
    ? `[TEST] APIVitals Slack Alert Check: ${endpoint.name}`
    : isDown
      ? `[DOWN] APIVitals Failure Log: ${endpoint.name}`
      : `[RESOLVED] APIVitals Recovery: ${endpoint.name}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);

  try {
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=utf-8',
    };

    const lookupRes = await fetch(
      `https://slack.com/api/users.lookupByEmail?email=${encodeURIComponent(email)}`,
      { headers: authHeaders, signal: controller.signal }
    );
    const lookupJson = await lookupRes.json();

    if (!lookupJson.ok || !lookupJson.user?.id) {
      clearTimeout(timeoutId);
      return {
        channel: 'SLACK_DM',
        recipient: email,
        delivered: false,
        responseStatus: lookupRes.status,
        details: `Slack lookupByEmail failed for ${email}: ${lookupJson.error || 'unknown_error'}`,
      };
    }

    const openRes = await fetch('https://slack.com/api/conversations.open', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ users: lookupJson.user.id }),
      signal: controller.signal,
    });
    const openJson = await openRes.json();

    if (!openJson.ok || !openJson.channel?.id) {
      clearTimeout(timeoutId);
      return {
        channel: 'SLACK_DM',
        recipient: email,
        delivered: false,
        responseStatus: openRes.status,
        details: `Slack conversations.open failed: ${openJson.error || 'unknown_error'}`,
      };
    }

    const slackText = [
      `*${headline}*`,
      `• *Endpoint:* ${endpoint.name}`,
      `• *URL:* ${endpoint.url}`,
      `• *Event:* ${eventType}${incidentId ? ` (Incident #${incidentId})` : ''}`,
      checkMeta.httpStatusCode ? `• *HTTP Status:* ${checkMeta.httpStatusCode}` : null,
      checkMeta.responseTimeMs !== null && checkMeta.responseTimeMs !== undefined ? `• *Response Time:* ${checkMeta.responseTimeMs} ms` : null,
      `• *Team Scope:* ${teamSummary}`,
      `• *Log:* ${detailLine}`,
      `• *Timestamp:* ${timestamp}`,
    ].filter(Boolean).join('\n');

    const postRes = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        channel: openJson.channel.id,
        text: slackText,
      }),
      signal: controller.signal,
    });
    const postJson = await postRes.json();
    clearTimeout(timeoutId);

    if (!postJson.ok) {
      return {
        channel: 'SLACK_DM',
        recipient: email,
        delivered: false,
        responseStatus: postRes.status,
        details: `Slack chat.postMessage failed: ${postJson.error || 'unknown_error'}`,
      };
    }

    return {
      channel: 'SLACK_DM',
      recipient: email,
      delivered: true,
      responseStatus: 200,
      details: `Slack DM sent to ${lookupJson.user.real_name || email} (${lookupJson.user.id})`,
    };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      channel: 'SLACK_DM',
      recipient: email,
      delivered: false,
      responseStatus: 0,
      details: err.name === 'AbortError' ? 'Slack API request timed out' : (err.message || 'Slack DM delivery failed'),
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

  const { eventType, incidentId, endpoint, timestamp, teamSummary } = alertData;
  const isDown = eventType === 'OPEN';
  const isTest = eventType === 'TEST';
  const detailLine = formatCheckDetails(alertData);

  const subject = isTest
    ? `[APIVitals TEST] Alert verification for ${endpoint.name}`
    : isDown
      ? `[APIVitals DOWN] ${endpoint.name} failure log`
      : `[APIVitals RESOLVED] ${endpoint.name} is back UP`;

  const bodyText = [
    subject,
    `Endpoint: ${endpoint.name}`,
    `URL: ${endpoint.url}`,
    `Event: ${eventType}`,
    incidentId ? `Incident ID: #${incidentId}` : null,
    `Team Scope: ${teamSummary}`,
    detailLine,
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
 * Automatically dispatches Slack and/or email notifications for OPEN, RESOLVED, or TEST events.
 * Resolves the endpoint owner's entire team (including manager) unless ALERT_OVERRIDE_EMAIL restricts recipients.
 */
export async function notifyIncidentTransition(endpoint, eventType, incidentId = null, errorMessage = null, checkMeta = {}) {
  const webhookUrl = (process.env.SLACK_WEBHOOK_URL || endpoint.webhook_url || endpoint.webhookUrl || '').trim();
  const overrideEmail = (process.env.ALERT_OVERRIDE_EMAIL || '').trim().toLowerCase();

  const teamMembers = await getTeamRecipients(endpoint.user_id);
  const teamEmails = [...new Set(teamMembers.map(m => (m.email || '').trim().toLowerCase()).filter(Boolean))];
  const fallbackEmail = (endpoint.alert_email || endpoint.alertEmail || process.env.DEFAULT_ALERT_EMAIL || '').trim().toLowerCase();

  const targetEmails = overrideEmail
    ? [overrideEmail]
    : (teamEmails.length > 0 ? teamEmails : (fallbackEmail ? [fallbackEmail] : []));

  if (!webhookUrl && targetEmails.length === 0) {
    return [];
  }

  const teamSummary = formatTeamRoster(teamMembers, targetEmails);
  const alertData = {
    eventType,
    incidentId,
    endpoint,
    errorMessage,
    checkMeta,
    teamSummary,
    timestamp: new Date().toISOString(),
  };

  const results = [];

  if (webhookUrl) {
    const res = await sendWebhookAlert(webhookUrl, alertData);
    await recordAlertLog(endpoint.id, incidentId, eventType, res);
    results.push(res);
  }

  const hasSlackToken = Boolean((process.env.SLACK_BOT_TOKEN || '').trim());
  const hasSmtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

  for (const email of targetEmails) {
    if (hasSlackToken) {
      const slackRes = await sendSlackDmByEmail(email, alertData);
      await recordAlertLog(endpoint.id, incidentId, eventType, slackRes);
      results.push(slackRes);
    }

    if (hasSmtp) {
      const emailRes = await sendEmailAlert(email, alertData);
      await recordAlertLog(endpoint.id, incidentId, eventType, emailRes);
      results.push(emailRes);
    }
  }

  return results;
}
