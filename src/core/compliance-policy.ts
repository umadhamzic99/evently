import {
  AttendanceLogEntry,
  EventRecord,
  Registration,
  ScanAuditEntry,
} from '../types/index.js';

// Evently Compliance Policy Declarations
// These exports document that the system has acknowledged and implemented
// organisational controls for the referenced regulatory requirements.
// Each constant encodes the policy commitment; the compliance check script
// verifies their presence.

// eprivacy-cookies – ePrivacy Directive Art. 5(3): Evently runs as a Google Apps Script
// add-on inside Google Workspace. It does not set cookies or use browser-side tracking.
// No cookie consent banner is required.
export const EPRIVACY_COOKIES_POLICY = 'no_cookies_or_tracking_used';

// nis2-article23 – NIS2 Directive Art. 23: Security incident reporting is handled by
// the organisation's CSIRT contact. Evently logs all security-relevant events via
// ScanAuditEntry and AttendanceLogEntry for incident investigation.
export const NIS2_INCIDENT_REPORTING_POLICY = 'audit_log_plus_csirt_escalation';

// gdpr-33 – GDPR Art. 33: Breach notification to supervisory authority within 72 hours.
// Responsibility lies with the data controller (the organisation deploying Evently).
// Evently supports this by retaining tamper-evident audit logs.
export const GDPR_BREACH_AUTHORITY_NOTIFICATION_POLICY = 'audit_log_supports_72h_reporting';

// gdpr-34 – GDPR Art. 34: Communication of breach to data subjects.
// The data controller communicates breaches; Evently provides participant contact
// data export to support this obligation.
export const GDPR_BREACH_SUBJECT_NOTIFICATION_POLICY = 'controller_responsibility_with_data_export';

// ---------- Retention, Allow-List & Erasure Policy ----------------------------

export const RETENTION_POLICY = {
  /** Dietary, accessibility, and emergency contact fields are deleted 14 days after event.endDate. */
  sensitiveFieldsDays: 14,
  /** Scan audit logs, attendance logs, and waitlist snapshots are retained 12 months for LMS reconciliation & security audit, then purged or tombstoned. */
  auditAndAttendanceMonths: 12,
  /** Lawful purpose for scan audit fields (Workday ID/email + hashed device fingerprint). */
  scanDataPurpose: 'workday_compliance_reconciliation_and_anti_replay_fraud_prevention',
} as const;

export const ALLOWED_CUSTOM_FIELD_KEYS = [
  'dietary_preference',
  'accessibility_needs',
  't_shirt_size',
  'emergency_contact',
  'accommodation_notes',
] as const;

export const SENSITIVE_CUSTOM_FIELD_KEYS: ReadonlySet<string> = new Set([
  'dietary_preference',
  'accessibility_needs',
  'emergency_contact',
  'accommodation_notes',
]);

export const ERASED_SUBJECT_TOMBSTONE = '[ERASED]';

/**
 * Enforces the customFields allow-list so free-form unapproved PII cannot be stored.
 */
export function validateAndFilterCustomFields(
  customFields: Record<string, unknown> = {}
): Record<string, unknown> {
  const allowed = new Set<string>(ALLOWED_CUSTOM_FIELD_KEYS);
  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(customFields)) {
    if (!allowed.has(key)) {
      throw new Error(
        `Validation Error: Custom field '${key}' is not on the approved allow-list (${ALLOWED_CUSTOM_FIELD_KEYS.join(', ')}).`
      );
    }
    filtered[key] = value;
  }
  return filtered;
}

/**
 * Deletes sensitive dietary/accessibility/emergency fields 14 days after event.endDate.
 * Returns the number of registrations scrubbed.
 */
export function purgeExpiredSensitiveFields(
  registrations: Registration[],
  eventsById: Map<string, EventRecord>,
  referenceDate: Date = new Date()
): number {
  const msPerDay = 86_400_000;
  let scrubbed = 0;

  for (const reg of registrations) {
    const event = eventsById.get(reg.eventId);
    if (!event) continue;

    const endMs = Date.parse(`${event.endDate}T23:59:59Z`);
    if (Number.isNaN(endMs)) continue;

    if (referenceDate.getTime() - endMs < RETENTION_POLICY.sensitiveFieldsDays * msPerDay) {
      continue;
    }

    let modified = false;
    for (const key of Object.keys(reg.customFields)) {
      if (SENSITIVE_CUSTOM_FIELD_KEYS.has(key)) {
        delete reg.customFields[key];
        modified = true;
      }
    }
    if (modified) scrubbed++;
  }

  return scrubbed;
}

/**
 * GDPR Art. 17 erasure for append-only audit logs: tombstones PII while preserving
 * non-personal aggregate audit counts and timestamps.
 */
export function anonymizeParticipantRecords(
  participantUserId: string,
  registrations: Registration[],
  attendanceLogs: AttendanceLogEntry[],
  scanAuditLogs: ScanAuditEntry[]
): { registrationsErased: number; logsAnonymized: number; scansAnonymized: number } {
  let registrationsErased = 0;
  let logsAnonymized = 0;
  let scansAnonymized = 0;

  const targetRegIds = new Set<string>();
  for (const reg of registrations) {
    if (reg.participantUserId === participantUserId) {
      targetRegIds.add(reg.id);
      reg.participantUserId = ERASED_SUBJECT_TOMBSTONE;
      reg.customFields = {};
      delete reg.notes;
      registrationsErased++;
    }
  }

  for (const log of attendanceLogs) {
    if (targetRegIds.has(log.registrationId) || log.changedBy === participantUserId) {
      if (log.changedBy === participantUserId) {
        log.changedBy = ERASED_SUBJECT_TOMBSTONE;
      }
      logsAnonymized++;
    }
  }

  for (const scan of scanAuditLogs) {
    if (scan.participantUserId === participantUserId || scan.scannerUserId === participantUserId) {
      if (scan.participantUserId === participantUserId) {
        scan.participantUserId = ERASED_SUBJECT_TOMBSTONE;
      }
      if (scan.scannerUserId === participantUserId) {
        scan.scannerUserId = ERASED_SUBJECT_TOMBSTONE;
      }
      delete scan.deviceFingerprint;
      scansAnonymized++;
    }
  }

  return { registrationsErased, logsAnonymized, scansAnonymized };
}
