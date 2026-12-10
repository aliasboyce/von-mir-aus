import { resourcesRepo } from '../resources/resourcesRepo';
import { bridgesRepo } from '../bridges/bridgesRepo';
import { networkRepo } from '../safetyNet/networkRepo';
import { routinesRepo } from '../routines/routinesRepo';
import { commCardsRepo } from '../nonverbal/commCardsRepo';
import type { SafetyPlan, WarningTier } from '../../data/types';
import type { TierColorSet } from './tierColorsStore';
import type { PersonalInfo, ClinicWishes } from './personalInfoStore';
import { planTexts } from './planTexts';
import { CLINIC_FIELDS } from './ClinicWishesCard';
import type { RucksackPacked } from './rucksackStore';

interface SafetyPlanPrintViewProps {
  plan: SafetyPlan | null;
  tierLabels: Record<WarningTier, string>;
  tierColors: Record<WarningTier, TierColorSet>;
  warningSignalsLabel: string;
  helpItemsLabel: string;
  /** localized section titles by key (plan.sections[].title is empty) */
  sectionTitles: Record<string, string>;
  parts: { personal: boolean; plan: boolean; clinic: boolean; rucksack?: boolean };
  /** Dokumente & Fotos, die ins PDF sollen (je eine eigene Seite) */
  attachments?: { id: string; title: string; src: string }[];
  rucksack?: { title: string; items: string[]; groups?: { heading?: string; items: string[] }[]; lastPacked?: RucksackPacked } | null;
  /** weitere Rucksäcke, die der Person mit ins PDF sollen (je auf einer eigenen Seite) */
  extraRucksacks?: { id: string; title: string; items: string[]; groups?: { heading?: string; items: string[] }[]; lastPacked?: RucksackPacked }[];
  /** the safety net as a finished picture (data URL) */
  netImage?: string;
  personal: PersonalInfo;
  clinic: ClinicWishes;
  lang: string;
}

const lines = (v?: string) => (v ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

function Value({ text }: { text: string }) {
  const ls = lines(text);
  if (ls.length <= 1) return <p style={{ fontSize: 13, lineHeight: 1.7, margin: '0 0 8px', color: '#2a2a2a' }}>{ls[0] ?? ''}</p>;
  return (
    <ul style={{ margin: '0 0 8px', paddingLeft: 20, listStyleType: 'disc' }}>
      {ls.map((l, i) => (
        <li key={i} style={{ fontSize: 13, lineHeight: 1.7, color: '#2a2a2a' }}>{l}</li>
      ))}
    </ul>
  );
}

function Labeled({ label, value }: { label: string; value?: string }) {
  if (lines(value).length === 0) return null;
  return (
    <div>
      <h3 style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: '#555', marginBottom: 3 }}>{label}</h3>
      <Value text={value ?? ''} />
    </div>
  );
}

const box = { marginBottom: 16, breakInside: 'avoid' as const, background: '#F6F2E9', borderLeft: '6px solid #8A9A7B', borderRadius: 10, padding: '12px 18px 8px' };

const TIER_ORDER: WarningTier[] = ['gelb', 'orange', 'rot'];

/**
 * A genuinely separate document layout, not the live screen with buttons
 * hidden - laid out the way a printed page should read: heading, grouped
 * sections, numbered lists. Always white background regardless of the
 * on-screen black/white toggle (a printed page needs to be readable on
 * paper, not match a screen preference). Deliberately excludes the fixed
 * emergency numbers and "Schnell Hilfe holen" - this document is about
 * the person's own, individual plan, not the general numbers that are
 * the same for everyone.
 */
