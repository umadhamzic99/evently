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
