import { InstallGuide } from '../../components/shared/InstallGuide';
import { buildDate, feedbackTemplate, isIos, isStandalone } from '../../services/testSupport';
import { TesterInfoContent } from '../../components/shared/TesterWelcome';
import { TesterThanks } from '../../components/shared/TesterThanks';
import { QuickFeedbackSheet } from '../../components/shared/QuickFeedbackSheet';
import { StartGuideModal, startGuideLabel } from '../../components/shared/StartGuide';
import { TestPhaseNote } from '../../components/shared/TestPhaseNote';
import { CORE_COUNT, TOUR_STOPS, tourExtrasModeStore, tourIndexStore, tourStyleStore } from '../../components/companion/tourData';
import { useEffect, useRef, useState } from 'react';
import { buildDailyRemindersIcs } from '../../services/icsExport';
import { deliverTextFile } from '../../services/fileShare';
import { GENTLE_SCHEDULES } from '../../components/shared/GentleRemindersSync';
import { GENTLE_HINTS } from '../../content/gentleHints';
import { notifyHint, vibrationSupported, hintFlags, hintModeFrom } from '../../services/hintFeedback';
import { HelpButton } from '../../components/navigation/HelpButton';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { resetHints } from '../../services/hintCards';
import { ALL_DAY_OPTIONS, DOOR_TARGETS, EXTRA_DOORS, dayOptionsFor, type DayPhase } from '../dayFlow/dayFlowRepo';
import { Globe, Moon, Sun, Laptop, Sparkles, Plus, RotateCcw, PlayCircle, AlertTriangle, Pencil, MessageSquareText, Info, Compass, Trash2, Bell, X, CalendarPlus, ShieldCheck, ChevronRight } from 'lucide-react';
import { getAllLichtwesen, getAnyLichtwesen } from '../../components/companion/customLichtwesen';
import { customLichtwesenRepo } from '../../components/companion/customLichtwesen';
import type { LichtwesenConfig } from '../../components/companion/lichtwesen';
import { LichtwesenEyes } from '../../components/companion/LichtwesenEyes';
import { CreateCompanionModal } from '../../components/companion/CreateCompanionModal';
import { AnimalPicker } from '../../components/companion/animals/AnimalPicker';
import { AnimalSetupModal } from '../../components/companion/animals/AnimalSetupModal';
import { AnimalFigure } from '../../components/companion/animals/AnimalFigure';
import { getAnimal } from '../../components/companion/animals/animalRegistry';
import { lookOf } from '../../components/companion/animals/AnimalCompanion';
import { useCompanionAge } from '../../components/companion/useCompanionAge';
import { GROW_UP_DAYS, stageLabel } from '../../services/companionGrowth';
import { getCompanionScale, setCompanionScale, COMPANION_SCALE_MIN, COMPANION_SCALE_MAX } from '../../services/companionScale';
import { TopBar } from '../../components/navigation/TopBar';
import { Card } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { Button } from '../../components/ui/Button';
import { useT } from '../../i18n';
import { useDayFlowTexts } from '../dayFlow/dayFlowTexts';
import { useSettings } from '../../state/SettingsContext';
import { resetAllAppData } from '../../services/resetAppData';
import { customPalettesRepo, deleteCustomPalette } from '../../services/customPalettes';
import { CreatePaletteModal } from '../../components/settings/CreatePaletteModal';
import type { SupportedLanguage, ThemeMode } from '../../data/types';
import { customRemindersRepo, type CustomReminder } from '../../services/customReminders';
import { downloadBackup, importBackup, parseBackupFile } from '../../services/backup';
import { lastBackupStore } from '../../services/testSupport';
import { BackupGuide } from './BackupGuide';
import { createId } from '../../services/storage/repository';
import { BUILT_IN_PALETTE_IDS } from '../../data/types';
import { WesenColorPicker } from '../worlds/WesenColorPicker';
import { EffectPicker } from '../worlds/EffectPicker';
import { WorldPackPicker } from '../worlds/WorldPackPicker';
import { WorldPicker } from '../worlds/WorldPicker';
import { ScopePicker } from '../scope/ScopePicker';
import { WesenInfoButton } from '../../components/companion/WesenInfoButton';
import { INFO_NUDGE, INFO_SCHMUGGEL } from '../../components/companion/wesenFunctions';
import { AppLockCard } from '../lock/AppLockCard';
import { StorageOverviewCard } from './StorageOverviewCard';

type BuiltInPalette = 'neutral' | 'wald' | 'meer' | 'abend' | 'sonnenaufgang' | 'lavendel' | 'rose' | 'beige' | 'creme' | 'puder' | 'salbei';

const PALETTES: BuiltInPalette[] = [
  'neutral',
  'wald',
  'meer',
  'abend',
  'sonnenaufgang',
  'lavendel',
  'rose',
  'beige',
  'creme',
  'puder',
  'salbei',
];
const PALETTE_SWATCH: Record<BuiltInPalette, string> = {
  neutral: '#33502E',
  wald: '#2E4A2A',
  meer: '#2A5A63',
  abend: '#5B4262',
  sonnenaufgang: '#C4622E',
  lavendel: '#6C5E9E',
  rose: '#A65D5D',
  beige: '#7A5C3E',
  creme: '#9C7A3F',
  puder: '#5C6B7A',
  salbei: '#6B7F5E',
};

/** Every top-level part of the app that can have its own color world. Everything below a part follows it. */
const SECTION_KEYS: { key: string; de: string; en: string; deHint: string; enHint: string }[] = [
  { key: '/', de: 'Jetzt', en: 'Now', deHint: 'Startseite, Check-in', enHint: 'Start page, check-in' },
  { key: '/zugang', de: 'Zugang', en: 'Access', deHint: 'Hinschauen, Bedürfnis, Weg', enHint: 'Looking, need, path' },
  { key: '/entdecken', de: 'Entdecken', en: 'Explore', deHint: 'Ressourcen, Skills, Wertekompass, Brief an mich, Timer, Garten …', enHint: 'Resources, skills, values compass, letters, timer, garden …' },
  { key: '/bruecken', de: 'Brücken', en: 'Bridges', deHint: 'Brücken und ihre Schritte', enHint: 'Bridges and their steps' },
  { key: '/sicherheit', de: 'Sicherheit', en: 'Safety', deHint: 'Sicheres Netz, Sicherheitsplan, Kontakte', enHint: 'Safe network, safety plan, contacts' },
  { key: '/kalender', de: 'Kalender', en: 'Calendar', deHint: 'Termine und Übersicht', enHint: 'Appointments and overview' },
  { key: '/parkbox', de: 'Notizen (Parkbox, Wartezimmer, Fundus)', en: 'Notes (park box, waiting room, Fundus)', deHint: 'Zettel, Wartezimmer, Bilder & Texte merken', enHint: 'Slips, waiting room, keeping pictures & texts' },
  { key: '/inneres-wetter', de: 'Inneres Wetter', en: 'Inner weather', deHint: 'Check-in-Verlauf', enHint: 'Check-in history' },
  { key: '/einstellungen', de: 'Einstellungen', en: 'Settings', deHint: 'Diese Seite und ihre Unterseiten', enHint: 'This page and its sub-pages' },
];

