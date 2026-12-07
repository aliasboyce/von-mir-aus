import { TakeAlongTicks } from './TakeAlong';
import { useMemo, useState } from 'react';
import { buildAppointmentsIcs } from '../../services/icsExport';
import { deliverTextFile } from '../../services/fileShare';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Maximize2, Plus, Tag, ListOrdered, Check, X, CalendarPlus, CalendarDays, Sprout, FolderKanban, Info, Play, ArrowRight, Bell, Bookmark as BookmarkIcon, Palmtree } from 'lucide-react';
import { TopBar } from '../../components/navigation/TopBar';
import { HelpButton } from '../../components/navigation/HelpButton';
import { MoreMenu } from '../../components/ui/MoreMenu';
import { Modal } from '../../components/ui/Modal';
import { PlanSheet, planInfo } from './PlanSheet';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { createId } from '../../services/storage/repository';
import { networkRepo } from '../safetyNet/networkRepo';
import { PersonLine } from './PersonAvatar';
import { AppointmentFormModal } from './AppointmentFormModal';
import { CategoriesModal } from './CategoriesModal';
import { useL } from '../projects/useL';
import { SlipsHere } from '../parkbox/SlipsHere';
import { PushHintModal } from './PushHintModal';
import { DayFullView } from './DayFullView';
import { CalendarMonthView } from './CalendarMonthView';
import { PeriodSheet, periodDayInfo, periodMeta } from './PeriodSheet';
import { BookmarkSheet } from './BookmarkSheet';
import { ReminderSheet } from './ReminderSheet';
import { ReminderMark } from './ReminderMark';
import { ScheduleEditSheet } from '../routines/ScheduleEditSheet';
import { describePattern, markHandled, schedulesOnDay, type RoutineSchedule } from '../routines/routineSchedule';
import { routinesRepo } from '../routines/routinesRepo';
import {
  appointmentsOnDay,
  appointmentsRepo,
  bookmarksOnDay,
  calendarCategoriesRepo,
  calendarPeriodsRepo,
  calendarViewStore,
  offsetLabel,
  periodsOnDay,
  carryNotesFor,
  dayKey,
  nextSevenDays,
  parseDay,
  pushHintSeenStore,
  seedCalendarCategoriesIfEmpty,
  wishesOnDay,
  wishesRepo,
  wishIntentsOf,
  type Appointment,
  type CalendarBookmark,
  type CalendarPeriod,
  type WishIntent,
  type Wish,
  personEntriesOf,
} from './calendarRepo';
import { IntentBadges, IntentPicker } from './wishIntents';

seedCalendarCategoriesIfEmpty();

/**
 * "Neue Seite: Kalender — nur die naechsten sieben Tage als 7 Quadrate
 * auf einen Bildschirm, sehr klar, minimal, aktueller Tag eingerahmt"-
 * Auftrag. Seven days are laid out in a 4x2 grid; the eighth cell is
 * the "+ Termin" button, so the page is exactly two even rows. The
 * main view NEVER shows more than today + six days — later
 * appointments can be entered (the form accepts any date) and are
 * found on the separate overview page.
 */
