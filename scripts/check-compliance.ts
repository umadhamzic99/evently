// Simple compliance verification script for Evently
// Loads the EU requirements JSON and checks that key code artifacts contain markers.
// This script is intentionally lightweight – it just asserts that certain strings appear
// in the relevant source files. If a check fails, the script exits with a non‑zero code.

import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

// Resolve __dirname in ES‑module context
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface Requirement {
  id: string;
  title: string;
  summary: string;
  url: string;
}

const requirementsPath = path.resolve(__dirname, "../compliance/requirements.json");
const reqs: Requirement[] = JSON.parse(fs.readFileSync(requirementsPath, "utf-8"));

// Map of requirement IDs to a simple searchable pattern in the codebase.
const checks: Record<string, { files: string[]; pattern: RegExp }> = {
  "gdpr-17": { files: ["src/core/qr-security.ts"], pattern: /eraseParticipantData|delete|remove/i },
  "gdpr-5c": { files: ["src/core/event-registry.ts"], pattern: /minim.*data/i },
  "gdpr-pseudonymisation": { files: ["src/core/qr-security.ts"], pattern: /pseudonym/i },
  "eprivacy-cookies": { files: ["src/core/compliance-policy.ts"], pattern: /eprivacy.*cookie/i },
  "nis2-article23": { files: ["src/core/compliance-policy.ts"], pattern: /nis2.*incident|csirt/i },
  "iso27001-a9.1.1": { files: ["src/core/rbac-guard.ts"], pattern: /access.control.policy/i },
  "iso27001-rbac": { files: ["src/core/rbac-guard.ts"], pattern: /role|rbac/i },
  "iso27001-a12.4.1": { files: ["src/core/rbac-guard.ts"], pattern: /audit|log/i },
  "gdpr-33": { files: ["src/core/compliance-policy.ts"], pattern: /gdpr.*breach.*authority|72h/i },
  "gdpr-34": { files: ["src/core/compliance-policy.ts"], pattern: /gdpr.*breach.*subject|data.export/i },
  "gdpr-anonymous-access": { files: ["src/core/qr-security.ts"], pattern: /anonymous.*access|pseudonymised.*not.*anonymous|anonymous/i },
};

let failures: string[] = [];
for (const req of reqs) {
  const check = checks[req.id];
  if (!check) continue; // no direct code check for this requirement
  for (const rel of check.files) {
    const filePath = path.resolve(__dirname, "../" + rel);
    if (!fs.existsSync(filePath)) {
      failures.push(`${req.id}: missing file ${rel}`);
      continue;
    }
    const content = fs.readFileSync(filePath, "utf-8");
    if (!check.pattern.test(content)) {
      failures.push(`${req.id}: pattern not found in ${rel}`);
    }
  }
}

if (failures.length) {
  console.error("Compliance checks failed:\n" + failures.map(f => `- ${f}`).join("\n"));
  process.exit(1);
}

// Verify appsscript.json enforces corporate domain access and non-personal execution identity
const appsScriptPath = path.resolve(__dirname, "../appsscript.json");
if (fs.existsSync(appsScriptPath)) {
  const manifest = JSON.parse(fs.readFileSync(appsScriptPath, "utf-8"));
  if (manifest?.webapp?.access === "ANYONE") {
    console.error("Compliance check failed: appsscript.json webapp.access must not be ANYONE.");
    process.exit(1);
  }
  if (manifest?.webapp?.executeAs === "USER_DEPLOYING") {
    console.error("Compliance check failed: appsscript.json webapp.executeAs must not be USER_DEPLOYING.");
    process.exit(1);
  }
}

console.log("All compliance checks passed.");
process.exit(0);
