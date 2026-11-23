import { activityRepo, logActivity } from './activityLog';
import type { UserSettings } from '../data/types';

/**
 * Kleine Änderungen und Individualisierungen (Einstellungen, Anpassungen von Funktionen) werden leise im Rückblick
 * notiert – mit Uhrzeit, ohne Wertung –, damit man später nachschauen kann, was man so gemacht hat.
 * Sie stehen im Tagesrückblick und im PDF unauffällig unter „Kleine Änderungen“ und zählen nirgends als Leistung.
 */
type Lang = 'de' | 'en';
const onOff = (v: unknown, de: [string, string] = ['an', 'aus'], en: [string, string] = ['on', 'off']) => (v === false || v == null ? [de[1], en[1]] : [de[0], en[0]]);

interface Rule {
  de: (v: unknown) => string;
  en: (v: unknown) => string;
}
const sw = (de: string, en: string): Rule => ({
  de: (v) => `${de}: ${onOff(v)[0]}`,
  en: (v) => `${en}: ${onOff(v)[1]}`,
});
const plain = (de: string, en: string): Rule => ({ de: () => de, en: () => en });

const TEXT_SIZE: Record<string, [string, string]> = { normal: ['normal', 'normal'], large: ['groß', 'large'], xlarge: ['sehr groß', 'extra large'] };
const THEME: Record<string, [string, string]> = { light: ['hell', 'light'], dark: ['dunkel', 'dark'], system: ['automatisch', 'automatic'], auto: ['automatisch', 'automatic'] };
const SCOPE: Record<string, [string, string]> = { core: ['Nur das Nötigste', 'Only the essentials'], plan: ['Mit Sicherheitsplan', 'With safety plan'], all: ['Alles', 'Everything'] };

const RULES: Partial<Record<keyof UserSettings, Rule>> = {
  themeMode: { de: (v) => `Darstellung: ${THEME[String(v)]?.[0] ?? v}`, en: (v) => `Appearance: ${THEME[String(v)]?.[1] ?? v}` },
  palette: plain('Farbwelt geändert', 'Colour theme changed'),
  world: plain('Welt (Hintergrund) geändert', 'World (background) changed'),
  worldPack: plain('Welt-Paket angewendet', 'World pack applied'),
  worldStill: sw('Welt ohne Bewegung', 'World without motion'),
  homeEffect: plain('Startseiten-Effekt geändert', 'Home page effect changed'),
  homeEffectDensity: plain('Menge des Startseiten-Effekts geändert', 'Home page effect amount changed'),
  homeSkyOff: sw('Himmelsfarbe oben ausgeblendet', 'Sky colour hidden'),
  wesenColorPreset: plain('Wesen-Farben geändert', 'Companion colours changed'),
  textSize: { de: (v) => `Textgröße: ${TEXT_SIZE[String(v)]?.[0] ?? v}`, en: (v) => `Text size: ${TEXT_SIZE[String(v)]?.[1] ?? v}` },
  allowZoom: sw('Zwei-Finger-Zoom', 'Two-finger zoom'),
  reduceMotion: sw('Weniger Bewegung', 'Reduced motion'),
  soundsEnabled: sw('Töne', 'Sounds'),
  hapticsEnabled: sw('Vibration', 'Vibration'),
  language: plain('Sprache geändert', 'Language changed'),
  scope: { de: (v) => `Umfang der App: ${SCOPE[String(v)]?.[0] ?? v}`, en: (v) => `Amount of the app: ${SCOPE[String(v)]?.[1] ?? v}` },
  simple: sw('Einfach-Darstellung', 'Simple view'),
  homeShelf: sw('Schnellzugriff am Wesen', 'Quick access by the companion'),
  quickExit: sw('„Schnell weg“-Knopf', '"Quick exit" button'),
  backupReminder: sw('Sicherungs-Erinnerung', 'Backup reminder'),
  hintCards: sw('Hinweis-Karten', 'Hint cards'),
  hintsOnce: sw('Hinweis-Karten nur beim ersten Mal', 'Hint cards only the first time'),
  minimalHints: sw('„Ich kenne mich aus“', '"I know my way around"'),
  calmHome: sw('Ruhige Startseite', 'Calm home page'),
  selectedBrainId: plain('Begleiter gewechselt', 'Companion switched'),
  companionAgeMode: plain('Wachstum des Begleiters geändert', 'Companion growth changed'),
  companionAway: { de: (v) => (v ? 'Wesen weggeschickt' : 'Wesen zurückgerufen'), en: (v) => (v ? 'Companion sent away' : 'Companion called back') },
  companionQuiet: sw('Wesen spricht nur, wenn getippt', 'Companion only speaks when tapped'),
  resourceNudgeEnabled: sw('Hilfsmittel auf der Startseite', 'Tools on the home page'),
  schmuggelPopupEnabled: sw('10-Sekunden-Schmuggel', '10-second smuggle'),
  schmuggelPerDay: plain('Häufigkeit des Schmuggels geändert', 'Smuggle frequency changed'),
  remindersEnabled: sw('Erinnerungen', 'Reminders'),
  weatherReminderTimes: plain('Check-in-Erinnerungszeiten geändert', 'Check-in reminder times changed'),
  dayStartEnabled: sw('„Tag beginnen“', '"Start the day"'),
  dayStartTime: plain('Zeit für „Tag beginnen“ geändert', 'Time for "Start the day" changed'),
  dayEndEnabled: sw('„Tag abschließen“', '"Close the day"'),
  dayEndTime: plain('Zeit für „Tag abschließen“ geändert', 'Time for "Close the day" changed'),
  dayStartOptions: plain('„Tag beginnen“ angepasst', '"Start the day" adjusted'),
  dayEndOptions: plain('„Tag abschließen“ angepasst', '"Close the day" adjusted'),
  dayCustomDoors: plain('Eigene Türen bei „Tag beginnen/abschließen“ geändert', 'Own doors for start/close the day changed'),
  fundusAutoOcr: sw('Texterkennung im Fundus', 'Text recognition in the Fundus'),
  fundusResurface: sw('Fundstücke auf der Startseite', 'Finds on the home page'),
  arousalZoneBoundaries: plain('Zonen im Nervensystem-Regler kalibriert', 'Nervous-system zones calibrated'),
};