export function CalendarPage() {
  const t = useT();
  const { L, lang } = useL();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const locale = settings.language === 'de' ? 'de-DE' : 'en-US';
  const days = useMemo(() => nextSevenDays(), []);
  const todayKey = dayKey(days[0]);
  const [selected, setSelected] = useState(todayKey);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((v) => v + 1);
  const [searchParams, setSearchParams] = useSearchParams();
  // /kalender?new=<personId> — opened from a network person ("Termin mit ... eintragen")
  const newWithPerson = searchParams.get('new');
  const [formOpen, setFormOpen] = useState(!!newWithPerson);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [chooser, setChooser] = useState(false);
  const planParam = searchParams.get('plan');
  const [plan, setPlan] = useState<{ kind: 'routine' | 'project'; existing?: Appointment } | null>(planParam === 'routine' || planParam === 'project' ? { kind: planParam } : null);
  const [info, setInfo] = useState<'ics' | 'intent' | null>(null);
  const [dayFull, setDayFull] = useState(false);
  const [schedEdit, setSchedEdit] = useState<RoutineSchedule | null>(null);
  const [wishText, setWishText] = useState('');
  const [wishIntents, setWishIntents_] = useState<WishIntent[]>([]);
  const [intentEditId, setIntentEditId] = useState<string | null>(null);
  const [view, setViewState] = useState<'woche' | 'monat' | 'jahr'>(() => calendarViewStore.get());
  const setView = (v: 'woche' | 'monat' | 'jahr') => { setViewState(v); calendarViewStore.set(v); };
  const periodParam = searchParams.get('zeitraum');
  const [periodSheet, setPeriodSheet] = useState<{ existing?: CalendarPeriod; pdf?: boolean } | null>(() => {
    const ex = periodParam ? calendarPeriodsRepo.getById(periodParam) : undefined;
    return ex ? { existing: ex, pdf: true } : null;
  });
  const [bookmarkSheet, setBookmarkSheet] = useState<{ existing?: CalendarBookmark } | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [wishHintOpen, setWishHintOpen] = useState(false);
  const [pendingWish, setPendingWish] = useState<string | null>(null);

  // version is read so every refresh() re-reads the repositories below
  void version;
  const categories = calendarCategoriesRepo.getAll();
  const people = networkRepo.getAll().filter((e) => e.category === 'person');
  const colorOf = (a: Appointment) => categories.find((c) => c.id === a.categoryId)?.color ?? 'var(--color-text-faint)';
  const dayAppointments = appointmentsOnDay(selected);
  const daySchedules = schedulesOnDay(selected);
  const dayBookmarks = bookmarksOnDay(selected);
  type TItem = { time: string; a?: Appointment; s?: RoutineSchedule; b?: CalendarBookmark };
  const timeline: TItem[] = [...dayAppointments.map((a) => ({ time: a.time, a })), ...daySchedules.map((s) => ({ time: s.time, s })), ...dayBookmarks.map((b) => ({ time: b.time, b }))].sort((x, y) => x.time.localeCompare(y.time));
  const dayWishes = wishesOnDay(selected);
  const dayPeriods = periodsOnDay(selected);

  const renderWish = (w: Wish) => (
              <div key={w.id} className="rounded-[var(--radius-md)] p-2.5" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }} data-testid="wish-card">
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => toggleWish(w.id)}
                    aria-pressed={w.done}
                    aria-label={w.text}
                    className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                    style={w.done ? { background: 'var(--color-text-faint)', color: '#fff' } : { border: '1.5px solid var(--color-primary)' }}
                  >
                    {w.done && <Check size={15} />}
                  </button>
                  <span className="flex-1 text-[15px]" style={{ color: w.done ? 'var(--color-text-faint)' : 'var(--color-text)', opacity: w.done ? 0.75 : 1, textDecoration: w.done ? 'line-through' : 'none' }}>
                    {w.text}
                    {!w.done && w.carriedFrom && w.carriedFrom < w.day && (
                      <span className="block text-[11.5px] text-[var(--color-text-muted)] mt-0.5" data-testid="wish-carried">{L('mitgenommen von', 'carried over from')} {new Date(`${w.carriedFrom}T12:00:00`).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>
                    )}
                  </span>
                  <button onClick={() => removeWish(w.id)} aria-label={t.calendar.wishDelete} className="p-1 text-[var(--color-text-faint)] hit44">
                    <X size={14} />
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap mt-2 pl-[38px]">
                  <IntentBadges wish={w} lang={lang} />
                  <button onClick={() => setIntentEditId(intentEditId === w.id ? null : w.id)} aria-expanded={intentEditId === w.id} className="rounded-full px-2.5 py-0.5 text-[11.5px] border border-dashed border-[var(--color-border-strong)] text-[var(--color-text-muted)] min-h-[30px]" data-testid="wish-intent-edit">
                    {wishIntentsOf(w).length === 0 ? L('＋ will / kann / soll …', '＋ want / can / should …') : L('ändern', 'change')}
                  </button>
                </div>
                {intentEditId === w.id && (
                  <div className="mt-2 pl-[38px]">
                    <IntentPicker value={wishIntentsOf(w)} lang={lang} onChange={(v) => setWishIntents(w.id, v)} />
                  </div>
                )}
              </div>
  );

  async function exportIcs() {
    const all = appointmentsRepo.getAll();
    const ics = buildAppointmentsIcs(all, categories, (pid) => people.find((p) => p.id === pid)?.name, t.calendar.title);
    if (!ics.includes('BEGIN:VEVENT')) {
      alert(t.calendar.icsNothing);
      return;
    }
    await deliverTextFile(ics, 'von-mir-aus-termine.ics', 'text/calendar', t.calendar.title);
  }

  function openNew() {
    setChooser(true);
  }
  function openEdit(a: Appointment) {
    if (a.plan) {
      setPlan({ kind: a.plan.kind, existing: a });
      return;
    }
    setEditing(a);
    setFormOpen(true);
  }

  function saveWish(text: string) {
    wishesRepo.save({ id: createId('wish'), day: selected, text, done: false, intents: wishIntents, createdAt: new Date().toISOString() });
    setWishText('');
    setWishIntents_([]);
    refresh();
  }
  function addWish() {
    const text = wishText.trim();
    if (!text) return;
    // The first thing with a reminder-like promise: say once that
    // nothing pops up on the phone.
    if (!pushHintSeenStore.get()) {
      setPendingWish(text);
      setWishHintOpen(true);
      return;
    }
    saveWish(text);
  }
  function confirmWishHint() {
    pushHintSeenStore.set(true);
    setWishHintOpen(false);
    if (pendingWish) saveWish(pendingWish);
    setPendingWish(null);
  }
  function toggleWish(id: string) {
    const w = wishesRepo.getById(id);
    if (w) wishesRepo.save({ ...w, done: !w.done });
    refresh();
  }
  function setWishIntents(id: string, v: WishIntent[]) {
    const w = wishesRepo.getById(id);
    if (w) wishesRepo.save({ ...w, intents: v, intent: undefined });
    refresh();
  }
  function removeWish(id: string) {
    wishesRepo.remove(id);
    refresh();
  }

  return (
    <div className="animate-in">
      <TopBar action={
        <div className="flex items-center gap-1">
          <HelpButton helpKey="kalender" />
          <MoreMenu testId="cal-menu" items={[
            { id: 'overview', label: t.calendar.overview, hint: L('Alle Termine, auch spätere und vergangene', 'All appointments, also later and past ones'), icon: <ListOrdered size={17} />, onClick: () => navigate('/kalender/uebersicht') },
            { id: 'reminders', label: L('Erinnerungen', 'Reminders'), hint: L('Regeln und einzelne Erinnerungen bearbeiten', 'Edit rules and single reminders'), icon: <Bell size={17} />, onClick: () => setRemindersOpen(true) },
            { id: 'categories', label: t.calendar.categories, hint: L('Eigene Kategorien und Farben', 'Own categories and colours'), icon: <Tag size={17} />, onClick: () => setCategoriesOpen(true) },
            { id: 'ics', label: t.calendar.icsButton, hint: L('Termine in den Kalender des Handys', 'Appointments into the phone’s calendar'), icon: <CalendarPlus size={17} />, divider: true, onClick: () => setInfo('ics') },
            { id: 'intent', label: L('Was heißen „will ich“, „kann ich“, „soll ich“ …?', 'What do “I want to”, “I can”, “I should” … mean?'), icon: <Info size={17} />, onClick: () => setInfo('intent') },
          ]} />
        </div>
      } />
      <div className="px-5 pb-12">
        <h1 className="text-[24px] mb-1">{t.calendar.title}</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] mb-4">{view === 'woche' ? t.calendar.subtitle : L('Alles auf einen Blick – tippe einen Tag an, darunter siehst du ihn.', 'Everything at a glance – tap a day to see it below.')}</p>
        <div className="flex gap-1.5 mb-5" role="group" aria-label={L('Ansicht', 'View')} data-testid="cal-view-toggle">
          {([['woche', L('7 Tage', '7 days')], ['monat', L('Monat', 'Month')], ['jahr', L('Jahr', 'Year')]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k} className="flex-1 rounded-full min-h-[40px] text-[13.5px] border" style={view === k ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }} data-testid={`cal-view-${k}`}>{label}</button>
          ))}
        </div>

        {view !== 'woche' && (
          <div className="mb-3">
            <CalendarMonthView key={view} mode={view} selected={selected} todayKey={todayKey} version={version} onSelect={(k) => setSelected(k)} />
            <button onClick={openNew} className="mt-2 flex items-center gap-1.5 text-[13.5px] text-[var(--color-primary)] hit44" data-testid="cal-plus-month"><Plus size={15} /> {t.calendar.addAppointment}</button>
          </div>
        )}
        {view === 'woche' && <div className="grid grid-cols-4 gap-2.5 mb-3">
          {days.map((d, i) => {
            const key = dayKey(d);
            const isToday = i === 0;
            const isSelected = key === selected;
            const list = appointmentsOnDay(key);
            const wishCount = wishesOnDay(key).length;
            const schedList = schedulesOnDay(key);
            return (
              <button
                key={key}
                onClick={() => setSelected(key)}
                aria-label={d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                aria-pressed={isSelected}
                className="aspect-square rounded-[var(--radius-lg)] p-1.5 flex flex-col items-center text-center transition-colors hit44"
                style={{
                  background: isSelected ? 'var(--color-primary-soft)' : 'var(--color-surface)',
                  border: isToday ? '2.5px solid var(--color-primary)' : '1px solid var(--color-border)',
                  boxShadow: periodsOnDay(key)[0] ? `inset 0 4px 0 ${periodsOnDay(key)[0].color ?? periodMeta(periodsOnDay(key)[0].kind).color}` : undefined,
                }}
              >
                <span className="text-[10.5px] uppercase tracking-wide text-[var(--color-text-muted)] leading-none mt-0.5">{d.toLocaleDateString(locale, { weekday: 'short' })}</span>
                <span className="text-[22px] font-light text-[var(--color-text)] leading-none mt-1">{d.getDate()}</span>
                {list[0] && (
                  <span className="flex flex-col items-center w-full mt-1 leading-tight min-w-0" data-testid="day-preview">
                    <span className="flex items-center gap-1 text-[10px] tabular-nums font-medium" style={{ color: colorOf(list[0]) }}>
                      <span className="inline-block w-[5px] h-[5px] rounded-full flex-shrink-0" style={{ background: colorOf(list[0]) }} />
                      {list[0].time}
                    </span>
                    <span className="block w-full truncate text-[9.5px] text-[var(--color-text-muted)]">{planInfo(list[0])?.emoji ?? ''} {list[0].title}</span>
                    {list.length > 1 && <span className="text-[9px] text-[var(--color-text-faint)] leading-none mt-0.5">+{list.length - 1}</span>}
                  </span>
                )}
                {list.length === 0 && schedList[0] && (
                  <span className="flex flex-col items-center w-full mt-1 leading-tight min-w-0" data-testid="day-preview-routine">
                    <span className="text-[10px] tabular-nums font-medium" style={{ color: routinesRepo.getById(schedList[0].routineId)?.color }}>{schedList[0].time}</span>
                    <span className="block w-full truncate text-[9.5px] text-[var(--color-text-muted)]">{routinesRepo.getById(schedList[0].routineId)?.emoji} {routinesRepo.getById(schedList[0].routineId)?.title}</span>
                    {schedList.length > 1 && <span className="text-[9px] text-[var(--color-text-faint)] leading-none mt-0.5">+{schedList.length - 1}</span>}
                  </span>
                )}
                {wishCount > 0 && list.length === 0 && schedList.length === 0 && <span className="text-[9px] text-[var(--color-accent-clay)] mt-1 leading-none">♡ {wishCount}</span>}
              </button>
            );
          })}
          <button
            onClick={openNew}
            data-testid="cal-plus"
            className="aspect-square rounded-[var(--radius-lg)] flex flex-col items-center justify-center gap-1 text-[var(--color-primary)]"
            style={{ border: '1.5px dashed var(--color-primary)' }}
          >
            <Plus size={22} />
            <span className="text-[11px]">{t.calendar.addShort}</span>
          </button>
        </div>}

        <div className="mb-6" />

        {/* the selected day */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[17px]">
            {selected === todayKey ? `${t.calendar.today} · ` : ''}
            {parseDay(selected).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          </h2>
          <button type="button" onClick={() => setDayFull(true)} className="flex items-center gap-1.5 px-3 min-h-[44px] rounded-full border border-[var(--color-border-strong)] text-[13px] text-[var(--color-text-muted)] shrink-0" data-testid="cal-day-big"><Maximize2 size={15} />{L('Tag groß', 'Day large')}</button>
        </div>

        {dayPeriods.length > 0 && (
          <div className="flex flex-col gap-2 mb-3" data-testid="day-periods">
            {dayPeriods.map((p) => {
              const m = periodMeta(p.kind);
              const info = periodDayInfo(p, selected);
              return (
                <button key={p.id} type="button" onClick={() => setPeriodSheet({ existing: p })} className="w-full text-left flex items-center gap-3 rounded-[22px] p-3.5" style={{ background: `${p.color ?? m.color}1f`, border: `2px solid ${p.color ?? m.color}` }} data-testid="period-card">
                  <span className="w-11 h-11 rounded-full flex items-center justify-center text-[22px] shrink-0" style={{ background: `${p.color ?? m.color}40` }} aria-hidden>{m.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11.5px] text-[var(--color-text-muted)]">{lang === 'en' ? m.en : m.de}{info ? ` · ${L(`Tag ${info.n} von ${info.total}`, `day ${info.n} of ${info.total}`)}` : ''}</span>
                    <span className="block text-[15.5px] leading-snug">{p.title}</span>
                    {p.note && <span className="block text-[12.5px] text-[var(--color-text-muted)] truncate">{p.note}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-2.5 mb-3">
          {timeline.length === 0 && <p className="text-[13px] text-[var(--color-text-faint)]">{t.calendar.nothingToday}</p>}
          {timeline.map((it) => {
            if (it.b) {
              const bm = it.b;
              return (
                <div key={`b-${bm.id}`} className="flex items-stretch rounded-[22px] overflow-hidden" style={{ background: 'var(--color-surface-muted)', border: '2px dotted var(--color-primary)' }} data-testid="bm-card">
                  <button onClick={() => setBookmarkSheet({ existing: bm })} className="flex-1 min-w-0 text-left flex items-center gap-3 p-3.5" data-testid="bm-card-edit" aria-label={L('Lesezeichen ändern', 'Edit bookmark')}>
                    <span className="w-11 h-11 rounded-full flex items-center justify-center text-[22px] shrink-0 bg-[var(--color-primary-soft)]" aria-hidden>{bm.emoji ?? '🔖'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] tabular-nums text-[var(--color-text-muted)]">🔖 {L('Lesezeichen', 'Bookmark')} · {bm.time}{bm.remind != null ? ` · 🔔 ${offsetLabel(bm.remind, lang)}` : ''}</span>
                      <span className="block text-[15.5px] text-[var(--color-text)] leading-snug">{bm.title}</span>
                      {bm.note && <span className="block text-[12.5px] text-[var(--color-text-muted)]">{bm.note}</span>}
                    </span>
                  </button>
                  <button onClick={() => navigate(bm.path)} className="shrink-0 w-[76px] flex flex-col items-center justify-center gap-0.5 text-[12px] bg-[var(--color-primary-soft)]" data-testid="bm-card-go"><ArrowRight size={18} />{L('Öffnen', 'Open')}</button>
                </div>
              );
            }
            if (it.s) {
              const sc = it.s;
              const r = routinesRepo.getById(sc.routineId);
              const color = r?.color ?? '#6fbf73';
              return (
                <div key={`s-${sc.id}`} className="flex items-stretch rounded-[22px] overflow-hidden" style={{ background: `${color}1f`, border: `2px dashed ${color}` }} data-testid="sched-card">
                  <button onClick={() => setSchedEdit(sc)} className="flex-1 min-w-0 text-left flex items-center gap-3 p-3.5" data-testid="sched-card-edit">
                    <span className="w-11 h-11 rounded-full flex items-center justify-center text-[22px] shrink-0" style={{ background: `${color}40` }} aria-hidden>{r?.emoji ?? '🌱'}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] tabular-nums text-[var(--color-text-muted)]">🔁 {L('Routine', 'Routine')} · {sc.time} · {describePattern(sc, lang)}</span>
                      <span className="block text-[15.5px] text-[var(--color-text)] leading-snug">{r?.title}</span>
                    </span>
                  </button>
                  <button onClick={() => { markHandled(sc.id, selected); navigate(`/entdecken/routinen/${sc.routineId}/start`); }} className="shrink-0 w-[76px] flex flex-col items-center justify-center gap-0.5 text-[12px]" style={{ background: `${color}33`, color: 'var(--color-text)' }} data-testid="sched-card-go"><Play size={18} />{L('Starten', 'Start')}</button>
                </div>
              );
            }
            const a = it.a as Appointment;
            const persons = personEntriesOf(a, people);
            const carry = carryNotesFor(a);
            const pi = planInfo(a);
            if (pi) {
              return (
                <div key={a.id} className="flex items-stretch rounded-[22px] overflow-hidden" style={{ background: `${pi.color}1f`, border: `2px dashed ${pi.color}` }} data-testid="plan-card" data-plan={a.plan?.kind}>
                  <button onClick={() => openEdit(a)} className="flex-1 min-w-0 text-left flex items-center gap-3 p-3.5" data-testid="plan-card-edit">
                    <span className="w-11 h-11 rounded-full flex items-center justify-center text-[22px] shrink-0" style={{ background: `${pi.color}40` }} aria-hidden>{pi.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11.5px] tabular-nums" style={{ color: pi.color, filter: 'brightness(0.8)' }}>{pi.label === 'Routine' ? L('Routine', 'Routine') : L('Projekt', 'Project')} · {a.time}<ReminderMark a={a} lang={lang} /></span>
                      <span className="block text-[15.5px] text-[var(--color-text)] leading-snug">{a.title}</span>
                    </span>
                  </button>
                  {pi.exists && (
                    <button onClick={() => navigate(pi.open)} className="shrink-0 w-[76px] flex flex-col items-center justify-center gap-0.5 text-[12px]" style={{ background: `${pi.color}33`, color: 'var(--color-text)' }} data-testid="plan-card-go" aria-label={lang === 'en' ? pi.openLabelEn : pi.openLabelDe}>
                      {a.plan?.kind === 'routine' ? <Play size={18} /> : <ArrowRight size={18} />}
                      {lang === 'en' ? pi.openLabelEn : pi.openLabelDe}
                    </button>
                  )}
                </div>
              );
            }
            return (
              <div key={a.id}>
              <SlipsHere kind="appointment" id={a.id} compact />
              <button onClick={() => openEdit(a)} className="w-full text-left rounded-[var(--radius-lg)] p-3.5" style={{ background: 'var(--color-surface)', border: `1px solid var(--color-border)`, borderLeft: `5px solid ${colorOf(a)}` }}>
                <p className="text-[12px] tabular-nums text-[var(--color-text-faint)]">
                  {a.time}{a.endTime ? `–${a.endTime}` : ''}
                  {categories.find((c) => c.id === a.categoryId) && <span style={{ color: colorOf(a) }}> · {categories.find((c) => c.id === a.categoryId)!.label}</span>}
                  <ReminderMark a={a} lang={lang} />
                </p>
                <p className="text-[15px] text-[var(--color-text)] mb-1">{a.title}</p>
                {persons.length > 0 && (
                  <div className="mb-1.5 flex flex-col gap-1">
                    {persons.map((person) => <PersonLine key={person.id} entry={person} size={30} />)}
                  </div>
                )}
                {a.note && <p className="text-[12.5px] text-[var(--color-text-muted)] leading-relaxed whitespace-pre-line">{a.note}</p>}
                {carry.map((n, i) => (
                  <div key={i} className="mt-2 rounded-[var(--radius-md)] px-2.5 py-2" style={{ background: 'var(--color-surface-muted)' }}>
                    <p className="text-[11px] text-[var(--color-text-faint)]">{t.calendar.carryNoteTitle}</p>
                    <p className="text-[12.5px] text-[var(--color-text)] whitespace-pre-line">{n}</p>
                  </div>
                ))}
                {a.reflection && (
                  <div className="mt-2 rounded-[var(--radius-md)] px-2.5 py-2" style={{ background: 'var(--color-surface-muted)' }}>
                    <p className="text-[11px] text-[var(--color-text-faint)]">{t.calendar.reflectionTitle}</p>
                    <p className="text-[12.5px] text-[var(--color-text)] whitespace-pre-line">{a.reflection}</p>
                  </div>
                )}
              </button>
              <TakeAlongTicks appointment={a} onChanged={refresh} />
              </div>
            );
          })}
        </div>
        <button onClick={openNew} className="flex items-center gap-1.5 text-[13.5px] text-[var(--color-primary)] mb-8 hit44" data-testid="cal-add-link">
          <Plus size={15} /> {t.calendar.addAppointment}
        </button>

        {/* "Ich muss gar nichts, aber ich will:" */}
        <div className="rounded-[var(--radius-lg)] p-4" style={{ background: 'var(--color-surface-muted)' }}>
          <p className="text-[14px] font-medium text-[var(--color-text)] mb-1">{t.calendar.wishesTitle}</p>
          <p className="text-[11.5px] text-[var(--color-text-faint)] mb-3">{t.calendar.wishBodyCheck}</p>
          <div className="flex flex-col gap-2.5 mb-3">
            {dayWishes.filter((w) => !w.done).map(renderWish)}
            {dayWishes.some((w) => w.done) && (
              <p className="text-[12px] text-[var(--color-text-faint)] mt-1" data-testid="wishes-done-title">{t.calendar.reviewWishesDone}</p>
            )}
            {dayWishes.filter((w) => w.done).map(renderWish)}
          </div>
          <div className="mb-2">
            <span className="block text-[11.5px] text-[var(--color-text-faint)] mb-1.5">{L('Wie ist das für dich? (mehrere möglich, alles freiwillig)', 'How is it for you? (several possible, all optional)')}</span>
            <IntentPicker value={wishIntents} lang={lang} onChange={setWishIntents_} />
          </div>
          <div className="flex gap-2">
            <input className="input flex-1" value={wishText} onChange={(e) => setWishText(e.target.value)} placeholder={t.calendar.wishPlaceholder} onKeyDown={(e) => e.key === 'Enter' && addWish()} />
            <button onClick={addWish} disabled={!wishText.trim()} className="rounded-full px-4 text-[13px] text-[var(--color-on-primary)] disabled:opacity-40" style={{ background: 'var(--color-primary)' }}>
              {t.calendar.wishAdd}
            </button>
          </div>
        </div>
      </div>

      <AppointmentFormModal
        key={editing?.id ?? `new-${selected}-${newWithPerson ?? ''}`}
        open={formOpen}
        appointment={editing}
        defaults={{ date: selected, personId: newWithPerson ?? undefined }}
        onClose={() => {
          setFormOpen(false);
          if (newWithPerson) setSearchParams({}, { replace: true });
        }}
        onSaved={(a) => {
          setFormOpen(false);
          if (newWithPerson) setSearchParams({}, { replace: true });
          if (view !== 'woche' || (a.date >= todayKey && days.some((d) => dayKey(d) === a.date))) setSelected(a.date);
          refresh();
        }}
        onDeleted={() => {
          setFormOpen(false);
          refresh();
        }}
      />
      {chooser && (
        <Modal open onClose={() => setChooser(false)} title={L('Was möchtest du eintragen?', 'What would you like to add?')}>
          <div className="flex flex-col gap-2.5" data-testid="cal-chooser">
            <button type="button" onClick={() => { setChooser(false); setEditing(null); setFormOpen(true); }} className="flex items-center gap-3 text-left rounded-2xl px-4 py-3.5 min-h-[60px] border border-[var(--color-border-strong)] bg-[var(--color-surface)]" data-testid="cal-choose-appointment">
              <CalendarDays size={22} className="text-[var(--color-primary)] shrink-0" />
              <span><span className="block text-[15.5px] text-[var(--color-text)]">{L('Termin', 'Appointment')}</span><span className="block text-[12.5px] text-[var(--color-text-muted)]">{L('Ein fester Termin mit Uhrzeit', 'A fixed appointment with a time')}</span></span>
            </button>
            <button type="button" onClick={() => { setChooser(false); setPlan({ kind: 'routine' }); }} className="flex items-center gap-3 text-left rounded-2xl px-4 py-3.5 min-h-[60px] border-2 border-dashed" style={{ borderColor: '#6fbf73', background: '#6fbf731f' }} data-testid="cal-choose-routine">
              <Sprout size={22} className="shrink-0" style={{ color: '#3d8b52' }} />
              <span><span className="block text-[15.5px] text-[var(--color-text)]">{L('Routine einplanen', 'Plan a routine')}</span><span className="block text-[12.5px] text-[var(--color-text-muted)]">{L('Eine deiner Routinen zu einer Zeit – mit „Starten“-Knopf', 'One of your routines at a time – with a “Start” button')}</span></span>
            </button>
            <button type="button" onClick={() => { setChooser(false); setPlan({ kind: 'project' }); }} className="flex items-center gap-3 text-left rounded-2xl px-4 py-3.5 min-h-[60px] border-2 border-dashed" style={{ borderColor: '#4a8f9e', background: '#4a8f9e1f' }} data-testid="cal-choose-project">
              <FolderKanban size={22} className="shrink-0" style={{ color: '#2f6f7e' }} />
              <span><span className="block text-[15.5px] text-[var(--color-text)]">{L('Projekt einplanen', 'Plan a project')}</span><span className="block text-[12.5px] text-[var(--color-text-muted)]">{L('Zeit für ein Projekt – mit „Öffnen“-Knopf', 'Time for a project – with an “Open” button')}</span></span>
            </button>
            <button type="button" onClick={() => { setChooser(false); setPeriodSheet({}); }} className="flex items-center gap-3 text-left rounded-2xl px-4 py-3.5 min-h-[60px] border-2" style={{ borderColor: '#4a6fa5', background: '#4a6fa51f' }} data-testid="cal-choose-period">
              <Palmtree size={22} className="shrink-0" style={{ color: '#4a6fa5' }} />
              <span><span className="block text-[15.5px] text-[var(--color-text)]">{L('Zeitraum / Aufenthalt / Urlaub', 'Period / stay / holiday')}</span><span className="block text-[12.5px] text-[var(--color-text-muted)]">{L('Von–bis, mit Notizen – und später ein PDF-Rückblick', 'From–to, with notes – and a PDF review later')}</span></span>
            </button>
            <button type="button" onClick={() => { setChooser(false); setBookmarkSheet({}); }} className="flex items-center gap-3 text-left rounded-2xl px-4 py-3.5 min-h-[60px] border-2 border-dotted" style={{ borderColor: 'var(--color-primary)' }} data-testid="cal-choose-bookmark">
              <BookmarkIcon size={22} className="shrink-0 text-[var(--color-primary)]" />
              <span><span className="block text-[15.5px] text-[var(--color-text)]">{L('Lesezeichen einfügen', 'Add a bookmark')}</span><span className="block text-[12.5px] text-[var(--color-text-muted)]">{L('Tag + Uhrzeit + Link zu etwas in der App', 'Day + time + a link to something in the app')}</span></span>
            </button>
          </div>
        </Modal>
      )}
      {plan && <PlanSheet key={plan.existing?.id ?? plan.kind} kind={plan.kind} day={selected} existing={plan.existing} onClose={() => { setPlan(null); if (planParam) setSearchParams({}, { replace: true }); }} onSaved={(a) => { setPlan(null); if (planParam) setSearchParams({}, { replace: true }); if (days.some((d) => dayKey(d) === a.date)) setSelected(a.date); refresh(); }} />}
      {info && (
        <Modal open onClose={() => setInfo(null)} title={info === 'ics' ? t.calendar.icsButton : L('„will ich“, „kann ich“, „soll ich“ …', '“I want to”, “I can”, “I should” …')}>
          <div className="flex flex-col gap-3" data-testid="cal-info">
            <p className="text-[14px] leading-relaxed text-[var(--color-text-muted)]">{info === 'ics' ? t.calendar.icsNotice : L('Zu jedem „Ich will“-Eintrag kannst du, wenn du magst, dazuschreiben, wie er für dich ist – mehrere Antworten gleichzeitig sind möglich: will ich · kann ich · soll ich · kann ich nicht · mach ich nich · in Überlegung. Die Reihenfolge ist die der Wichtigkeit. Nichts davon ist Pflicht, und nichts wird bewertet. Nur „soll ich“ (ohne „will ich“) zählt in den Rückblicken nicht als etwas Positives, damit Pflichten dich nicht unter Druck setzen.', 'For each “I’d like to” entry you can add how it is for you – several answers at once are possible: I want to · I can · I should · I can’t · I won’t · thinking about it. The order is by importance. None of it is required and nothing is judged. Only “I should” (without “I want to”) does not count as something positive in the reviews, so duties do not put pressure on you.')}</p>
            {info === 'ics' && <button type="button" onClick={() => { setInfo(null); void exportIcs(); }} className="h-11 px-5 rounded-full text-white text-[14.5px] self-start" style={{ background: 'var(--color-primary)' }} data-testid="cal-ics-go">{t.calendar.icsButton}</button>}
          </div>
        </Modal>
      )}
      {periodSheet && <PeriodSheet key={periodSheet.existing?.id ?? 'new'} day={selected} existing={periodSheet.existing} startPdf={periodSheet.pdf} onClose={() => { setPeriodSheet(null); if (periodParam) setSearchParams({}, { replace: true }); }} onSaved={() => { setPeriodSheet(null); if (periodParam) setSearchParams({}, { replace: true }); refresh(); }} />}
      {bookmarkSheet && <BookmarkSheet key={bookmarkSheet.existing?.id ?? 'new'} day={selected} existing={bookmarkSheet.existing} onClose={() => setBookmarkSheet(null)} onSaved={() => { setBookmarkSheet(null); refresh(); }} />}
      {remindersOpen && <ReminderSheet onClose={() => setRemindersOpen(false)} onChanged={refresh} />}
      {categoriesOpen && <CategoriesModal open onClose={() => setCategoriesOpen(false)} onChanged={refresh} />}
      {schedEdit && <ScheduleEditSheet schedule={schedEdit} day={selected} onClose={() => setSchedEdit(null)} onChanged={refresh} />}
      {dayFull && <DayFullView day={selected} todayKey={todayKey} onClose={() => setDayFull(false)} onEditAppt={(a) => { setDayFull(false); openEdit(a); }} onEditSched={(sc) => { setDayFull(false); setSchedEdit(sc); }} />}
      <PushHintModal open={wishHintOpen} onConfirm={confirmWishHint} />
    </div>
  );
}
