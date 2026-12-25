// Paste into a NEW project at script.google.com. Tests whether a Google Doc works as an email template.
// 1. Make a Google Doc. First line: Subject: Test for {{First name}}
//    Body: a sentence with {{First name}}, one bold word, one link, and one image.
// 2. Paste its ID (the long part of its URL between /d/ and /edit) below, then run templateTest().
function templateTest() {
  const DOC_ID = 'PASTE_DOC_ID_HERE';
  DriveApp.getFileById(DOC_ID).getName(); // makes Apps Script ask for Drive access
  const res = UrlFetchApp.fetch(
    'https://www.googleapis.com/drive/v3/files/' + DOC_ID + '/export?mimeType=text/html',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  Logger.log('HTTP ' + res.getResponseCode() + ', ' + res.getContentText().length + ' characters');
  const html = res.getContentText().replace(/\{\{\s*First name\s*\}\}/g, 'Test');
  Logger.log('stray braces left over: ' + (html.match(/\{\{|\}\}/g) || []).length + ' (want 0)');
  MailApp.sendEmail({ to: Session.getActiveUser().getEmail(), subject: 'Template test', htmlBody: html });
  Logger.log('Sent to you. Check: name filled in, bold, link works, image shows.');
}
