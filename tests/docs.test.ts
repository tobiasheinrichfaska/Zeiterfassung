import { readFileSync } from 'node:fs';
import {
  DEFAULT_SETTINGS,
  LIMITS,
  TEAM_LIMITS,
  TEAM_TEXTS,
  type Reason,
} from '../src/logic/index.ts';

const html = readFileSync(new URL('../docs/data-model.html', import.meta.url), 'utf8');

// Every member of the union must be listed here, or this file does not compile.
const REASONS: Record<Reason, true> = {
  'bad-date': true,
  'bad-month': true,
  'bad-minute': true,
  'end-before-start': true,
  'too-long': true,
  'bad-break': true,
  'too-many-breaks': true,
  'break-overlap': true,
  'break-outside': true,
  'breaks-too-long': true,
  'open-break-on-closed-day': true,
  'bad-note': true,
  'bad-label': true,
  'bad-reason': true,
  'chain-broken': true,
  'too-many-stamps': true,
  'bad-anchor': true,
  'anchor-skew': true,
  'too-many-anchors': true,
  'old-anchor-format': true,
  'backup-days-mismatch': true,
  'bad-relay': true,
  'wrong-password': true,
  'password-required': true,
  'weak-password': true,
  'passwords-differ': true,
  'too-many-changes': true,
  'bad-retention': true,
  'bad-origin': true,
  'already-running': true,
  'not-running': true,
  'break-running': true,
  'no-break-running': true,
  'day-exists': true,
  'clock-before-end': true,
  'no-such-day': true,
  'second-open-day': true,
  'too-many-days': true,
  'bad-backup': true,
  'unknown-version': true,
  'bad-pdf': true,
  'wrong-month': true,
  'day-in-pdf': true,
  'day-running': true,
  'pdf-append-failed': true,
  'device-key-format': true,
  'device-key-id': true,
  'device-key-unusable': true,
};

describe('docs/data-model.html against the code', () => {
  it('lists every error code', () => {
    for (const code of Object.keys(REASONS)) expect(html).toContain(`<td>${code}</td>`);
  });
  it('lists every error code of the group', () => {
    for (const code of Object.keys(TEAM_TEXTS)) expect(html).toContain(`<td>${code}</td>`);
  });
  it('lists every limit of the group with its value', () => {
    for (const [name, value] of Object.entries(TEAM_LIMITS)) {
      expect(html).toMatch(new RegExp(`<td>${name}</td><td>${value}</td>`));
    }
  });
  it('lists every limit with its value', () => {
    for (const [name, value] of Object.entries(LIMITS)) {
      expect(html).toMatch(new RegExp(`<td>${name}</td><td>${value}</td>`));
    }
  });
  it('names every public logic function that changes or reads the book', async () => {
    const logic = (await import('../src/logic/index.ts')) as Record<string, unknown>;
    const documented = [
      'emptyBook',
      'stampIn',
      'breakStart',
      'breakEnd',
      'stampOut',
      'setWorkday',
      'moveWorkday',
      'removeWorkday',
      'updateSettings',
      'openDay',
      'checkWorkday',
      'checkSettings',
      'workMinutes',
      'monthSummary',
      'monthToJson',
      'canonicalJson',
      'sha256Hex',
      'exportBackup',
      'importBackup',
      'loadBook',
      'serializeBook',
      'stampState',
      'stampEnabled',
      'stampStatus',
      'parseDayForm',
      'dayToForm',
      'parseSettingsForm',
      'monthLayout',
      'monthToPdf',
      'describeBook',
      'replaceQuestion',
      'pdfFileName',
      'backupFileName',
      'markExported',
      'retentionReport',
      'purgeExpired',
      'changeEntry',
      'addChanges',
      'changesOfMonth',
      'changedDates',
      'changeText',
      'describeSnapshot',
      'willBeLogged',
      'reopenCandidate',
      'reopenQuestion',
      'xmpPacket',
      'appendStamp',
      'sealElapsedDays',
      'dayContentHash',
      'stampHash',
      'chainHead',
      'checkChain',
      'compactStamps',
      'stampsOfMonth',
      'anchorStatus',
      'anchorRequest',
      'addAnchor',
      'anchorFromOutcome',
      'checkedEvidence',
      'evidenceSerial',
      'evidenceToken',
      'hexToBase64Url',
      'relayAudience',
      'parseRelayList',
      'relayUsable',
      'relayOk',
      'sha256Hex',
      'sha256Bytes',
      'withDraft',
      'parseDrafts',
      'serializeDrafts',
      'readFormFields',
      'sealBackup',
      'openBackup',
      'readBackupFile',
      'isEncryptedBackup',
      'checkNewPassword',
      'srgbIccProfile',
      'keepSupported',
      'wrapText',
      'startRunningPdf',
      'appendRunningDay',
      'runningPdfState',
      'pdfSlotPlan',
      'forcedSave',
      'daysToAppend',
      'pdfFitsSlot',
      'savedMarker',
      'saveRequestText',
      'slotPlanNotes',
      'encodeRunningPdf',
      'decodeRunningPdf',
      'runningPdfLines',
      'bookUpTo',
      'checkDaysAgainstChain',
      'thinAnchors',
      'anchorsForStamps',
      'vaultFits',
      'pairCode',
      'applyTransfer',
      'employeeRows',
      'employeeMonth',
    ];
    for (const name of documented) {
      expect(typeof logic[name], name).toBe('function');
      expect(html, name).toContain(name);
    }
  });
  it('states the defaults', () => {
    expect(html).toContain(`<code>retentionMonths</code> ${DEFAULT_SETTINGS.retentionMonths}`);
  });
});