export function SafetyPlanPrintView({ plan, tierLabels, tierColors, warningSignalsLabel, helpItemsLabel, sectionTitles, parts, personal, clinic, rucksack, extraRucksacks = [], netImage, attachments = [], lang }: SafetyPlanPrintViewProps) {
  if (!plan) return null;
  const T = planTexts(lang);
  const medLine = (m: { name: string; dose?: string; when?: string }) => [m.name, m.dose, m.when].filter((x) => x && x.trim()).join(' · ');
  const regular = (personal.regularMeds ?? []).filter((m) => m.name.trim()).map(medLine);
  const asNeeded = (personal.asNeededMeds ?? []).filter((m) => m.name.trim()).map(medLine);
  const contacts = (personal.contacts ?? []).filter((c) => c.name.trim());
  const personalRows: [string, string | undefined][] = [
    [T.name, personal.name], [T.birthdate, personal.birthdate], [T.address, personal.address],
    [T.allergies, personal.allergies], [T.preconditions, personal.preconditions], [T.diagnoses, personal.diagnoses],
    [T.insurance, personal.insurance], [T.insuranceNumber, personal.insuranceNumber], [T.copay, personal.copayExemption], [T.gdb, personal.gdb], [T.pets, personal.pets],
  ];
  const hasPersonal = personalRows.some(([, v]) => lines(v).length > 0) || regular.length > 0 || asNeeded.length > 0 || contacts.length > 0;
  const showPersonal = parts.personal && hasPersonal;
  const showClinic = parts.clinic && CLINIC_FIELDS.some((k) => lines(clinic[k]).length > 0);
  const showPlan = parts.plan;
  const showRucksack = !!rucksack && parts.rucksack !== false && (rucksack.items.length > 0 || !!rucksack.lastPacked);
  type RucksackPrint = { id: string; title: string; items: string[]; groups?: { heading?: string; items: string[] }[]; lastPacked?: RucksackPacked; main: boolean };
  const rucksacksShown: RucksackPrint[] = [
    ...(showRucksack && rucksack ? [{ id: 'main', ...rucksack, title: T.rucksackTitle, main: true }] : []),
    ...extraRucksacks.filter((x) => x.items.length > 0 || !!x.lastPacked).map((x) => ({ ...x, main: false })),
  ];
  const heading = showPlan ? plan.name : showPersonal ? T.personalTitle.replace(/ \(.*\)$/, '') : showClinic ? T.clinicTitle : attachments.length > 0 && !netImage ? T.attachmentsTitle : rucksacksShown.length > 0 ? rucksacksShown[0].title : T.networkTitle;

  // nur der Rucksack im PDF: keine leere erste Seite davor
  const rucksackAlone = !showPlan && !showPersonal && !showClinic && !netImage && attachments.length === 0;
  const ownCards = commCardsRepo.getAll().filter((c) => !c.isExample);

  function resolveLabel(kind: 'resource' | 'bridge' | 'contact', id: string): string | null {
    if (kind === 'resource') return resourcesRepo.getById(id)?.title ?? null;
    if (kind === 'bridge') return bridgesRepo.getById(id)?.title ?? null;
    return networkRepo.getById(id)?.name ?? null;
  }

  return (
    <div className="print-only" data-print-id="safety-plan" style={{ padding: '36px 32px', color: '#1a1a1a', background: '#ffffff', fontFamily: 'system-ui, sans-serif' }}>
      {showPlan && <div
        aria-hidden="true"
        data-pdf-stripe={`${tierColors.gelb.color},${tierColors.orange.color},${tierColors.rot.color}`}
        style={{
          height: 8,
          borderRadius: 999,
          marginBottom: 18,
          background: `linear-gradient(90deg, ${tierColors.gelb.color}, ${tierColors.orange.color}, ${tierColors.rot.color})`,
        }}
      />}
      <h1 style={{ fontSize: 26, fontWeight: 600, marginBottom: 22 }}>{heading}</h1>

      {showPersonal && (
        <section data-testid="print-personal" style={box}>
          <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10, color: '#333' }}>{T.personalTitle.replace(/ \(.*\)$/, '')}</h2>
          {personalRows.slice(0, 3).map(([l, v]) => <Labeled key={l} label={l} value={v} />)}
          {regular.length > 0 && <Labeled label={T.regularMeds} value={regular.join('\n')} />}
          {asNeeded.length > 0 && <Labeled label={T.asNeededMeds} value={asNeeded.join('\n')} />}
          {personalRows.slice(3, 6).map(([l, v]) => <Labeled key={l} label={l} value={v} />)}
          {contacts.length > 0 && (
            <Labeled
              label={T.contacts}
              value={contacts
                .map((c) => [c.name, c.address, c.phone, c.email].filter((x) => x && x.trim()).join(' · '))
                .join('\n')}
            />
          )}
          {personalRows.slice(6).map(([l, v]) => <Labeled key={l} label={l} value={v} />)}
        </section>
      )}

      {showPlan && TIER_ORDER.map((tier) => {
        const color = tierColors[tier];
        const tierWarnings = plan.warningSignals.filter((w) => w.tier === tier && !w.example);
        const tierHelp = plan.helpItems.filter((h) => h.tier === tier && !h.example);
        const linked = plan.linkedByTier[tier];
        const resourceNames = linked.resourceIds.map((id) => resolveLabel('resource', id)).filter(Boolean) as string[];
        const bridgeNames = linked.bridgeIds.map((id) => resolveLabel('bridge', id)).filter(Boolean) as string[];
        const contactNames = linked.contactIds.map((id) => resolveLabel('contact', id)).filter(Boolean) as string[];
        const routineNames = (linked.routineIds ?? []).map((id) => routinesRepo.getById(id)?.title).filter(Boolean) as string[];
        const allItems = [...tierHelp.map((h) => h.text), ...resourceNames, ...bridgeNames, ...routineNames, ...contactNames];
        if (allItems.length === 0 && tierWarnings.length === 0) return null;

        return (
          <section
            key={tier}
            data-pdf-band={color.color}
            style={{
              marginBottom: 18,
              breakInside: 'avoid',
              background: color.soft,
              border: `1.5px solid ${color.color}`,
              borderLeft: `8px solid ${color.color}`,
              borderRadius: 12,
              padding: '14px 18px 12px',
            }}
          >
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 10, color: color.color, display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ display: 'inline-block', width: 11, height: 11, borderRadius: 999, background: color.color }} />
              {tierLabels[tier]}
            </h2>

            {tierWarnings.length > 0 && (
              <>
                <h3 style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: '#555', marginBottom: 4 }}>
                  {warningSignalsLabel}
                </h3>
                <ul style={{ margin: '0 0 10px', paddingLeft: 20, listStyleType: 'disc' }}>
                  {tierWarnings.map((w) => {
                    const res = w.resourceId ? resourcesRepo.getById(w.resourceId) : undefined;
                    return (
                      <li key={w.id} style={{ fontSize: 13, lineHeight: 1.7, color: '#2a2a2a' }}>
                        {w.text}
                        {res && <span style={{ color: color.color, fontWeight: 600 }}> → {res.title}</span>}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {allItems.length > 0 && (
              <>
                <h3 style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: '#555', marginBottom: 4 }}>
                  {helpItemsLabel.replace('{tier}', tierLabels[tier])}
                </h3>
                <ol style={{ margin: 0, paddingLeft: 20, listStyleType: 'decimal', listStylePosition: 'outside' }}>
                  {allItems.map((text, i) => (
                    <li key={i} style={{ fontSize: 13, lineHeight: 1.7, color: '#2a2a2a', marginBottom: 3 }}>
                      {text}
                    </li>
                  ))}
                </ol>
              </>
            )}
          </section>
        );
      })}

      {showPlan &&
        plan.sections
          .filter((s) => s.items.length > 0)
          .map((section) => (
            <section key={section.key} style={box}>
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10, color: '#333' }}>{sectionTitles[section.key] ?? section.title}</h2>
              <ul style={{ margin: 0, paddingLeft: 20, listStyleType: 'disc', listStylePosition: 'outside' }}>
                {section.items.map((item, i) => (
                  <li key={i} style={{ fontSize: 13, lineHeight: 1.8, color: '#2a2a2a', marginBottom: 4 }}>
                    {item}
                  </li>
                ))}
              </ul>
            </section>
          ))}

      {showPlan && ownCards.length > 0 && (
        <section data-testid="print-commcards" style={box}>
          <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10, color: '#333' }}>🪧 {T.commCardsInPlan}</h2>
          <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
            {ownCards.map((c) => <li key={c.id} style={{ fontSize: 13, lineHeight: 1.8, color: '#2a2a2a', marginBottom: 3 }}>{c.emoji} {c.text}</li>)}
          </ul>
        </section>
      )}

      {netImage && (
        <section data-testid="print-network" style={{ ...box, borderLeft: '6px solid #5F8A7A', breakInside: 'avoid' }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 8, color: '#333' }}>🕸️ {T.networkTitle}</h2>
          <img src={netImage} data-pdf-image="1" alt={T.networkTitle} style={{ display: 'block', width: '100%', maxHeight: '170mm', objectFit: 'contain' }} />
        </section>
      )}

      {showClinic && (
        <section data-testid="print-clinic" style={box}>
          <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10, color: '#333' }}>{T.clinicTitle}</h2>
          {CLINIC_FIELDS.map((k) => (
            <Labeled key={k} label={T[k]} value={clinic[k]} />
          ))}
        </section>
      )}

      {attachments.map((a, ai) => (
        <section
          key={a.id}
          data-testid="print-attachment"
          data-pdf-band="#5F7A9A"
          {...(ai === 0 && !showPlan && !showPersonal && !showClinic && !netImage ? {} : { 'data-pdf-pagebreak': '' })}
          style={{ ...box, borderLeft: '6px solid #5F7A9A', ...(ai === 0 && !showPlan && !showPersonal && !showClinic && !netImage ? {} : { breakBefore: 'page', pageBreakBefore: 'always' as const }), marginTop: 0 }}
        >
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8, color: '#3E5878' }}>📎 {a.title || T.attachmentUntitled}</h2>
          <img src={a.src} data-pdf-image="page" alt={a.title} style={{ display: 'block', width: '100%', maxHeight: '230mm', objectFit: 'contain' }} />
        </section>
      ))}

      {rucksacksShown.map((rucksack, ri) => (
        <section
          key={rucksack.id}
          data-testid={rucksack.main ? 'print-rucksack' : `print-rucksack-${rucksack.id}`}
          data-pdf-band="#D9893D"
          {...(rucksackAlone && ri === 0 ? {} : { 'data-pdf-pagebreak': '' })}
          style={{ ...box, borderLeft: '6px solid #D9893D', ...(rucksackAlone && ri === 0 ? {} : { breakBefore: 'page', pageBreakBefore: 'always' as const }), marginTop: 0 }}
        >
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6, color: '#B5651D' }}>🎒 {rucksack.title}</h2>
          <p style={{ fontSize: 12, color: '#666', margin: '0 0 12px' }}>{T.rucksackTick}</p>
          {(rucksack.groups && rucksack.groups.length > 0 ? rucksack.groups : [{ items: rucksack.items }]).map((g, gi) => (
            <div key={gi} style={{ marginBottom: 10, breakInside: 'avoid' }}>
              {(g as { heading?: string }).heading && <h3 data-pdf-sub="#B5651D" style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: '#B5651D', margin: '6px 0 5px', paddingBottom: 2, borderBottom: '1.5px solid #E8C9A3' }}>{(g as { heading?: string }).heading}</h3>}
              <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
                {g.items.map((x, i) => (
                  <li key={i} data-pdf-check="" style={{ fontSize: 14, lineHeight: 1.5, color: '#2a2a2a', display: 'flex', alignItems: 'flex-start', gap: 10, padding: '4px 0' }}>
                    <span aria-hidden="true" style={{ display: 'inline-block', flexShrink: 0, width: 15, height: 15, marginTop: 3, border: '1.6px solid #444', borderRadius: 3 }} />
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {rucksack.lastPacked && (
            <p style={{ fontSize: 11.5, color: '#666', margin: '10px 0 0', paddingTop: 6, borderTop: '1px solid #E8C9A3' }}>
              {T.rucksackPackedOn} {new Date(rucksack.lastPacked.at).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}: {rucksack.lastPacked.packed.length} {T.rucksackLastSummary}
              {rucksack.lastPacked.notPacked.length > 0 ? ` · ${T.rucksackNot}: ${rucksack.lastPacked.notPacked.join(', ')}` : ''}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}
