import type { TeamReason } from './team.ts';
import { TEAM_LIMITS } from './team.ts';

/** German message for every refusal code of the group (product text; the logic returns codes). */
export const TEAM_TEXTS: Record<TeamReason, string> = {
  'team-exists': 'Dieses Gerät gehört schon zu einem Verbund.',
  'no-team': 'Dieses Gerät gehört noch zu keinem Verbund.',
  'device-has-times':
    'Auf diesem Gerät sind schon Zeiten erfasst. Ein Sozius-Gerät wird nur auf einem leeren Gerät eingerichtet.',
  'bad-device-name':
    'Der Gerätename braucht 1 bis 40 Zeichen: Buchstaben, Ziffern, Leerzeichen, Punkt, Unterstrich oder Bindestrich.',
  'bad-employee-name': `Der Name des Mitarbeiters braucht 1 bis ${TEAM_LIMITS.maxEmployeeNameChars} Zeichen ohne Steuerzeichen.`,
  'too-many-employees': `Es sind höchstens ${TEAM_LIMITS.maxEmployees} Mitarbeiter möglich.`,
  'no-such-employee': 'Diesen Mitarbeiter gibt es nicht.',
  'not-sozius': 'Das geht nur auf einem Sozius-Gerät.',
  'not-mitarbeiter': 'Das geht nur auf einem Mitarbeiter-Gerät.',
  'bad-invitation':
    'Das ist keine gültige Einladung dieser App. Bitte den ganzen Einladungslink einfügen.',
  'invitation-expired':
    'Die Einladung ist abgelaufen (sie gilt 24 Stunden). Bitte eine neue Einladung erstellen lassen.',
  'invitation-role':
    'Diese Einladung ist für eine Rolle, die diese Fassung noch nicht annehmen kann.',
  'own-invitation': 'Das ist eine Einladung dieses Geräts selbst.',
  'bad-reply':
    'Das ist keine gültige Antwort eines eingeladenen Geräts. Bitte den ganzen Text einfügen.',
  'reply-other-device': 'Diese Antwort ist für ein anderes Sozius-Gerät bestimmt.',
  'reply-unknown':
    'Zu dieser Antwort gibt es auf diesem Gerät keine Einladung (oder die Antwort wurde verändert).',
  'invitation-used':
    'Diese Einladung wurde schon benutzt. Jede Einladung gilt nur einmal: bitte eine neue erstellen.',
  'device-known': 'Dieses Gerät ist schon im Verbund (oder war es und wurde gesperrt).',
  'too-many-devices': `Es sind höchstens ${TEAM_LIMITS.maxDevices} Geräte möglich.`,
  'too-many-invitations': `Es sind höchstens ${TEAM_LIMITS.maxInvitations} Einladungen in ${TEAM_LIMITS.invitationKeepDays} Tagen möglich.`,
  'no-such-device': 'Dieses Gerät gibt es in der Liste nicht.',
  'already-blocked': 'Dieses Gerät ist schon gesperrt.',
  'not-confirmed':
    'Erst den Prüfcode mit dem Sozius vergleichen und bestätigen; vorher wird nichts gesendet.',
  'nothing-to-send': 'Auf diesem Gerät sind noch keine Zeiten erfasst.',
  'transfer-too-large': 'Die Zeiten sind zu umfangreich für eine Datei.',
  'not-a-transfer': 'Das ist keine Übertragungsdatei dieser App.',
  'transfer-not-for-us':
    'Diese Datei ist nicht für dieses Gerät verschlüsselt (sie ist für andere Sozius-Geräte bestimmt).',
  'unknown-sender':
    'Die Datei kommt von einem Gerät, das hier nicht eingeladen wurde. Sie wurde nicht eingelesen.',
  'blocked-sender': 'Die Datei kommt von einem gesperrten Gerät. Sie wurde nicht eingelesen.',
  'transfer-damaged': 'Die Datei ist beschädigt oder wurde verändert. Sie wurde nicht eingelesen.',
  'bad-signature':
    'Die Unterschrift der Datei passt nicht zum Absendergerät. Sie wurde nicht eingelesen.',
  'overview-full':
    'Der Speicher für eingelesene Zeiten ist voll. Die Datei wurde nicht eingelesen.',
  'bad-team-data':
    'Die gespeicherten Verbunddaten können nicht gelesen werden. Sie bleiben unverändert.',
  'keys-missing':
    'Die Schlüssel dieses Geräts fehlen im Gerätespeicher (z. B. nach dem Löschen der Website-Daten). Das Gerät muss neu eingeladen werden.',
  'keys-unavailable': 'Der Gerätespeicher (IndexedDB) ist nicht erreichbar.',
  'crypto-failed': 'Die Verschlüsselung ist fehlgeschlagen. Es wurde nichts geändert.',
};

export const teamText = (reason: TeamReason): string => TEAM_TEXTS[reason] ?? reason;