export function SettingsPage() {
  const t = useT();
  const dayFx = useDayFlowTexts();
  const { settings, updateSettings } = useSettings();

  /** The daily check-in reminders as recurring events with an alarm, for the phone's own calendar. */
  async function exportDailyIcs() {
    const mode = (settings.gentleReminders ?? 'normal') as 'normal' | 'more';
    if (mode !== 'normal' && mode !== 'more') return;
    const lang = settings.language === 'en' ? 'en' : 'de';
    const slots = GENTLE_SCHEDULES[mode].map((s) => ({ hour: s.hour, minute: s.minute, title: `${GENTLE_HINTS[s.kind].variants[0][lang].title} · ${t.common.appName}` }));
    await deliverTextFile(buildDailyRemindersIcs(slots, t.common.appName), 'von-mir-aus-erinnerungen.ics', 'text/calendar', t.settings.gentleRemindersTitle);
  }
  const [createCompanionOpen, setCreateCompanionOpen] = useState(false);
  const [customReminders, setCustomReminders] = useState<CustomReminder[]>(() => customRemindersRepo.getAll());
  const [addingReminder, setAddingReminder] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement>(null);
  const [backupNote, setBackupNote] = useState('');
  const [lastBackup, setLastBackup] = useState<string | null>(() => lastBackupStore.get());
  const [feedbackCopied, setFeedbackCopied] = useState(false);
  const [quickFbOpen, setQuickFbOpen] = useState(false);
  const [startGuideOpen, setStartGuideOpen] = useState(false);
  const [hintsReset, setHintsReset] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // the settings are split into sub-pages: ?bereich=design|wesen|erinnerungen|sprache|sicherheit|daten|info (none = the overview)
  const section = searchParams.get('bereich');
  const show = (k: string) => section === k || section === 'alle'; // 'alle' = everything on one page (kept for old links)
  const en = settings.language === 'en';
  const SECTIONS: { id: string; emoji: string; title: string; sub: string }[] = [
    { id: 'design', emoji: '🎨', title: en ? 'Design' : 'Design', sub: en ? 'World, light/dark, colours, text size, motion, sounds' : 'Welt, hell/dunkel, Farben, Schrift, Bewegung, Töne' },
    { id: 'wesen', emoji: '🧸', title: en ? 'Companion' : 'Wesen', sub: en ? 'Your companion: name, look, behaviour' : 'Dein Begleiter: Name, Aussehen, Verhalten' },
    { id: 'erinnerungen', emoji: '🔔', title: en ? 'Reminders & day frame' : 'Erinnerungen & Tagesrahmen', sub: en ? 'Reminders, begin/close the day, hint cards' : 'Erinnerungen, Tag beginnen/abschließen, Hinweis-Karten' },
    { id: 'sprache', emoji: '🌐', title: en ? 'Language & scope' : 'Sprache & Umfang', sub: en ? 'Language, how much of the app is shown' : 'Sprache, wie viel von der App zu sehen ist' },
    { id: 'sicherheit', emoji: '🔒', title: en ? 'Security & lock' : 'Sicherheit & Sperre', sub: en ? 'PIN lock, hide-now button, emergency access on the lock screen' : 'PIN-Sperre, „Schnell weg“, Notfall-Zugang im gesperrten Modus' },
    { id: 'daten', emoji: '📦', title: en ? 'My data' : 'Meine Daten', sub: en ? 'Backup, export, privacy, start over' : 'Sicherung, Export, Datenschutz, neu anfangen' },
    { id: 'info', emoji: '💡', title: en ? 'Help & about' : 'Hilfe & Über', sub: en ? 'Help, guide, test version, feedback' : 'Hilfe, Anleitung, Test-Version, Rückmeldung' },
  ];
  const current = SECTIONS.find((x) => x.id === section);
  const [installOpen, setInstallOpen] = useState(false);
  const [testerInfoOpen, setTesterInfoOpen] = useState(false);
  const [newReminderLabel, setNewReminderLabel] = useState('');
  const [newReminderTime, setNewReminderTime] = useState('18:00');

  function addCustomReminder() {
    if (!newReminderLabel.trim()) return;
    const now = new Date().toISOString();
    customRemindersRepo.save({
      id: createId('reminder'),
      label: newReminderLabel.trim(),
      time: newReminderTime,
      enabled: true,
      createdAt: now,
    });
    setCustomReminders(customRemindersRepo.getAll());
    setNewReminderLabel('');
    setNewReminderTime('18:00');
    setAddingReminder(false);
  }

  function toggleCustomReminder(r: CustomReminder) {
    customRemindersRepo.save({ ...r, enabled: !r.enabled });
    setCustomReminders(customRemindersRepo.getAll());
  }

  function removeCustomReminder(id: string) {
    customRemindersRepo.remove(id);
    setCustomReminders(customRemindersRepo.getAll());
  }
  const [companionScale, setCompanionScaleState] = useState(() => getCompanionScale());
  const [editingBeing, setEditingBeing] = useState<LichtwesenConfig | null>(null);
  // animals: a new one is being set up (species id) or an existing one is changed
  const [setupSpecies, setSetupSpecies] = useState<string | null>(null);
  const [editingAnimal, setEditingAnimal] = useState<LichtwesenConfig | null>(null);
  const [allBeings, setAllBeings] = useState(() => getAllLichtwesen());

  // "Wesen wechseln" from the companion menu links straight here instead
  // of a generic Settings link — scrolls (and briefly highlights) the
  // companion section so the person doesn't have to hunt for it.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash !== '#begleiter-einstellungen' && hash !== '#wesen-auswahl') return;
    if (section !== 'wesen') { navigate(`/einstellungen?bereich=wesen${hash}`, { replace: true }); return; }
    // directly to the choice of companions (the grid), not just the start of the section
    const el = document.getElementById('wesen-auswahl') ?? document.getElementById('begleiter-einstellungen');
    window.setTimeout(() => el?.scrollIntoView({ behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'start' }), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);
  const [resetConfirming, setResetConfirming] = useState(false);
  const [createPaletteOpen, setCreatePaletteOpen] = useState(false);
  const [customPalettes, setCustomPalettes] = useState(() => customPalettesRepo.getAll());

  function handleDeletePalette(id: string, name: string) {
    if (!window.confirm(t.settings.confirmDeletePalette.replace('{name}', name))) return;
    deleteCustomPalette(id);
    setCustomPalettes(customPalettesRepo.getAll());
    if (settings.palette === id) updateSettings({ palette: BUILT_IN_PALETTE_IDS[0] });
    const nextPagePalettes = { ...settings.pagePalettes };
    let pagePalettesChanged = false;
    for (const key of Object.keys(nextPagePalettes)) {
      if (nextPagePalettes[key] === id) {
        delete nextPagePalettes[key];
        pagePalettesChanged = true;
      }
    }
    if (pagePalettesChanged) updateSettings({ pagePalettes: nextPagePalettes });
  }

  function confirmReset() {
    if (!resetConfirming) {
      setResetConfirming(true);
      return;
    }
    resetAllAppData();
    window.location.reload();
  }

  const renderBeingCell = (being: (typeof allBeings)[number]) => {
                  const selected = settings.selectedBrainId === being.id;
                  const isCustom = !!customLichtwesenRepo.getById(being.id);
                  return (
                    <div key={being.id} className="relative flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateSettings({ selectedBrainId: being.id })}
                        aria-pressed={selected}
                        className="flex flex-col items-center gap-1"
                      >
                        <span
                          className="rounded-full p-1"
                          style={{ border: selected ? `2px solid ${being.color}` : '2px solid transparent' }}
                        >
                          {being.animal && getAnimal(being.animal.species) ? (
                            <AnimalFigure animal={getAnimal(being.animal.species)!} look={lookOf(being)} age={1} size={36} inert />
                          ) : (
                            <svg viewBox="0 0 100 100" width="34" height="34" aria-hidden="true">
                              <circle cx="50" cy="52" r="30" fill={being.color} />
                              <circle cx="50" cy="52" r="17" fill="#fff" />
                              <LichtwesenEyes style={being.eyeStyle} color={being.color} blinking={false} />
                            </svg>
                          )}
                        </span>
                        <span className="text-[10px] text-[var(--color-text-muted)] truncate max-w-full" style={{ fontFamily: 'var(--font-companion)', fontWeight: 600 }}>
                          {being.name}
                        </span>
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => (being.animal ? setEditingAnimal(being) : setEditingBeing(being))}
                          aria-label={`${t.common.edit}: ${being.name}`}
                          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] flex items-center justify-center"
                        >
                          <Pencil size={9} className="text-[var(--color-text-muted)]" />
                        </button>
                      )}
                    </div>
                  );
                };

  return (
    <div className="animate-in">
      <TopBar onBack={current ? () => navigate('/einstellungen') : undefined} action={<HelpButton helpKey="einstellungen" />} />
      <div className="px-5 pb-6">
        <h1 className="text-[24px] mb-4" data-testid="settings-title">{current ? `${current.emoji} ${current.title}` : t.settings.title}</h1>
        {!current && section !== 'alle' && (
          <>
            <button type="button" onClick={() => setStartGuideOpen(true)} className="mb-4 w-full text-left rounded-[var(--radius-md)] px-4 py-3 border border-[var(--color-border-strong)] text-[14px] text-[var(--color-text)] bg-[var(--color-surface)]" data-testid="start-guide-open">
              🧭 {startGuideLabel(settings.language === 'en')}
            </button>
            <nav className="flex flex-col gap-2.5" aria-label={t.settings.title} data-testid="settings-menu">
              {SECTIONS.map((x) => (
                <Link key={x.id} to={`/einstellungen?bereich=${x.id}`} data-testid={`settings-open-${x.id}`} className="flex items-center gap-3 rounded-[var(--radius-lg)] px-4 py-3.5 bg-[var(--color-surface)] border border-[var(--color-border)]">
                  <span className="text-[24px] flex-shrink-0" aria-hidden="true">{x.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] text-[var(--color-text)] leading-snug">{x.title}</span>
                    <span className="block text-[12.5px] text-[var(--color-text-muted)] leading-snug" data-hint>{x.sub}</span>
                  </span>
                  <ChevronRight size={18} className="text-[var(--color-text-faint)] flex-shrink-0" />
                </Link>
              ))}
            </nav>
          </>
        )}
        {startGuideOpen && <StartGuideModal open onClose={() => setStartGuideOpen(false)} />}

        {show('sprache') && (
        <>
        {/* ================= Sprache ================= */}
        <SectionLabel>🌐 {t.settings.language}</SectionLabel>
        <Card className="mb-6 flex gap-2" padding="md">
          {(['de', 'en'] as SupportedLanguage[]).map((lang) => (
            <Chip
              key={lang}
              selected={settings.language === lang}
              onClick={() => updateSettings({ language: lang })}
              icon={<Globe size={14} />}
            >
              {lang === 'de' ? 'Deutsch' : 'English'}
            </Chip>
          ))}
        </Card>

        </>
        )}
        {show('design') && (
        <>
        {/* ================= Darstellung ================= */}
        <SectionLabel>🎨 {t.settings.appearance}</SectionLabel>
        <WorldPackPicker />
        <WorldPicker />
        <WesenColorPicker />
        <EffectPicker />
        <Card className="mb-3" padding="md">
          <p className="text-[13px] text-[var(--color-text-muted)] mb-2">{t.settings.theme}</p>
          <div className="flex flex-wrap gap-2">
            <Chip
              selected={settings.themeMode === 'light'}
              onClick={() => updateSettings({ themeMode: 'light' as ThemeMode })}
              icon={<Sun size={14} />}
            >
              {t.settings.themeLight}
            </Chip>
            <Chip
              selected={settings.themeMode === 'dark'}
              onClick={() => updateSettings({ themeMode: 'dark' as ThemeMode })}
              icon={<Moon size={14} />}
            >
              {t.settings.themeDark}
            </Chip>
            <Chip
              selected={settings.themeMode === 'system'}
              onClick={() => updateSettings({ themeMode: 'system' as ThemeMode })}
              icon={<Laptop size={14} />}
            >
              {t.settings.themeSystem}
            </Chip>
          </div>
        
          {/* Fotos aus dem Internet (picsum.photos): one switch, off = nothing leaves the device */}
          <label className="flex items-start gap-2.5 mt-4 cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={settings.onlineImages !== false} onChange={(e) => updateSettings({ onlineImages: e.target.checked })} />
            <span>
              <span className="block text-[13px] text-[var(--color-text)]">{t.settings.onlineImagesTitle}</span>
              <span className="block text-[11.5px] text-[var(--color-text-faint)] leading-relaxed">{t.settings.onlineImagesHint}</span>
            </span>
          </label>
        </Card>

        <Card className="mb-3" padding="md">
          <p className="text-[13px] text-[var(--color-text-muted)] mb-2">{t.settings.palette}</p>
          <div className="flex gap-3 flex-wrap">
            {PALETTES.map((p) => (
              <button
                key={p}
                onClick={() => updateSettings({ palette: p })}
                aria-label={t.settings.palettes[p]}
                aria-pressed={settings.palette === p}
                className="flex flex-col items-center gap-1.5"
              >
                <span
                  className="w-9 h-9 rounded-full border-2 transition-transform"
                  style={{
                    background: PALETTE_SWATCH[p],
                    borderColor: settings.palette === p ? 'var(--color-text)' : 'transparent',
                    transform: settings.palette === p ? 'scale(1.08)' : 'scale(1)',
                  }}
                />
                <span className="text-[11px] text-[var(--color-text-muted)]">
                  {t.settings.palettes[p]}
                </span>
              </button>
            ))}
            {customPalettes.map((cp) => (
              <div key={cp.id} className="relative flex flex-col items-center gap-1.5">
                <button
                  onClick={() => updateSettings({ palette: cp.id })}
                  aria-label={cp.name}
                  aria-pressed={settings.palette === cp.id}
                  className="flex flex-col items-center gap-1.5"
                >
                  <span
                    className="w-9 h-9 rounded-full border-2 transition-transform"
                    style={{
                      background: cp.primary,
                      borderColor: settings.palette === cp.id ? 'var(--color-text)' : 'transparent',
                      transform: settings.palette === cp.id ? 'scale(1.08)' : 'scale(1)',
                    }}
                  />
                  <span className="text-[11px] text-[var(--color-text-muted)] max-w-[48px] truncate">{cp.name}</span>
                </button>
                <button
                  onClick={() => handleDeletePalette(cp.id, cp.name)}
                  aria-label={`${t.common.delete}: ${cp.name}`}
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--color-danger)] text-white flex items-center justify-center text-[9px] leading-none"
                >
                  ×
                </button>
              </div>
            ))}
            <button onClick={() => setCreatePaletteOpen(true)} className="flex flex-col items-center gap-1.5">
              <span className="w-9 h-9 rounded-full border-2 border-dashed border-[var(--color-border-strong)] flex items-center justify-center text-[var(--color-text-faint)]">
                <Plus size={16} />
              </span>
              <span className="text-[11px] text-[var(--color-text-muted)]">{t.settings.newPalette}</span>
            </button>
          </div>
        </Card>

        <Card className="mb-3" padding="md">
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{t.settings.pagePalettesHint}</p>
          <div className="flex flex-col gap-4">
            {SECTION_KEYS.map((sec) => {
              const key = sec.key;
              const current = settings.pagePalettes?.[key];
              const en = settings.language === 'en';
              return (
                <div key={key}>
                  <p className="text-[13px] text-[var(--color-text)]">{en ? sec.en : sec.de}</p>
                  <p className="text-[11.5px] text-[var(--color-text-faint)] mb-2">{en ? sec.enHint : sec.deHint}</p>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      onClick={() =>
                        updateSettings({
                          pagePalettes: { ...settings.pagePalettes, [key]: undefined },
                        })
                      }
                      aria-pressed={!current}
                      className="flex flex-col items-center gap-1"
                    >
                      <span
                        className="w-7 h-7 rounded-full border-2 flex items-center justify-center text-[9px] text-[var(--color-text-faint)]"
                        style={{ borderColor: !current ? 'var(--color-text)' : 'var(--color-border)' }}
                      >
                        —
                      </span>
                    </button>
                    {PALETTES.map((p) => (
                      <button
                        key={p}
                        onClick={() =>
                          updateSettings({
                            pagePalettes: { ...settings.pagePalettes, [key]: p },
                          })
                        }
                        aria-label={t.settings.palettes[p]}
                        aria-pressed={current === p}
                        className="flex flex-col items-center gap-1"
                      >
                        <span
                          className="w-7 h-7 rounded-full border-2"
                          style={{
                            background: PALETTE_SWATCH[p],
                            borderColor: current === p ? 'var(--color-text)' : 'transparent',
                          }}
                        />
                      </button>
                    ))}
                    {customPalettes.map((cp) => (
                      <button
                        key={cp.id}
                        onClick={() =>
                          updateSettings({
                            pagePalettes: { ...settings.pagePalettes, [key]: cp.id },
                          })
                        }
                        aria-label={cp.name}
                        aria-pressed={current === cp.id}
                        className="flex flex-col items-center gap-1"
                      >
                        <span
                          className="w-7 h-7 rounded-full border-2"
                          style={{
                            background: cp.primary,
                            borderColor: current === cp.id ? 'var(--color-text)' : 'transparent',
                          }}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="mb-6" padding="md">
          <ToggleRow
            label={t.settings.reduceMotion}
            checked={settings.reduceMotion}
            onChange={(v) => updateSettings({ reduceMotion: v })}
          />
          <div className="mt-3 pt-3 border-t border-[var(--color-border)]">
            <ToggleRow
              label={t.settings.minimalHints}
              checked={!!settings.minimalHints}
              onChange={(v) => updateSettings({ minimalHints: v })}
            />
            <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{t.settings.minimalHintsHint}</p>
          </div>
        </Card>

        <Card className="mb-6" padding="md" data-testid="home-shelf-card">
          <ToggleRow
            label={settings.language === 'en' ? 'Quick access beside the companion' : 'Schnellzugriff neben dem Wesen'}
            checked={settings.homeShelf !== false}
            onChange={(v) => updateSettings({ homeShelf: v })}
          />
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{settings.language === 'en' ? 'Four quiet symbols on the home page: calendar, park box, medication log, favourites.' : 'Vier leise Symbole auf der Startseite: Kalender, Parkbox, Medi-Log, Favoriten.'}</p>
        </Card>

        {/* Feinschliff F9 + F3: Textgröße und Zoom */}
        <Card className="mb-6" padding="md" data-testid="text-size-card">
          <p className="text-[14px] font-medium text-[var(--color-text)] mb-2">{settings.language === 'en' ? 'Text size' : 'Textgröße'}</p>
          <div className="flex gap-2 flex-wrap" role="radiogroup" aria-label={settings.language === 'en' ? 'Text size' : 'Textgröße'}>
            {([['normal', settings.language === 'en' ? 'Normal' : 'Normal'], ['large', settings.language === 'en' ? 'Large' : 'Groß'], ['xlarge', settings.language === 'en' ? 'Very large' : 'Sehr groß']] as const).map(([id, lab]) => {
              const on = (settings.textSize ?? 'normal') === id;
              return (
                <button key={id} type="button" role="radio" aria-checked={on} data-testid={`text-size-${id}`}
                  onClick={() => updateSettings({ textSize: id })}
                  className="px-4 min-h-[44px] rounded-full text-[14px]"
                  style={{ background: on ? 'var(--color-primary)' : 'var(--color-surface-muted)', color: on ? 'var(--color-surface)' : 'var(--color-text)' }}>
                  {lab}
                </button>
              );
            })}
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--color-border)]" data-testid="allow-zoom-row">
            <ToggleRow
              label={settings.language === 'en' ? 'Allow pinch-to-zoom' : 'Zoomen mit zwei Fingern erlauben'}
              checked={!!settings.allowZoom}
              onChange={(v) => updateSettings({ allowZoom: v })}
            />
            <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{settings.language === 'en' ? 'Off by default so the view stays steady while scrolling. Switch on if you want to zoom into details.' : 'Standardmäßig aus, damit die Ansicht beim Scrollen ruhig bleibt. Schalte es an, wenn du in Details hineinzoomen willst.'}</p>
          </div>
        </Card>

        <Card className="mb-6" padding="md">
          <ToggleRow
            label={t.settings.hapticsEnabled}
            checked={settings.hapticsEnabled}
            onChange={(v) => updateSettings({ hapticsEnabled: v })}
          />
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{t.settings.hapticsHint}</p>
        </Card>

        <Card className="mb-6" padding="md">
          <ToggleRow
            label={t.settings.soundsEnabled}
            checked={settings.soundsEnabled}
            onChange={(v) => updateSettings({ soundsEnabled: v })}
          />
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{t.settings.soundsHint}</p>
          {getAnyLichtwesen(settings.selectedBrainId).animal && (
            <p className="text-[12px] text-[var(--color-text-faint)] mt-3 pt-3 border-t border-[var(--color-border)] leading-relaxed" data-testid="animal-silent-note">
              {settings.language === 'en' ? 'Your animal companion makes no sounds at all – pets are completely silent.' : 'Dein Haustier-Begleiter macht gar keine Geräusche – Haustiere sind ganz ohne Ton.'}
            </p>
          )}
        </Card>

        </>
        )}
        {show('sprache') && (
        <>
        {/* ================= Mein Wesen ================= */}
        {/* ================= Umfang & Schutz ================= */}
        <SectionLabel>📐 {settings.language === 'en' ? 'Scope' : 'Umfang'}</SectionLabel>
        <Card padding="md" className="mb-3" data-testid="scope-card">
          <p className="text-[14px] font-medium text-[var(--color-text)] mb-0.5">{settings.language === 'en' ? 'How much of the app is shown' : 'Wie viel von der App zu sehen ist'}</p>
          <p className="text-[12.5px] text-[var(--color-text-faint)] leading-relaxed mb-3" data-hint>{settings.language === 'en' ? 'Start small and show more whenever you like.' : 'Fang klein an und zeig später mehr, wann immer du magst.'}</p>
          <ScopePicker simple={!!settings.simple} onChange={(sc) => updateSettings({ scope: sc, scopeChosen: true })} onSimple={(v) => updateSettings({ simple: v })} />
        </Card>
        </>
        )}
        {show('sicherheit') && (
        <>
        <SectionLabel>🔒 {settings.language === 'en' ? 'Security & lock' : 'Sicherheit & Sperre'}</SectionLabel>
        <AppLockCard />
        </>
        )}
        {show('wesen') && (
        <>
        <div id="begleiter-einstellungen" />
        <SectionLabel>🧸 {t.settings.brain}</SectionLabel>
        <Card className="mb-6" padding="md">
          <label className="flex flex-col gap-1.5 mb-3 pb-3 border-b border-[var(--color-border)]">
            <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.settings.yourName}</span>
            <input
              className="input"
              value={settings.userName ?? ''}
              onChange={(e) => updateSettings({ userName: e.target.value.trim() || undefined })}
              placeholder={t.companion.askNamePlaceholder}
              maxLength={30}
            />
            <span className="text-[11px] text-[var(--color-text-faint)]">{t.settings.yourNameHint}</span>
          </label>
          <ToggleRow
            icon={<Sparkles size={16} />}
            label={t.settings.brainEnabled}
            checked={settings.brainEnabled}
            onChange={(v) => updateSettings({ brainEnabled: v })}
          />
          <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed mt-1.5 mb-1">{t.companionAbout.sleepInlineReassurance}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed mb-1" data-testid="wesen-begleiter-note">
            {settings.language === 'en'
              ? 'Being and companion do exactly the same – if you prefer animals, choose one below instead of a being. You can switch the companion off completely (toggle above).'
              : 'Wesen und Begleiter machen genau dasselbe – wer lieber Tiere mag, wählt unten ein Tier statt eines Wesens. Den Begleiter kannst du ganz ausschalten (Schalter oben).'}
          </p>
          {settings.brainEnabled && (
            <div className="pt-3 mt-1 border-t border-[var(--color-border)]">
              <ToggleRow
                icon={<Sparkles size={16} />}
                label={t.settings.resourceNudge}
                checked={settings.resourceNudgeEnabled !== false}
                onChange={(v) => updateSettings({ resourceNudgeEnabled: v })}
              />
              <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed mt-1.5 mb-1.5">{t.settings.resourceNudgeHint}</p>
              <div className="flex items-center gap-2 mb-3">
                <WesenInfoButton info={INFO_NUDGE} className="w-8 h-8 rounded-full border border-[var(--color-border-strong)] flex items-center justify-center text-[var(--color-text-muted)]" />
                <span className="text-[12px] text-[var(--color-text-muted)]">{settings.language === 'en' ? 'Professional background (psychology, occupational therapy, neurobiology)' : 'Fachlicher Hintergrund (Psychologie, Ergotherapie, Neurobiologie)'}</span>
              </div>
              <ToggleRow
                icon={<Sparkles size={16} />}
                label={t.settings.schmuggelPopup}
                checked={settings.schmuggelPopupEnabled !== false}
                onChange={(v) => updateSettings({ schmuggelPopupEnabled: v })}
              />
              <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed mt-1.5 mb-1.5">{t.settings.schmuggelPopupHint}</p>
              {settings.schmuggelPopupEnabled !== false && (
                <div className="mb-2" data-testid="schmuggel-perday">
                  <p className="text-[12.5px] text-[var(--color-text-muted)] mb-1.5">{settings.language === 'en' ? 'How often a day should your companion offer it?' : 'Wie oft am Tag soll dein Wesen es anbieten?'}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20].map((n) => {
                      const on = (settings.schmuggelPerDay ?? 3) === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => updateSettings({ schmuggelPerDay: n })}
                          aria-pressed={on}
                          data-testid={`schmuggel-perday-${n}`}
                          className={`min-w-[40px] px-2.5 py-1.5 rounded-full text-[13px] border ${on ? 'text-white border-transparent' : 'text-[var(--color-text-muted)] border-[var(--color-border-strong)]'}`}
                          style={on ? { background: 'var(--color-primary)' } : undefined}
                        >
                          {n}×
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11.5px] text-[var(--color-text-faint)] mt-1.5">{settings.language === 'en' ? 'Spread over the day between 9 am and 8 pm, only while the app is open – “Not now” is always enough.' : 'Verteilt über den Tag zwischen 9 und 20 Uhr, nur wenn die App offen ist – „Gerade nicht“ reicht immer.'}</p>
                </div>
              )}
              <div className="flex items-center gap-2 mb-3">
                <WesenInfoButton info={INFO_SCHMUGGEL} className="w-8 h-8 rounded-full border border-[var(--color-border-strong)] flex items-center justify-center text-[var(--color-text-muted)]" />
                <span className="text-[12px] text-[var(--color-text-muted)]">{settings.language === 'en' ? 'Professional background (psychology, occupational therapy, neurobiology)' : 'Fachlicher Hintergrund (Psychologie, Ergotherapie, Neurobiologie)'}</span>
              </div>
              <div className="flex items-center justify-between gap-3 mb-3 pb-3 border-b border-[var(--color-border)]" data-testid="settings-away-row">
                <p className="text-[13px] text-[var(--color-text-muted)]">{settings.companionAway ? (settings.language === 'en' ? 'Your companion is out and about.' : 'Dein Wesen ist gerade unterwegs.') : (settings.language === 'en' ? 'Send your companion away for a while – it hops off happily.' : 'Schick dein Wesen für eine Weile weg – es hüpft fröhlich davon.')}</p>
                <button
                  type="button"
                  onClick={() => updateSettings({ companionAway: !settings.companionAway })}
                  className="flex-shrink-0 px-3.5 py-2 rounded-full text-[13px] border border-[var(--color-primary)] text-[var(--color-primary)] hit44"
                  data-testid="settings-away-toggle"
                >
                  {settings.companionAway ? (settings.language === 'en' ? 'Call back' : 'Herbeirufen') : (settings.language === 'en' ? 'Send away' : 'Wegschicken')}
                </button>
              </div>
              <div id="wesen-auswahl" className="flex items-center justify-between mb-3 scroll-mt-4">
                <p className="text-[13px] text-[var(--color-text-muted)]">{t.companion.changeCompanion}</p>
                <button
                  onClick={() => setCreateCompanionOpen(true)}
                  className="flex items-center gap-1 text-[12px] text-[var(--color-primary)] hit44"
                >
                  <Plus size={13} /> {t.companion.createOwn}
                </button>
              </div>
              <div className="grid grid-cols-5 gap-3" data-testid="wesen-grid">
                {allBeings.filter((b) => !b.animal).map((being) => renderBeingCell(being))}
              </div>

              <div className="pt-3 mt-3 border-t border-[var(--color-border)]" data-testid="animal-section">
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-1">{settings.language === 'en' ? 'Animal companions' : 'Begleittiere'}</p>
                <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed mb-3">
                  {settings.language === 'en'
                    ? 'Tap an animal to set it up – name, colours, little extras. It moves in as a baby and grows with the days you use the app.'
                    : 'Tippe ein Tier an, um es einzurichten – Name, Farben, kleine Extras. Es zieht als Baby ein und wächst mit den Tagen, an denen du die App nutzt.'}
                </p>
                <p className="text-[12px] text-[var(--color-text-muted)] leading-relaxed mb-3" data-testid="animal-silent-info">
                  {settings.language === 'en' ? 'Animal companions are completely silent – they make no sounds at all.' : 'Haustier-Begleiter sind ganz ohne Geräusche – sie machen gar keinen Ton.'}
                </p>
                {allBeings.some((b) => b.animal) && (
                  <div className="mb-4" data-testid="my-animals">
                    <p className="text-[12px] font-medium text-[var(--color-text-muted)] mb-2">{settings.language === 'en' ? 'My animals' : 'Meine Tiere'}</p>
                    <div className="grid grid-cols-5 gap-3">
                      {allBeings.filter((b) => b.animal).map((being) => renderBeingCell(being))}
                    </div>
                  </div>
                )}
                <p className="text-[12px] font-medium text-[var(--color-text-muted)] mb-2">{settings.language === 'en' ? 'Set up a new animal' : 'Neues Tier einrichten'}</p>
                <AnimalPicker en={settings.language === 'en'} onPick={(a) => setSetupSpecies(a.id)} />
                <GrowthSetting />
              </div>

              <div className="pt-3 mt-3 border-t border-[var(--color-border)]">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[13px] text-[var(--color-text-muted)]">{t.companion.sizeLabel}</p>
                  <span className="text-[12px] text-[var(--color-text-faint)]">{Math.round(companionScale * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={COMPANION_SCALE_MIN}
                  max={COMPANION_SCALE_MAX}
                  step={0.05}
                  value={companionScale}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setCompanionScaleState(next);
                    setCompanionScale(next);
                    window.dispatchEvent(new Event('companion-scale-change'));
                  }}
                  className="w-full"
                  aria-label={t.companion.sizeLabel}
                />
              </div>
            </div>
          )}
          <Link
            to="/einstellungen/wesen-inhalte"
            className="flex items-center gap-1 text-[13px] text-[var(--color-primary)] mt-3 hit44"
          >
            <MessageSquareText size={13} /> {t.companionContent.settingsLinkCta}
          </Link>
          <Link
            to="/einstellungen/wesen-info"
            className="flex items-center gap-1 text-[13px] text-[var(--color-primary)] mt-2 hit44"
          >
            <Info size={13} /> {t.companionAbout.settingsLinkCta}
          </Link>
        </Card>

        </>
        )}
        {show('erinnerungen') && (
        <>
        <SectionLabel>🌅 {settings.language === 'en' ? 'Begin and close the day' : 'Tag beginnen & abschließen'}</SectionLabel>
        <Card className="mb-6" padding="md" data-testid="settings-dayflow">
          <p className="text-[14px] font-medium text-[var(--color-text)] mb-1">{dayFx.settingsTitle}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3" data-hint>{dayFx.settingsHint}</p>
          <ToggleRow label={dayFx.settingsStartOn} checked={settings.dayStartEnabled !== false} onChange={(v) => updateSettings({ dayStartEnabled: v })} />
          {settings.dayStartEnabled !== false && (
            <label className="flex items-center gap-2 mt-2 mb-3 text-[13px] text-[var(--color-text-muted)]">
              {dayFx.settingsStartTime}
              <input type="time" className="input" style={{ width: 120 }} value={settings.dayStartTime ?? '05:00'} onChange={(e) => e.target.value && updateSettings({ dayStartTime: e.target.value })} data-testid="settings-day-start-time" />
            </label>
          )}
          <div className="mt-3 pt-3 border-t border-[var(--color-border)]">
            <ToggleRow label={dayFx.settingsEndOn} checked={settings.dayEndEnabled !== false} onChange={(v) => updateSettings({ dayEndEnabled: v })} />
            {settings.dayEndEnabled !== false && (
              <label className="flex items-center gap-2 mt-2 text-[13px] text-[var(--color-text-muted)]">
                {dayFx.settingsEndTime}
                <input type="time" className="input" style={{ width: 120 }} value={settings.dayEndTime ?? '19:00'} onChange={(e) => e.target.value && updateSettings({ dayEndTime: e.target.value })} data-testid="settings-day-end-time" />
              </label>
            )}
          </div>
          <DayOptionPicker phase="start" />
          <DayOptionPicker phase="end" />
        </Card>

        <SectionLabel>💬 {settings.language === 'en' ? 'Hint cards' : 'Hinweis-Karten'}</SectionLabel>
        <Card className="mb-6" padding="md" data-testid="settings-hintcards">
          <ToggleRow
            label={settings.language === 'en' ? 'Show gentle hint cards' : 'Sanfte Hinweis-Karten anzeigen'}
            checked={settings.hintCards !== false}
            onChange={(v) => updateSettings({ hintCards: v })}
          />
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5 leading-relaxed">{settings.language === 'en' ? 'After a function ends, and now and then on the start page, a small card shows what it is good for and how it connects to other parts.' : 'Nach dem Ende einer Funktion und ab und zu auf der Startseite zeigt eine kleine Karte, wofür sie gut ist und womit sie verbunden ist.'}</p>
          <div className="mt-3">
            <ToggleRow
              label={settings.language === 'en' ? 'Show each hint only the first time' : 'Jede Hinweis-Karte nur beim ersten Mal'}
              checked={settings.hintsOnce !== false}
              onChange={(v) => updateSettings({ hintsOnce: v })}
            />
            <p className="text-[12px] text-[var(--color-text-faint)] mt-1 leading-relaxed">{settings.language === 'en' ? 'On: every card shows once and then rests – less text. Off: cards may come back after a pause.' : 'An: jede Karte zeigt sich einmal und ruht dann – weniger Text. Aus: Karten dürfen nach einer Pause wiederkommen.'}</p>
          </div>
          <button type="button" onClick={() => { resetHints(); setHintsReset(true); }} className="mt-3 text-[13px] text-[var(--color-primary)] underline underline-offset-2 py-1" data-testid="hintcards-reset">
            {settings.language === 'en' ? 'Bring back all hidden hints' : 'Alle ausgeblendeten Hinweise wieder anzeigen'}
          </button>
          {hintsReset && <p className="text-[12px] text-[var(--color-text-muted)] mt-1" data-testid="hintcards-reset-done">✓ {settings.language === 'en' ? 'Done – they may show up again.' : 'Erledigt – sie dürfen wieder auftauchen.'}</p>}
        </Card>

        {/* ================= Erinnerungen ================= */}
        <SectionLabel>🔔 {t.settings.reminders}</SectionLabel>
        <p className="text-[12.5px] text-[var(--color-text-muted)] leading-relaxed mb-3">{t.settings.remindersIntro}</p>
        <Card className="mb-6" padding="md">
          <p className="text-[14px] text-[var(--color-text)] mb-1">{t.settings.reminderTimeLabel}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{t.settings.remindersHint}</p>
          <div className="flex flex-col gap-2">
            {(settings.weatherReminderTimes ?? (settings.weatherReminderTime ? [settings.weatherReminderTime] : ['09:00'])).map((time, i) => {
              const times = settings.weatherReminderTimes ?? (settings.weatherReminderTime ? [settings.weatherReminderTime] : ['09:00']);
              return (
                <div key={i} className="flex items-center justify-between py-2 border-t border-[var(--color-border)] pt-3 first:border-t-0 first:pt-0">
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => {
                      const next = [...times];
                      next[i] = e.target.value;
                      updateSettings({ weatherReminderTimes: next, weatherReminderTime: undefined });
                    }}
                    className="input"
                    style={{ width: 110 }}
                  />
                  {times.length > 1 && (
                    <button
                      onClick={() => updateSettings({ weatherReminderTimes: times.filter((_, idx) => idx !== i), weatherReminderTime: undefined })}
                      className="text-[13px] text-[var(--color-text-faint)] px-2"
                      aria-label={t.settings.reminderRemoveCta}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <button
            onClick={() => {
              const times = settings.weatherReminderTimes ?? (settings.weatherReminderTime ? [settings.weatherReminderTime] : ['09:00']);
              updateSettings({ weatherReminderTimes: [...times, '15:00'], weatherReminderTime: undefined });
            }}
            className="text-[13px] text-[var(--color-primary)] mt-3"
          >
            + {t.settings.reminderAddCta}
          </button>
        </Card>

        <Card className="mb-6" padding="md">
          <p className="text-[14px] text-[var(--color-text)] mb-1">{t.settings.hintModeTitle}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{t.settings.hintModeHint}</p>
          <div className="flex flex-wrap gap-2">
            {(() => {
              const flags = hintFlags(settings.hintMode);
              const chip = (active: boolean) => (active ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: 'var(--color-surface)' } : { borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' });
              const choose = (sound: boolean, vibration: boolean) => {
                const mode = hintModeFrom(sound, vibration);
                updateSettings({ hintMode: mode });
                notifyHint(mode);
              };
              return (
                <>
                  <button onClick={() => updateSettings({ hintMode: 'still' })} aria-pressed={!flags.sound && !flags.vibration} className="rounded-full px-4 py-2 text-[13px] border hit44" style={chip(!flags.sound && !flags.vibration)}>
                    {t.settings.hintModeStill}
                  </button>
                  <button onClick={() => choose(!flags.sound, flags.vibration)} aria-pressed={flags.sound} className="rounded-full px-4 py-2 text-[13px] border hit44" style={chip(flags.sound)} data-testid="hint-sound">
                    {t.settings.hintModeSound}
                  </button>
                  <button disabled={!vibrationSupported()} onClick={() => choose(flags.sound, !flags.vibration)} aria-pressed={flags.vibration} className="rounded-full px-4 py-2 text-[13px] border disabled:opacity-40 hit44" style={chip(flags.vibration)} data-testid="hint-vibration">
                    {t.settings.hintModeVibration}
                  </button>
                </>
              );
            })()}
          </div>
          {!vibrationSupported() && <p className="text-[11.5px] text-[var(--color-text-faint)] mt-2">{t.settings.hintModeNoVibration}</p>}
        </Card>

        <Card className="mb-6" padding="md">
          <p className="text-[14px] text-[var(--color-text)] mb-1">{t.settings.reviewTimeTitle}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{t.settings.reviewTimeHint}</p>
          <label className="flex items-center gap-3">
            <span className="text-[13px] text-[var(--color-text-muted)]">{t.settings.reviewTimeLabel}</span>
            <input type="time" className="input" style={{ width: 'auto' }} value={settings.reviewTime ?? '20:00'} onChange={(e) => e.target.value && updateSettings({ reviewTime: e.target.value })} />
          </label>
          <label className="flex items-start gap-2.5 mt-4 cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={settings.reviewBodyHint !== false} onChange={(e) => updateSettings({ reviewBodyHint: e.target.checked })} />
            <span>
              <span className="block text-[13px] text-[var(--color-text)]">{t.reviewMail.softHintSetting}</span>
              <span className="block text-[11.5px] text-[var(--color-text-faint)]">{t.reviewMail.softHintSettingHint}</span>
            </span>
          </label>
        </Card>

        <Card className="mb-6" padding="md">
          <p className="text-[14px] text-[var(--color-text)] mb-1">{t.settings.gentleRemindersTitle}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{t.settings.gentleRemindersHint}</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['off', t.settings.gentleRemindersOff],
                ['normal', t.settings.gentleRemindersNormal],
                ['more', t.settings.gentleRemindersMore],
              ] as const
            ).map(([key, label]) => {
              const active = (settings.gentleReminders ?? 'normal') === key;
              return (
                <button
                  key={key}
                  onClick={() => updateSettings({ gentleReminders: key })}
                  aria-pressed={active}
                  className="rounded-full px-4 py-2 text-[13px] border hit44"
                  style={active ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: 'var(--color-surface)' } : { borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {(settings.gentleReminders ?? 'normal') !== 'off' && (
            <div className="mt-4">
              <button onClick={exportDailyIcs} className="flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] hit44">
                <CalendarPlus size={14} /> {t.settings.icsRemindersButton}
              </button>
              <p className="text-[11.5px] leading-relaxed text-[var(--color-text-faint)] mt-1.5">{t.calendar.icsNotice}</p>
            </div>
          )}
        </Card>

        <Card className="mb-6" padding="md">
          <p className="text-[14px] text-[var(--color-text)] mb-1">{t.settings.customRemindersTitle}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{t.settings.customRemindersHint}</p>
          {customReminders.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-2 border-t border-[var(--color-border)]">
              <Bell size={15} className="text-[var(--color-text-faint)] flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[14px] text-[var(--color-text)] truncate">{r.label}</p>
                <p className="text-[12px] text-[var(--color-text-faint)]">{r.time}</p>
              </div>
              <input
                type="checkbox"
                checked={r.enabled}
                onChange={() => toggleCustomReminder(r)}
                className="w-5 h-5 accent-[var(--color-primary)] flex-shrink-0"
                aria-label={r.label}
              />
              <button onClick={() => removeCustomReminder(r.id)} aria-label={t.common.delete} className="p-1 text-[var(--color-danger)] flex-shrink-0 hit44">
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {addingReminder ? (
            <div className="flex flex-col gap-2 pt-3 border-t border-[var(--color-border)] mt-1">
              <input
                autoFocus
                className="input"
                placeholder={t.settings.customReminderLabelPlaceholder}
                value={newReminderLabel}
                onChange={(e) => setNewReminderLabel(e.target.value)}
              />
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={newReminderTime}
                  onChange={(e) => setNewReminderTime(e.target.value)}
                  className="input"
                  style={{ width: 110 }}
                />
                <button onClick={addCustomReminder} className="flex-1 py-2 rounded-[var(--radius-md)] text-[14px] bg-[var(--color-primary)] text-[var(--color-surface)] hit44">
                  {t.common.save}
                </button>
                <button onClick={() => setAddingReminder(false)} className="px-3 py-2 text-[13px] text-[var(--color-text-faint)]">
                  {t.common.cancel}
                </button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAddingReminder(true)} className="flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] pt-3 border-t border-[var(--color-border)] mt-1 w-full hit44">
              <Plus size={14} /> {t.settings.addCustomReminderCta}
            </button>
          )}
        </Card>

        </>
        )}
        {show('info') && (
        <>
        {/* ================= Test-Version: Installieren & Rückmeldung ================= */}
        <SectionLabel>🧪 {settings.language === 'en' ? 'Test version' : 'Test-Version'}</SectionLabel>
        <TestPhaseNote className="mb-3 !text-left" />
        <Card padding="md" className="mb-3" data-testid="test-card">
          <div className="mb-3">
            <TesterThanks compact />
          </div>
          <div className="mb-3">
            <button type="button" onClick={() => setTesterInfoOpen((v) => !v)} aria-expanded={testerInfoOpen} data-testid="tester-info-toggle" className="text-[13.5px] text-[var(--color-primary)] underline underline-offset-2">
              {testerInfoOpen ? (settings.language === 'en' ? 'Hide “Good to know”' : '„Gut zu wissen“ ausblenden') : (settings.language === 'en' ? 'Show “Good to know” (install, updates, data)' : '„Gut zu wissen“ anzeigen (Installation, Updates, Daten)')}
            </button>
            {testerInfoOpen && <div className="mt-3"><TesterInfoContent /></div>}
          </div>
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">
            {settings.language === 'en' ? 'Version' : 'Version'}: {buildDate()}
          </p>
          {!isStandalone() && (
            <p className="text-[13px] text-[var(--color-text)] leading-relaxed mt-2" data-testid="install-hint">
              {settings.language === 'en'
                ? isIos()
                  ? 'Tip: tap the share symbol in Safari → "Add to Home Screen". Then the app opens like a normal app, and your data is kept more reliably. Without this, iPhones may clear data of rarely used websites.'
                  : 'Tip: install the app via the browser menu ("Install app" / "Add to home screen"). Then it opens like a normal app and your data is kept more reliably.'
                : isIos()
                  ? 'Tipp: Tippe in Safari auf das Teilen-Symbol → „Zum Home-Bildschirm“. Dann öffnet sich die App wie eine normale App und deine Daten bleiben verlässlicher erhalten. Ohne das löscht das iPhone manchmal Daten von selten genutzten Webseiten.'
                  : 'Tipp: Installiere die App über das Browser-Menü („App installieren“ / „Zum Startbildschirm hinzufügen“). Dann öffnet sie sich wie eine normale App und deine Daten bleiben verlässlicher erhalten.'}
            </p>
          )}
          {!isStandalone() && (
            <div className="mt-2">
              <button type="button" onClick={() => setInstallOpen((v) => !v)} className="text-[13px] text-[var(--color-primary)] underline underline-offset-2" data-testid="install-toggle">
                {settings.language === 'en' ? (installOpen ? 'Hide install guide' : 'Show install guide (iPhone, Android, computer)') : installOpen ? 'Installationsanleitung ausblenden' : 'Installationsanleitung zeigen (iPhone, Android, Computer)'}
              </button>
              {installOpen && <div className="mt-3"><InstallGuide /></div>}
            </div>
          )}
          <button type="button" className="mt-3 mr-2 py-2.5 px-4 rounded-[var(--radius-md)] text-[14px] border border-[var(--color-border-strong)] text-[var(--color-text)] hit44" onClick={() => setQuickFbOpen(true)} data-testid="quick-feedback-open">
            💬 {settings.language === 'en' ? 'Quick note to Boycie (one tap)' : 'Kurz was an Boycie melden (ein Tipp)'}
          </button>
          {quickFbOpen && <QuickFeedbackSheet open onClose={() => setQuickFbOpen(false)} />}
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed mt-2">
            {settings.language === 'en'
              ? 'Prefer to write a message instead? This button prepares a short template (version and device type only, nothing personal). On a phone you can send it straight on; otherwise it is copied.'
              : 'Lieber eine Nachricht schreiben? Der Knopf bereitet eine kurze Vorlage vor (nur Version und Gerätetyp, nichts Persönliches). Auf dem Handy kannst du sie direkt weiterschicken, sonst wird sie kopiert.'}
          </p>
          <button
            type="button"
            className="mt-3 py-2.5 px-4 rounded-[var(--radius-md)] text-[14px] bg-[var(--color-primary)] text-[var(--color-surface)] hit44"
            data-testid="feedback-copy"
            onClick={async () => {
              const text = feedbackTemplate(settings.language === 'en');
              // on phones: straight into the share sheet (WhatsApp, Signal, Mail …)
              if (typeof navigator.share === 'function') {
                try {
                  await navigator.share({ title: settings.language === 'en' ? 'Feedback' : 'Rückmeldung', text });
                  return;
                } catch (err) {
                  if ((err as Error)?.name === 'AbortError') return;
                }
              }
              try {
                await navigator.clipboard.writeText(text);
                setFeedbackCopied(true);
                setTimeout(() => setFeedbackCopied(false), 3000);
              } catch {
                window.prompt(settings.language === 'en' ? 'Copy this text:' : 'Diesen Text kopieren:', text);
              }
            }}
          >
            {feedbackCopied ? (settings.language === 'en' ? 'Copied ✓' : 'Kopiert ✓') : settings.language === 'en' ? 'Send message template' : 'Nachrichten-Vorlage senden'}
          </button>
        </Card>

        {/* ================= Hilfe & Anleitung ================= */}
        <SectionLabel>💡 {t.settings.about}</SectionLabel>
        <Card padding="md" className="mb-3">
          <button
            onClick={() => updateSettings({ introSeen: false })}
            className="flex items-center gap-2.5 text-[14px] text-[var(--color-text)] w-full"
          >
            <PlayCircle size={17} className="text-[var(--color-primary)]" />
            {t.settings.showIntroAgain}
          </button>
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{t.settings.showIntroAgainHint}</p>
          <button
            onClick={() => {
              const i = tourIndexStore.get() ?? 0;
              if (i < CORE_COUNT || i >= TOUR_STOPS.length) tourIndexStore.set(CORE_COUNT);
              tourExtrasModeStore.set('try');
              tourStyleStore.set('interactive');
              updateSettings({ tourActive: true });
            }}
            className="flex items-center gap-2.5 text-[14px] text-[var(--color-text)] w-full mt-4 pt-3 border-t border-[var(--color-border)]"
            data-testid="tour-extras-start"
          >
            <Compass size={17} className="text-[var(--color-primary)]" />
            {t.settings.tourExtrasCta}
          </button>
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{t.settings.tourExtrasHint}</p>
          <button
            onClick={() => {
              tourStyleStore.set('watch');
              tourIndexStore.set(0);
              tourExtrasModeStore.set(null);
              updateSettings({ tourActive: true });
            }}
            className="flex items-center gap-2.5 text-[14px] text-[var(--color-text)] w-full mt-4 pt-3 border-t border-[var(--color-border)]"
            data-testid="tour-watch-start"
          >
            <PlayCircle size={17} className="text-[var(--color-primary)]" />
            {settings.language === 'en' ? 'Watch the tour (just press play)' : 'Rundgang zum Zuschauen (nur Play drücken)'}
          </button>
          <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{settings.language === 'en' ? 'The app goes through its functions on its own and shows them. You do not have to do anything.' : 'Die App geht ihre Funktionen von allein durch und zeigt sie. Du musst nichts tun.'}</p>
        </Card>

        <Link to="/entdecken" className="block mb-6">
          <Card padding="md">
            <div className="flex items-center gap-2.5">
              <Compass size={17} className="text-[var(--color-primary)]" />
              <p className="text-[14px] text-[var(--color-text)]">{t.settings.systemMapCta}</p>
            </div>
            <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{t.settings.systemMapHint}</p>
          </Card>
        </Link>

        <Card padding="md" className="mb-6">
          <p className="text-[13px] font-medium text-[var(--color-text)] mb-2">{t.settings.nameExplanationTitle}</p>
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed whitespace-pre-line">{t.settings.nameExplanationText}</p>
        </Card>

        <Card padding="md" className="mb-6">
          <p className="text-[13px] font-medium text-[var(--color-text)] mb-2">{t.settings.approachesTitle}</p>
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed mb-3">{t.settings.approachesText}</p>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {t.settings.approachesList.map((a) => (
              <span key={a} className="px-2.5 py-1 rounded-full text-[12px] bg-[var(--color-surface-muted)] text-[var(--color-text)]">
                {a}
              </span>
            ))}
          </div>
          <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed font-medium">{t.settings.notTherapyDisclaimer}</p>
        </Card>

        </>
        )}
        {show('daten') && (
        <>
        {/* ================= Meine Daten ================= */}
        <SectionLabel>📦 {t.settings.privacySection}</SectionLabel>
        <Card padding="md" className="mb-3" data-testid="privacy-card">
          <div className="flex items-center gap-2.5 mb-2">
            <ShieldCheck size={17} className="text-[var(--color-primary)]" />
            <p className="text-[14px] font-medium text-[var(--color-text)]">{t.settings.privacy}</p>
          </div>
          <ul className="flex flex-col gap-1.5 list-disc pl-5 mb-3">
            {t.settings.privacyPoints.map((pt) => (
              <li key={pt} className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{pt}</li>
            ))}
          </ul>
          <Link to="/einstellungen/datenschutz" className="flex items-center gap-1 text-[13px] text-[var(--color-primary)] hit44" data-testid="privacy-link">
            {t.settings.privacyOpenCta} <ChevronRight size={14} />
          </Link>
        </Card>
        <StorageOverviewCard />
        <Card padding="md" className="mb-3">
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{t.settings.myDataBackupNote}</p>
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed mt-2">{t.settings.myDataMultiDeviceNote}</p>
        </Card>
        <Card padding="md" className="mb-6">
          <p className="text-[13px] font-medium text-[var(--color-text)] mb-2">{t.settings.myDataExportTitle}</p>
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{t.settings.myDataExportHint}</p>
        </Card>

        <Card padding="md" className="mb-6">
          <p className="text-[13px] font-medium text-[var(--color-text)] mb-2">{t.settings.fullBackupTitle}</p>
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed mb-3">{t.settings.fullBackupHint}</p>
          <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed mb-3" data-testid="backup-scope-note">
            {settings.language === 'en'
              ? 'Included: all your entries, settings, routines and your own photos, videos and sounds (up to about 60 MB). Not included on purpose: the app lock (PIN and security question) – it stays with the device, so the file contains nothing that could help guess it.'
              : 'Dabei sind: alle deine Einträge, Einstellungen, Routinen und deine eigenen Fotos, Videos und Töne (zusammen bis etwa 60 MB). Bewusst nicht dabei: die App-Sperre (PIN und Sicherheitsfrage) – sie bleibt am Gerät, damit in der Datei nichts steckt, das beim Erraten helfen könnte.'}
          </p>
          <p className="text-[13px] mb-3 text-[var(--color-text)]" data-testid="backup-last">
            {lastBackup
              ? (settings.language === 'en' ? 'Last backup: ' : 'Letzte Sicherung: ') + new Date(lastBackup).toLocaleDateString(settings.language === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: 'long', year: 'numeric' })
              : (settings.language === 'en' ? 'No backup made yet.' : 'Noch keine Sicherung erstellt.')}
          </p>
          <BackupGuide />
          <label className="flex items-start gap-2.5 mb-3 cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={settings.backupReminder !== false} onChange={(e) => updateSettings({ backupReminder: e.target.checked })} data-testid="backup-reminder-toggle" />
            <span className="text-[13px] text-[var(--color-text)]">{settings.language === 'en' ? 'Remind me gently to make a backup (after about a week)' : 'Sanft an eine Sicherung erinnern (nach etwa einer Woche)'}</span>
          </label>
          <button type="button" onClick={() => navigate('/geraet-wechseln')} data-testid="transfer-open" className="w-full text-left rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-3 mb-3 min-h-[56px]">
            <span className="block text-[14px] text-[var(--color-text)]">📲 {settings.language === 'en' ? 'Move to another device' : 'Auf ein anderes Gerät übertragen'}</span>
            <span className="block text-[12.5px] text-[var(--color-text-muted)]">{settings.language === 'en' ? 'E.g. phone → laptop: just enter a short code.' : 'Z. B. Handy → Laptop: einfach einen kurzen Code eingeben.'}</span>
          </button>
          <div className="flex flex-col gap-2">
            {backupNote && <p className="text-[13px] text-[var(--color-primary)]" role="status" data-testid="backup-note">{backupNote}</p>}
            <button
              onClick={async () => {
                const sum = await downloadBackup();
                setLastBackup(lastBackupStore.get());
                setBackupNote(
                  settings.language === 'en'
                    ? `Backup created: ${sum.keyCount} areas${sum.mediaCount ? `, ${sum.mediaCount} own photos/videos/sounds` : ''}.${sum.mediaSkipped ? ` ${sum.mediaSkipped} large file(s) did not fit and are not included.` : ''}`
                    : `Sicherung erstellt: ${sum.keyCount} Bereiche${sum.mediaCount ? `, ${sum.mediaCount} eigene Fotos/Videos/Töne` : ''}.${sum.mediaSkipped ? ` ${sum.mediaSkipped} große Datei(en) passten nicht mehr hinein und sind nicht dabei.` : ''}`,
                );
              }}
              data-testid="backup-create"
              className="py-2.5 rounded-[var(--radius-md)] text-[14px] bg-[var(--color-primary)] text-[var(--color-surface)] hit44"
            >
              {t.settings.fullBackupCreateCta}
            </button>
            <button
              onClick={() => backupFileInputRef.current?.click()}
              data-testid="backup-restore"
              className="py-2.5 rounded-[var(--radius-md)] text-[14px] border border-[var(--color-border)] text-[var(--color-text)] hit44"
            >
              {t.settings.fullBackupRestoreCta}
            </button>
            <input
              ref={backupFileInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const text = await file.text();
                const parsed = parseBackupFile(text);
                if (!parsed) { window.alert(t.settings.fullBackupRestoreError); return; }
                const en2 = settings.language === 'en';
                const when = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleDateString(en2 ? 'en-GB' : 'de-DE', { day: '2-digit', month: 'long', year: 'numeric' }) : '?';
                const nMedia = Object.keys(parsed.media ?? {}).length;
                const summary = en2
                  ? `This backup is from ${when} (${Object.keys(parsed.data).length} areas${nMedia ? `, ${nMedia} own photos/videos/sounds` : ''}).\n\n`
                  : `Diese Sicherung ist vom ${when} (${Object.keys(parsed.data).length} Bereiche${nMedia ? `, ${nMedia} eigene Fotos/Videos/Töne` : ''}).\n\n`;
                if (!window.confirm(summary + t.settings.fullBackupConfirmOverwrite + (en2 ? '\n\nTip: if you are unsure, cancel and create a backup of the current state first.' : '\n\nTipp: Wenn du unsicher bist, brich ab und erstelle zuerst eine Sicherung vom jetzigen Stand.'))) return;
                const result = await importBackup(text);
                if (result.ok) {
                  window.alert(
                    t.settings.fullBackupRestoreSuccess +
                      (result.skipped ? (settings.language === 'en' ? ` (${result.skipped} item(s) could not be restored.)` : ` (${result.skipped} Eintrag/Einträge konnten nicht eingespielt werden.)`) : ''),
                  );
                  window.location.reload();
                } else if (result.error === 'storage-full') {
                  window.alert(settings.language === 'en' ? 'Not enough storage space on this device. Nothing was changed.' : 'Auf diesem Gerät ist nicht genug Speicherplatz. Es wurde nichts verändert.');
                } else {
                  window.alert(t.settings.fullBackupRestoreError);
                }
              }}
            />
          </div>
        </Card>
        <p className="text-[12px] text-[var(--color-text-faint)] mb-6 -mt-3 leading-relaxed">{t.settings.myDataDeleteAllPointer}</p>

        {/* ================= danger zone ================= */}
        <SectionLabel>⚠️ {t.settings.dangerZone}</SectionLabel>
        <Card padding="md" className="mb-6" style={{ borderColor: 'var(--color-danger)' }}>
          <div className="flex items-center gap-2 mb-1.5">
            <AlertTriangle size={16} className="text-[var(--color-danger)] flex-shrink-0" />
            <p className="text-[13px] font-medium text-[var(--color-danger)]">{t.settings.dangerWarning}</p>
          </div>
          <p className="text-[12px] text-[var(--color-text-muted)] mb-3">{t.settings.dangerHint}</p>
          {!resetConfirming ? (
            <Button variant="danger" fullWidth icon={<RotateCcw size={15} />} onClick={confirmReset}>
              {t.settings.startOver}
            </Button>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] text-[var(--color-danger)] font-medium">{t.settings.confirmReset}</p>
              <div className="flex gap-2">
                <Button variant="danger" fullWidth onClick={confirmReset}>
                  {t.settings.confirmResetYes}
                </Button>
                <Button variant="ghost" onClick={() => setResetConfirming(false)}>
                  {t.common.cancel}
                </Button>
              </div>
            </div>
          )}
        </Card>
        </>
        )}
      </div>

      <CreatePaletteModal
        open={createPaletteOpen}
        onClose={() => setCreatePaletteOpen(false)}
        onCreated={(palette) => {
          setCustomPalettes(customPalettesRepo.getAll());
          updateSettings({ palette: palette.id });
        }}
      />

      <AnimalSetupModal
        open={!!setupSpecies || !!editingAnimal}
        speciesId={setupSpecies}
        editing={editingAnimal}
        onClose={() => {
          setSetupSpecies(null);
          setEditingAnimal(null);
        }}
        onSaved={(being) => {
          setAllBeings(getAllLichtwesen());
          updateSettings({ selectedBrainId: being.id, companionChosen: true });
        }}
        onDeleted={(id) => {
          const refreshed = getAllLichtwesen();
          setAllBeings(refreshed);
          if (settings.selectedBrainId === id) {
            updateSettings({ selectedBrainId: refreshed[0]?.id });
          }
        }}
      />

      <CreateCompanionModal
        open={createCompanionOpen || !!editingBeing}
        editing={editingBeing}
        onClose={() => {
          setCreateCompanionOpen(false);
          setEditingBeing(null);
        }}
        onCreated={(being) => {
          setAllBeings(getAllLichtwesen());
          updateSettings({ selectedBrainId: being.id });
        }}
        onDeleted={(id) => {
          const refreshed = getAllLichtwesen();
          setAllBeings(refreshed);
          if (settings.selectedBrainId === id) {
            updateSettings({ selectedBrainId: refreshed[0]?.id });
          }
        }}
      />
    </div>
  );
}

/** Growth of the animal companion: where it is, and the freedom to keep it a baby / make it grown right away. */
function GrowthSetting() {
  const { settings, updateSettings } = useSettings();
  const en = settings.language === 'en';
  const being = getAnyLichtwesen(settings.selectedBrainId);
  const { days, mode } = useCompanionAge(being.adoptedAt);
  if (!being.animal) return null;
  const modes: { id: 'grow' | 'adult' | 'baby'; de: string; en: string }[] = [
    { id: 'grow', de: 'Wächst mit', en: 'Grows with me' },
    { id: 'adult', de: 'Gleich erwachsen', en: 'Grown right away' },
    { id: 'baby', de: 'Bleibt Baby', en: 'Stays a baby' },
  ];
  return (
    <div className="mt-4 pt-3 border-t border-[var(--color-border)]" data-testid="growth-setting">
      <p className="text-[13px] font-medium text-[var(--color-text)] mb-1">{en ? 'Growing up' : 'Wachsen'}</p>
      <p className="text-[12px] text-[var(--color-text-muted)] leading-relaxed mb-2" data-testid="growth-info">
        {mode === 'grow'
          ? en
            ? `${being.name}: day ${Math.min(days, GROW_UP_DAYS)} of ${GROW_UP_DAYS} (${stageLabel(days)}). Every day you do anything in the app counts – no streak, pauses are fine, it never shrinks.`
            : `${being.name}: Tag ${Math.min(days, GROW_UP_DAYS)} von ${GROW_UP_DAYS} (${stageLabel(days)}). Jeder Tag, an dem du irgendetwas in der App machst, zählt – keine Serie, Pausen sind in Ordnung, es schrumpft nie.`
          : en
            ? 'Growing is switched off for your animals.'
            : 'Das Wachsen ist für deine Tiere ausgeschaltet.'}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {modes.map((m) => {
          const on = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={on}
              data-testid={`age-mode-${m.id}`}
              onClick={() => updateSettings({ companionAgeMode: m.id })}
              className={`px-3 py-1.5 rounded-full text-[13px] border ${on ? 'text-white border-transparent' : 'text-[var(--color-text-muted)] border-[var(--color-border-strong)]'}`}
              style={on ? { background: 'var(--color-primary)' } : undefined}
            >
              {en ? m.en : m.de}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[13px] font-semibold tracking-wide text-[var(--color-text)] mb-2 mt-5 first:mt-1">
      {children}
    </p>
  );
}

function ToggleRow({
  icon,
  label,
  checked,
  onChange,
  disabled,
}: {
  icon?: React.ReactNode;
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center justify-between py-2 gap-3">
      <span className="flex items-center gap-2 text-[14px] text-[var(--color-text)]">
        {icon}
        {label}
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="w-5 h-5 flex-shrink-0 accent-[var(--color-primary)] disabled:opacity-40"
      />
    </label>
  );
}

/** Which doors "Den Tag beginnen" / "Tag abschließen" show, in which order – with a preset the person can change completely, plus own doors. */
function DayOptionPicker({ phase }: { phase: DayPhase }) {
  const { settings, updateSettings } = useSettings();
  const dx = useDayFlowTexts();
  const en = settings.language === 'en';
  const [draft, setDraft] = useState<{ title: string; emoji: string; to: string } | null>(null);
  if ((phase === 'start' ? settings.dayStartEnabled : settings.dayEndEnabled) === false) return null;
  const active = dayOptionsFor(settings, phase);
  const customs = settings.dayCustomDoors ?? [];
  const label = (id: string): string => {
    if (id.startsWith('custom:')) return customs.find((c) => `custom:${c.id}` === id)?.title ?? id;
    if (id in EXTRA_DOORS) return en ? EXTRA_DOORS[id].en[0] : EXTRA_DOORS[id].de[0];
    const base: Record<string, string> = { skill: dx.skill, medi: dx.medi, diary: phase === 'start' ? dx.diaryStart : dx.diaryEnd, routine: dx.routine, park: dx.park, letgo: dx.letgo };
    return base[id] ?? id;
  };
  const emojiOf = (id: string): string => (id.startsWith('custom:') ? customs.find((c) => `custom:${c.id}` === id)?.emoji || '⭐' : EXTRA_DOORS[id]?.emoji ?? { skill: '✨', medi: '💊', diary: '📓', routine: '🔁', park: '📦', letgo: '🍃' }[id] ?? '•');
  const save = (next: string[]) => updateSettings(phase === 'start' ? { dayStartOptions: next } : { dayEndOptions: next });
  const move = (i: number, d: -1 | 1) => {
    const next = [...active];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };
  const remove = (id: string) => save(active.filter((x) => x !== id));
  const add = (id: string) => save([...active, id]);
  const available = [...ALL_DAY_OPTIONS.filter((o) => !active.includes(o)), ...customs.map((c) => `custom:${c.id}`).filter((o) => !active.includes(o))].filter((o) => !(o in EXTRA_DOORS) || !EXTRA_DOORS[o].phase || EXTRA_DOORS[o].phase === phase);
  const isDefault = !(phase === 'start' ? settings.dayStartOptions : settings.dayEndOptions);
  function createDoor() {
    if (!draft || !draft.title.trim()) return;
    const id = `d${Date.now().toString(36)}`;
    updateSettings({
      dayCustomDoors: [...customs, { id, emoji: draft.emoji.trim() || '⭐', title: draft.title.trim(), to: draft.to || undefined }],
      ...(phase === 'start' ? { dayStartOptions: [...active, `custom:${id}`] } : { dayEndOptions: [...active, `custom:${id}`] }),
    });
    setDraft(null);
  }
  return (
    <div className="mt-3 pt-3 border-t border-[var(--color-border)]" data-testid={`day-options-${phase}`}>
      <p className="text-[13px] text-[var(--color-text)] mb-0.5">{phase === 'start' ? (en ? 'What is in “Begin the day”' : 'Was bei „Tag beginnen“ dabei ist') : (en ? 'What is in “Close the day”' : 'Was bei „Tag abschließen“ dabei ist')}</p>
      <p className="text-[12px] text-[var(--color-text-faint)] mb-2">{isDefault ? (en ? 'This is the preset – change it however you like.' : 'Das ist die Voreinstellung – ändere sie ganz nach deinem Geschmack.') : (en ? 'Your own selection. Order with the arrows.' : 'Deine eigene Auswahl. Mit den Pfeilen änderst du die Reihenfolge.')}</p>
      <ol className="flex flex-col gap-1.5 mb-2">
        {active.map((id, i) => (
          <li key={id} className="flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 bg-[var(--color-surface-muted)]" data-testid={`day-active-${phase}-${id}`}>
            <span aria-hidden="true">{emojiOf(id)}</span>
            <span className="flex-1 text-[13.5px] text-[var(--color-text)] leading-snug">{label(id)}</span>
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={en ? 'Move up' : 'Nach oben'} className="hit44 w-8 h-8 rounded-full text-[15px] disabled:opacity-30">↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === active.length - 1} aria-label={en ? 'Move down' : 'Nach unten'} className="hit44 w-8 h-8 rounded-full text-[15px] disabled:opacity-30">↓</button>
            <button type="button" onClick={() => remove(id)} aria-label={en ? 'Remove' : 'Entfernen'} data-testid={`day-option-${phase}-${id}`} className="hit44 w-8 h-8 rounded-full text-[16px] text-[var(--color-text-muted)]">✕</button>
          </li>
        ))}
      </ol>
      {active.length === 0 && <p className="text-[12px] text-[var(--color-text-muted)] mb-2">{en ? 'No door chosen – the page will be empty.' : 'Keine Tür gewählt – die Seite bleibt leer.'}</p>}
      {available.length > 0 && (
        <>
          <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{en ? 'Add a door:' : 'Tür hinzufügen:'}</p>
          <div className="flex flex-wrap gap-2 mb-2">
            {available.map((id) => (
              <button key={id} type="button" onClick={() => add(id)} data-testid={`day-add-${phase}-${id}`} className="rounded-full px-3.5 py-1.5 text-[13px] border hit44" style={{ borderColor: 'var(--color-border)', color: 'var(--color-text)' }}>
                + {emojiOf(id)} {label(id)}
              </button>
            ))}
          </div>
        </>
      )}
      {draft ? (
        <div className="rounded-[var(--radius-md)] p-3 bg-[var(--color-surface-muted)] flex flex-col gap-2 animate-in" data-testid={`day-custom-form-${phase}`}>
          <div className="flex gap-2">
            <input className="input w-16 text-center" value={draft.emoji} onChange={(e) => setDraft({ ...draft, emoji: e.target.value })} maxLength={4} aria-label="Emoji" />
            <input className="input flex-1" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={en ? 'e.g. Water the plants' : 'z. B. Pflanzen gießen'} maxLength={60} data-testid={`day-custom-title-${phase}`} />
          </div>
          <select className="input" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} aria-label={en ? 'Opens' : 'Öffnet'}>
            {DOOR_TARGETS.map((t) => (
              <option key={t.to} value={t.to}>{en ? t.en : t.de}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <button type="button" onClick={createDoor} disabled={!draft.title.trim()} className="px-4 py-2 rounded-full text-[13px] bg-[var(--color-primary)] text-[var(--color-surface)] disabled:opacity-40 hit44" data-testid={`day-custom-save-${phase}`}>{en ? 'Add' : 'Hinzufügen'}</button>
            <button type="button" onClick={() => setDraft(null)} className="px-3 py-2 text-[13px] text-[var(--color-text-muted)]">{en ? 'Cancel' : 'Abbrechen'}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setDraft({ title: '', emoji: '⭐', to: '' })} className="rounded-full px-3.5 py-1.5 text-[13px] border border-dashed text-[var(--color-primary)] hit44" style={{ borderColor: 'var(--color-border-strong)' }} data-testid={`day-custom-new-${phase}`}>
          + {en ? 'Own door' : 'Eigene Tür'}
        </button>
      )}
      {!isDefault && (
        <button type="button" onClick={() => updateSettings(phase === 'start' ? { dayStartOptions: undefined } : { dayEndOptions: undefined })} className="block mt-3 text-[12.5px] text-[var(--color-text-muted)] underline underline-offset-2 hit44" data-testid={`day-reset-${phase}`}>
          {en ? 'Back to the preset' : 'Zurück zur Voreinstellung'}
        </button>
      )}
    </div>
  );
}
