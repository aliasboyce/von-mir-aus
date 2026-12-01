import { Link, useNavigate } from 'react-router-dom';
import { X, Compass, ShieldCheck, Users, ChevronLeft, Phone, Mail, Share2, MessageSquareOff, Sun, Moon } from 'lucide-react';
import { useCrisisDark, useCrisisDarkClass } from './crisisTheme';
import { useSettings } from '../../state/SettingsContext';
import { useT } from '../../i18n';
import { GroundingOverlay } from '../../components/companion/GroundingOverlay';import { useState } from 'react';
import { safetyPlansRepo } from '../safetyPlan/safetyPlansRepo';
import { networkRepo } from '../safetyNet/networkRepo';
import { EmergencyCard } from './EmergencyCard';
import { PlanShareSheet } from '../safetyPlan/PlanShareSheet';
import { useL } from '../projects/useL';
import { RucksackPlayer } from '../safetyPlan/RucksackPlayer';
import { getRucksackList } from '../safetyPlan/rucksackStore';
import { CrisisPlanView } from '../crisis/CrisisPlanView';
import { CommCardsShortcut } from '../nonverbal/CommCardsShortcut';
import { StatusPanel } from '../nonverbal/StatusPanel';

/**
 * Deliberately the opposite of every other page in this app visually:
 * plain white background, near-black text, solid high-contrast
 * buttons, almost no color or decoration. Not a "calming dark mode" —
 * a neutral, clinical, unmistakably different mode, closer to an
 * emergency information sheet than to the rest of the app's warm
 * palette. Fewer choices, larger touch targets, no tracking, no
 * check-in prompt, no companion chatter, nothing to read that isn't
 * load-bearing. If someone is here, the app should ask nothing of
 * them — just point at the few things that might genuinely help right
 * now, and make leaving just as easy as arriving.
 *
 * Section 6 of the "Verbinden, glätten" brief — the safety plan and
 * network buttons used to navigate straight to the normal, colorful
 * app pages, which meant tapping either one silently ended the crisis
 * mode context entirely. Both now open an in-place summary view,
 * styled the same way as the rest of this page, reading the exact
 * same underlying data (never a second copy) — leaving crisis mode
 * only ever happens via the explicit X button.
 */
