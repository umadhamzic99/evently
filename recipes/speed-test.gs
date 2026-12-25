// Paste into a new project at script.google.com, then run speedTest().
// Sends N emails to YOU, times them, and measures quota use.
function speedTest() {
  const me = Session.getActiveUser().getEmail();
  const N = 20;
  const GROUP = ''; // optional: a SMALL test group of 2-3 people. Never the global alias.

  const q0 = MailApp.getRemainingDailyQuota();
  const t0 = Date.now();
  for (let i = 1; i <= N; i++) MailApp.sendEmail(me, 'Speed test ' + i, 'test');
  const secs = (Date.now() - t0) / 1000;
  const q1 = MailApp.getRemainingDailyQuota();
  Logger.log(N + ' emails in ' + secs + 's = ' + (secs / N).toFixed(2) + 's each');
  Logger.log('1,500 emails would take about ' + (1500 * secs / N / 60).toFixed(1) + ' minutes');
  Logger.log('quota used: ' + (q0 - q1) + ' (expected ' + N + ')');

  if (GROUP) {
    MailApp.sendEmail(GROUP, 'Group quota test', 'test');
    Logger.log('1 email to the group cost ' + (q1 - MailApp.getRemainingDailyQuota()) + ' quota');
  }
}
