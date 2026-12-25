// Tests whether a Gmail draft (branded layout + image) works as a template. Adapted from Google's mail-merge sample.
// 1. In Gmail, make a draft with your layout, the text {{First name}}, and an image. Subject: [template] test
// 2. Paste this into a NEW project at script.google.com and run draftTest().
function draftTest() {
  const SUBJECT = '[template] test';
  const draft = GmailApp.getDrafts().filter(d => d.getMessage().getSubject() === SUBJECT)[0];
  if (!draft) throw new Error('No draft with subject ' + SUBJECT + ' in this mailbox');
  const msg = draft.getMessage();
  const html = msg.getBody().replace(/\{\{\s*First name\s*\}\}/g, 'Test');
  const byName = {};
  msg.getAttachments({ includeInlineImages: true, includeAttachments: false }).forEach(i => byName[i.getName()] = i);
  const inline = {};
  for (const m of html.matchAll(/<img.*?src="cid:(.*?)".*?alt="(.*?)"[^>]+>/g)) inline[m[1]] = byName[m[2]];
  GmailApp.sendEmail(Session.getActiveUser().getEmail(), 'Draft template test', '', {
    htmlBody: html, inlineImages: inline, attachments: msg.getAttachments({ includeInlineImages: false }) });
  Logger.log('Sent. Images found: ' + Object.keys(inline).length + '. Stray braces: ' + (html.match(/\{\{|\}\}/g) || []).length + ' (want 0)');
}