export function CrisisModePage() {
  const t = useT();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [groundingOpen, setGroundingOpen] = useState(false);
  const [view, setView] = useState<'main' | 'plan' | 'network' | 'words'>('main');
  const [shareOpen, setShareOpen] = useState(false);
  const [rucksackOpen, setRucksackOpen] = useState(false);
  const { L } = useL();
  const crisisTheme = useCrisisDark();
  useCrisisDarkClass(crisisTheme.dark);

  const [activePlanId, setActivePlanId] = useState<string | undefined>();
  const allPlans = safetyPlansRepo.getAll();
  const rawPlan = allPlans.find((p) => p.id === activePlanId) ?? allPlans[0];
  // marked examples are suggestions, not the person's own plan
  const rucksack = getRucksackList();
  const contacts = networkRepo.getAll().filter((c) => c.category === 'person' && !c.isExample);

  if (view === 'plan') {
    return (
      <div className="min-h-screen flex flex-col px-6 py-8 cm-bg">
        <BackHeader onBack={() => setView('main')} label={t.crisisMode.safetyPlanCta} />
        {rucksack && rucksack.items.some((i) => !i.heading) && (
          <button
            onClick={() => setRucksackOpen(true)}
            className="flex items-center gap-3 px-5 py-4 rounded-[12px] border-2 cm-border cm-fg text-[17px] font-medium text-left mt-3 cm-hover-5"
            data-testid="crisis-rucksack"
          >
            <span className="text-[26px]" aria-hidden="true">🎒</span>
            <span className="flex-1 min-w-0">
              <span className="block">{L('Notfallrucksack durchgehen', 'Go through the emergency backpack')}</span>
              <span className="block text-[13px] font-normal cm-fg-65">{L('Punkt für Punkt – danach geht es hier weiter.', 'One item at a time – then you are back here.')}</span>
            </span>
          </button>
        )}
        <div className="mt-3"><CommCardsShortcut crisis /></div>
        <button onClick={() => setView('words')} className="w-full flex items-center gap-3 px-5 py-4 rounded-[12px] border-2 cm-border cm-fg text-[17px] font-medium text-left cm-hover-5 mt-3" data-testid="crisis-status-from-plan">
          <span className="text-[24px]" aria-hidden="true">📨</span>{L('Status senden', 'Send a status')}
        </button>
        <div className="flex-1 overflow-y-auto">
          <CrisisPlanView planId={rawPlan?.id} onPick={setActivePlanId} />
        </div>
        {rawPlan && (
          <button
            onClick={() => setShareOpen(true)}
            className="flex items-center justify-center gap-3 px-5 py-4 rounded-[12px] cm-solid text-[17px] font-medium mt-5"
            data-testid="crisis-share-plan"
          >
            <Share2 size={22} className="flex-shrink-0" />
            {L('Plan verschicken', 'Send plan')}
          </button>
        )}
        {rawPlan && <p className="text-[12.5px] cm-fg-60 text-center mt-1.5">{L('Als PDF, per Mail, WhatsApp, AirDrop …', 'As PDF, by e-mail, WhatsApp, AirDrop …')}</p>}
        <Link to="/sicherheit/plan" className="text-[14px] cm-fg-70 underline mt-5">
          {t.crisisMode.openFullPlanLink}
        </Link>
        {rawPlan && <PlanShareSheet plan={rawPlan} open={shareOpen} onClose={() => setShareOpen(false)} />}
        {rucksackOpen && <RucksackPlayer onClose={() => setRucksackOpen(false)} />}
      </div>
    );
  }

  if (view === 'words') {
    return (
      <div className="min-h-screen flex flex-col px-6 py-8 cm-bg" data-testid="crisis-words">
        <BackHeader onBack={() => setView('main')} label={L('Ohne Sprechen', 'Without speaking')} />
        <div className="mt-2"><CommCardsShortcut crisis /></div>
        <p className="text-[13px] uppercase tracking-wide cm-fg-60 mt-6 mb-2">{L('Status an Vertraute senden', 'Send a status to trusted people')}</p>
        <div className="flex-1 overflow-y-auto pb-6"><StatusPanel crisis /></div>
      </div>
    );
  }

  if (view === 'network') {
    return (
      <div className="min-h-screen flex flex-col px-6 py-8 cm-bg">
        <BackHeader onBack={() => setView('main')} label={t.crisisMode.reachSomeoneCta} />
        {contacts.length === 0 ? (
          <p className="text-[15px] cm-fg-70 leading-relaxed mt-4">{t.crisisMode.noContactsYet}</p>
        ) : (
          <div className="flex flex-col gap-3 mt-2 flex-1 overflow-y-auto">
            {contacts.map((c) => (
              <div key={c.id} className="border-2 cm-border-15 rounded-[12px] p-4">
                <p className="text-[16px] cm-fg font-medium mb-1">{c.name}</p>
                {c.role && <p className="text-[13px] cm-fg-60 mb-2">{c.role}</p>}
                <div className="flex flex-col gap-1">
                  {c.phone && (
                    <a href={`tel:${c.phone}`} className="flex items-center gap-2 text-[15px] cm-fg">
                      <Phone size={15} /> {c.phone}
                    </a>
                  )}
                  {c.email && (
                    <a href={`mailto:${c.email}`} className="flex items-center gap-2 text-[15px] cm-fg">
                      <Mail size={15} /> {c.email}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <Link to="/sicherheit/netzwerk" className="text-[14px] cm-fg-70 underline mt-6">
          {t.crisisMode.openFullNetworkLink}
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col px-6 py-8 cm-bg">
      <div className="flex items-center justify-between" style={{ marginTop: 'max(0px, env(safe-area-inset-top))' }}>
        <button
          onClick={() => crisisTheme.setMode(crisisTheme.dark ? 'light' : 'dark')}
          aria-label={crisisTheme.dark ? L('Hell stellen', 'Switch to light') : L('Dunkel stellen', 'Switch to dark')}
          aria-pressed={crisisTheme.dark}
          className="h-11 px-3.5 rounded-full flex items-center gap-2 cm-fg border-2 cm-border cm-hover-solid text-[14px]"
          data-testid="crisis-theme-toggle"
        >
          {crisisTheme.dark ? <Sun size={18} /> : <Moon size={18} />}
          {crisisTheme.dark ? L('Hell', 'Light') : L('Dunkel', 'Dark')}
        </button>
        <button
          onClick={() => navigate('/')}
          aria-label={t.common.close}
          className="w-11 h-11 rounded-full flex items-center justify-center cm-fg border-2 cm-border cm-hover-solid"
        >
          <X size={24} />
        </button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center text-center max-w-[340px] mx-auto w-full mt-6">
        <p className="text-[24px] cm-fg leading-relaxed mb-2 font-medium">{t.crisisMode.title}</p>
        <p className="text-[16px] cm-fg-80 leading-relaxed mb-10">{t.crisisMode.subtitle}</p>

        <div className="flex flex-col gap-3 w-full">
          <button
            onClick={() => setGroundingOpen(true)}
            className="flex items-center gap-3 px-5 py-4 rounded-[12px] cm-solid text-[17px] font-medium"
          >
            <Compass size={24} className="flex-shrink-0" />
            {t.crisisMode.groundingCta}
          </button>
          <button
            onClick={() => setView('plan')}
            className="flex items-center gap-3 px-5 py-4 rounded-[12px] cm-solid text-[17px] font-medium"
          >
            <ShieldCheck size={24} className="flex-shrink-0" />
            {t.crisisMode.safetyPlanCta}
          </button>
          <button
            onClick={() => setView('words')}
            className="flex items-center gap-3 px-5 py-4 rounded-[12px] cm-solid text-[17px] font-medium"
            data-testid="crisis-words-btn"
          >
            <MessageSquareOff size={24} className="flex-shrink-0" />
            {L('Ohne Sprechen: Karten & Status', 'Without speaking: cards & status')}
          </button>
          <button
            onClick={() => setView('network')}
            className="flex items-center gap-3 px-5 py-4 rounded-[12px] cm-solid text-[17px] font-medium"
          >
            <Users size={24} className="flex-shrink-0" />
            {t.crisisMode.reachSomeoneCta}
          </button>
        </div>

        <EmergencyCard en={settings.language === 'en'} />
      </div>

      <p className="text-[13px] cm-fg-60 text-center leading-relaxed mt-6 font-medium">{t.crisisMode.riskBoundaryNote}</p>
      <p className="text-[14px] cm-fg-70 text-center leading-relaxed mt-3 border-t-2 cm-border-15 pt-5">{t.crisisMode.footer}</p>

      {groundingOpen && <GroundingOverlay onClose={() => setGroundingOpen(false)} />}
    </div>
  );
}

function BackHeader({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <button onClick={onBack} aria-label="Zurück" className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center cm-fg cm-hover-5">
        <ChevronLeft size={22} />
      </button>
      <p className="text-[18px] cm-fg font-medium">{label}</p>
    </div>
  );
}