const WINDOW_MS = 10 * 60 * 1000;

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Vergleicht alte und neue Einstellungen und notiert die relevanten Unterschiede. Fehler hier dürfen nie die App stören. */
export function logSettingChanges(prev: UserSettings, partial: Partial<UserSettings>): void {
  try {
    // erste Einrichtung und laufende Tour sind keine „eigenen Änderungen“
    if (!prev.introSeen || prev.tourActive) return;
    if (partial.introSeen === true || partial.tourActive === true) return;
    const lang: Lang = (partial.language ?? prev.language) === 'en' ? 'en' : 'de';
    // ein Welt-Paket stellt mehrere Dinge auf einmal um – das ist EINE Änderung, nicht sieben
    const packParts: (keyof UserSettings)[] = ['world', 'worldStill', 'palette', 'homeEffect', 'homeEffectDensity', 'homeSkyOff', 'wesenColorPreset'];
    const isPack = 'worldPack' in partial;
    (Object.keys(partial) as (keyof UserSettings)[]).forEach((key) => {
      if (isPack && packParts.includes(key)) return;
      const rule = RULES[key];
      if (!rule || same(prev[key], partial[key])) return;
      const label = rule[lang](partial[key]);
      const refId = `setting:${String(key)}`;
      const now = Date.now();
      // dieselbe Einstellung kurz hintereinander (z. B. Regler): nur der letzte Stand zählt
      const recent = activityRepo
        .getAll()
        .filter((e) => e.type === 'setting' && e.refId === refId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (recent && now - new Date(recent.createdAt).getTime() < WINDOW_MS) {
        activityRepo.save({ ...recent, label });
      } else {
        logActivity('setting', label, refId);
      }
    });
  } catch {
    /* nie stören */
  }
}

/** Anpassungen einer Funktion (z. B. eigene Orientierungs-Schritte, Wesen-Inhalte) – gleiche Ablage, gleiches Format. */
function storedLang(): Lang {
  try {
    return JSON.parse(localStorage.getItem('innerpath:settings') ?? '{}').language === 'en' ? 'en' : 'de';
  } catch {
    return 'de';
  }
}

export function logCustomization(de: string, en: string, key: string, lang: Lang = storedLang()): void {
  try {
    const refId = `setting:${key}`;
    const recent = activityRepo
      .getAll()
      .filter((e) => e.type === 'setting' && e.refId === refId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const label = lang === 'en' ? en : de;
    if (recent && Date.now() - new Date(recent.createdAt).getTime() < WINDOW_MS) return;
    logActivity('setting', label, refId);
  } catch {
    /* nie stören */
  }
}
