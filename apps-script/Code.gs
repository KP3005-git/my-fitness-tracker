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
    const { set, revision } = request;
    const removed = set?.removed === true;
    const versioned = revision !== undefined;
    if ((versioned && (!Number.isSafeInteger(revision) || revision < 1)) || (removed && !versioned))
      return reply({ ok: false, error: 'Invalid revision' });
    const count = (v) => Number.isSafeInteger(v) && v >= 0;
    const string = (v) => typeof v === 'string' && v.length <= 16000;
    if (!set || !string(set.id) || !set.id.startsWith('titan:') || !/^\d{4}-\d{2}-\d{2}$/.test(set.date))
      return reply({ ok: false, error: 'Invalid set' });
    if (!removed && (
      ![set.exercise, set.day, set.notes, set.weightNote].every(string) ||
      !set.exercise.trim() ||
      !(count(set.reps) || (typeof set.reps === 'string' && /^R: \d+ \/ L: \d+$/.test(set.reps))) ||
      !(set.weight === null || (Number.isFinite(set.weight) && set.weight >= 0))
    ))
      return reply({ ok: false, error: 'Invalid set' });
    const [date, lift, number] = JSON.parse(set.id.slice(6));
    if (date !== set.date || typeof lift !== 'string' || !Number.isSafeInteger(number) || number < 1)
      return reply({ ok: false, error: 'Invalid Set ID' });

    const values = removed ? [set.date, '', '', '', '', 0, '', '', '', 'Removed in tracker', set.id] : [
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
    const acknowledge = () => reply({ ok: true, id: set.id, revision });
    if (existing) {
      const original = tab.getRange(existing.getRow(), head.indexOf('Set digest') + 1).getDisplayValue();
      // Existing deployments wrote a bare digest. Versioned writes add a revision prefix.
      const [previous, previousDigest] = original.includes(':') ? original.split(':') : [0, original];
      if (!versioned) {
        return previousDigest === digest ? acknowledge() :
          reply({ ok: false, error: 'Different set already recorded' });
      }
      if (revision === Number(previous) && previousDigest === digest) return acknowledge();
      if (revision <= Number(previous)) return reply({ ok: false, error: 'Newer set already recorded' });
    }
    values.push(versioned ? revision + ':' + digest : digest);
    const sheetValue = (value) =>
      typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'" + value : value;
    if (existing) {
      const range = tab.getRange(existing.getRow(), 1, 1, head.length);
      const row = range.getValues()[0].map(sheetValue);
      range.getFormulas()[0].forEach((formula, index) => {
        if (formula) row[index] = formula;
      });
      COLUMNS.forEach((column, index) => {
        if (column === 'Hit Top of Range?' || column === 'PR?') return;
        if (removed && ['Day', 'Exercise', 'Weight', 'Weight Note'].includes(column)) return;
        row[head.indexOf(column)] = sheetValue(values[index]);
      });
      range.setValues([row]);
    } else {
      const row = Array(head.length).fill('');
      COLUMNS.forEach((column, index) => { row[head.indexOf(column)] = sheetValue(values[index]); });
      // A removal may arrive before an earlier append whose response was lost.
      tab.appendRow(row);
    }
    SpreadsheetApp.flush();
    return acknowledge();
  } catch {
    return reply({ ok: false, error: 'Check deployment and retry' });
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}
