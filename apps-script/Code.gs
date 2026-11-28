// Install in the Apps Script project bound to TITAN Lift Log.
const WORKBOOK = '19g00bi2iWNW5839rfUSRChroWvTohMUhAPt_TzBrm8w';
const LOG_GID = 1048944897;
const COLUMNS = [
  'Date',
  'Day',
  'Exercise',
  'Weight',
  'Weight Note',
  'Sets',
  'Reps (per set)',
  'Hit Top of Range?',
  'PR?',
  'Notes',
  'Set ID',
  'Set digest',
];

function doPost(event) {
  function reply(value) {
    return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
  }
  let lock;
  try {
    const secret = PropertiesService.getScriptProperties().getProperty('TITAN_SYNC_KEY');
    const request = JSON.parse(event.postData.contents);
    if (!secret || request.key !== secret) return reply({ ok: false, error: 'Check shared key' });
    const set = request.set;
    const count = (v) => Number.isSafeInteger(v) && v >= 0;
    const string = (v) => typeof v === 'string' && v.length <= 16000;
    if (
      !set ||
      !string(set.id) ||
      !set.id.startsWith('titan:') ||
      !/^\d{4}-\d{2}-\d{2}$/.test(set.date) ||
      ![set.exercise, set.day, set.notes, set.weightNote].every(string) ||
      !set.exercise.trim() ||
      !(count(set.reps) || (typeof set.reps === 'string' && /^R: \d+ \/ L: \d+$/.test(set.reps))) ||
      !(set.weight === null || (Number.isFinite(set.weight) && set.weight >= 0))
    )
      return reply({ ok: false, error: 'Invalid set' });
    const [date, lift, number] = JSON.parse(set.id.slice(6));
    if (date !== set.date || typeof lift !== 'string' || !Number.isSafeInteger(number) || number < 1)
      return reply({ ok: false, error: 'Invalid Set ID' });

    const values = [
      set.date,
      set.day,
      set.exercise,
      set.weight ?? '',
      set.weightNote,
      1,
      set.reps,
      '',
      '',
      set.notes,
      set.id,
    ];
    const digest = Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        JSON.stringify(values),
        Utilities.Charset.UTF_8,
      ),
    );
    lock = LockService.getScriptLock();
    lock.waitLock(10000);
    const tab = SpreadsheetApp.openById(WORKBOOK)
      .getSheets()
      .find((sheet) => sheet.getSheetId() === LOG_GID);
    const head = tab.getRange(1, 1, 1, tab.getLastColumn()).getDisplayValues()[0];
    if (!COLUMNS.every((col) => head.filter((name) => name === col).length === 1))
      return reply({ ok: false, error: 'Check Log headers' });
    const last = tab.getLastRow();
    const existing =
      last > 1 &&
      tab
        .getRange(2, head.indexOf('Set ID') + 1, last - 1, 1)
        .createTextFinder(set.id)
        .matchCase(true)
        .matchEntireCell(true)
        .useRegularExpression(false)
        .findNext();
    if (existing) {
      const original = tab.getRange(existing.getRow(), head.indexOf('Set digest') + 1).getDisplayValue();
      return reply({
        ok: original === digest,
        id: set.id,
        error: original === digest ? '' : 'Different set already recorded',
      });
    }
    values.push(digest);
    const row = Array(head.length).fill('');
    COLUMNS.forEach((col, i) => {
      const value = values[i];
      row[head.indexOf(col)] = typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'" + value : value;
    });
    // Commit data and idempotency marker together, while holding the same lock.
    tab.appendRow(row);
    SpreadsheetApp.flush();
    return reply({ ok: true, id: set.id });
  } catch {
    return reply({ ok: false, error: 'Check deployment and retry' });
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}
