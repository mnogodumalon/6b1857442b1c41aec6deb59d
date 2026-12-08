/**
 * useTestAbschliessenFlow — the plumbing of the flow « Test abschließen », generated from the plan.
 *
 * Changes `testeintraege`: the record to change is picked (`flow.pick('testeintraege')`), the form is prefilled with its values; asks `bestanden`, `bewertung`, `bemerkungen`, `testdatum`; sets `status` itself.
 * The hook OWNS: the form(s) with exactly these fields and the plan's required
 * ingredients, one record search per picked field (columns and filter from
 * the plan), and the submit plan with its fixed and derived values. A page
 * that only calls `flow.submit.run()` cannot write a field the plan does not
 * know — there is no way to spell it.
 *
 * YOU decide what a person notices, through the options:
 *   steps     which wizard step asks which field (default: one step per pick,
 *             then one for the typed fields, then "Prüfen" = step 3)
 *   items     how a search hit is displayed per pick (title, subtitle, status …)
 *   initial   prefills for typed fields
 *   messages  the sentence for an empty required field, per field
 *
 *   const flow = useTestAbschliessenFlow({
 *     steps: { testeintraege: 1, bestanden: 2, bewertung: 2, bemerkungen: 2, testdatum: 2 },
 *     items: { testeintraege: r => ({ id: r.id, title: fieldText(r, 'titel') }) },
 *   });
 *   <IntentWizardShell forms={flow.forms} draftKey={flow.draftKey} …>
 *     // the record this flow changes: <EntitySelectStep {...flow.picks.testeintraege.select} {...flow.pick('testeintraege')} />
 *     <Bound form={flow.forms.testeintraege} name="bestanden" />
 *     <Bound form={flow.forms.testeintraege} name="bewertung" />
 *     <Bound form={flow.forms.testeintraege} name="bemerkungen" />
 *     <Bound form={flow.forms.testeintraege} name="testdatum" />
 *     <StepNav onNext={() => flow.validateStep(n)} />
 *     {!flow.submit.done && <SummaryStep forms={flow.formList} submit={flow.submit} />}
 *     {flow.submit.result && <SuccessStep result={flow.submit.result} forms={flow.formList} submit={flow.submit} />}
 *   </IntentWizardShell>
 */
import { useEffect, useState } from 'react';
import {
  useStepForm, useJourneySubmit, useRecordSearch,
  fieldText, fieldLookup, fieldLookups, fieldNumber, fieldDate, fieldRef,
  todayIso, nowIso, isEmptyValue, policyFixedValue, withPickPolicy, usePolicyVersion,
  type StepForm, type JourneyRecord, type RefContext, type SelectItemLike, type FormValues, type PlanStep, type SummaryItem,} from '@/lib/journey';
import { servicePort } from '@/services/journeyPort';
import { pickHint, whereSentence, type PickWhere } from '@/lib/journey/policy';
import { labelOf, optionsOf, type EntityKey } from '@/lib/journey/rules';
import { entityLabel } from '@/lib/journey/rules';
export type TestAbschliessenFieldKey = 'bemerkungen' | 'bestanden' | 'bewertung' | 'testdatum' | 'testeintraege';

export interface TestAbschliessenForms {
  testeintraege: StepForm<'testeintraege'>;
}

// Alias so the option generics stay readable.
type Key = TestAbschliessenFieldKey;

export interface TestAbschliessenFlowOptions {
  /** field → wizard step that asks it; drives „Ändern“ links and answer chips. */
  steps?: Partial<Record<Key, number>>;
  initial?: Partial<Record<Key, unknown>>;
  messages?: Partial<Record<Key, string>>;
  /** How a search hit reads — the card's title/subtitle/status per pick. */
  items?: {
    testeintraege?: (record: JourneyRecord, ctx: RefContext) => SelectItemLike;
  };
}

const DEFAULT_STEPS: Record<string, number> = {"bemerkungen": 2, "bestanden": 2, "bewertung": 2, "testdatum": 2, "testeintraege": 1};
export const TESTABSCHLIESSEN_REVIEW_STEP = 3;

function fromPick<T>(pick: { recordOf(id: string): JourneyRecord | undefined }, form: StepForm, field: string, read: (r: JourneyRecord) => T): T | undefined {
  const id = form.get(field);
  const rec = typeof id === 'string' && id ? pick.recordOf(id) : undefined;
  return rec ? read(rec) : undefined;
}
function isoDaysFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Returns T, not Partial<T>: a Record's index signature is already "maybe
// absent", and Partial<Record<string, string>> does not assign to the
// Record<string, string> useStepForm wants (tsc, live 23.09.2026 — eight
// errors, one per hook, caught only in the sandbox build).
function only<T extends Record<string, unknown>>(obj: T | undefined, keys: string[]): T | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out as T;
}

function hasValues(form: StepForm): boolean {
  return form.keys.some(k => !isEmptyValue(form.values[k]));
}

export function useTestAbschliessenFlow(options: TestAbschliessenFlowOptions = {}) {
  const steps = { ...DEFAULT_STEPS, ...(options.steps ?? {}) } as Record<string, number>;
  const [testeintraegeTargetId, setTesteintraegeTargetId] = useState<string | null>(null);
  const testeintraege = useStepForm('testeintraege', {
    fields: ["bestanden", "bewertung", "bemerkungen", "testdatum"],
    steps: only(steps, ["bestanden", "bewertung", "bemerkungen", "testdatum"]) as Record<string, number>,
    initial: only(options.initial as FormValues | undefined, ["bestanden", "bewertung", "bemerkungen", "testdatum"]),
    messages: only(options.messages as Record<string, string> | undefined, ["bestanden", "bewertung", "bemerkungen", "testdatum"]),
  });
  const forms: TestAbschliessenForms = { testeintraege };
  // the editor of a list is not a record of its own: the review and the success
  // page read the entries (PlanStep.review), never the half-filled editor
  const formList: StepForm[] = [testeintraege];
  // The owner's rules after the build (intent-policies.json): a fixed value
  // for a field this flow sets itself, a narrower or wider pick — read at
  // render time, so a change works on the running application.
  usePolicyVersion();
  const searches = {
    testeintraege: useRecordSearch(servicePort, 'testeintraege', withPickPolicy('testeintraege', {
      searchFields: ["titel"] as never,
      filter: "r.v_status != 'abgeschlossen'",
      where: (r: JourneyRecord) => (fieldLookup(r, "status")?.key ?? null) !== "abgeschlossen",
      toItem: options.items?.testeintraege as never,
    })),
  };
  // Whether a pick offers „Neu anlegen“ is the plan's call: off for the record
  // this flow changes, for multi picks, for a catalogue entity and for an
  // entity with its own flow. The page spreads `.select` and writes no `create=`.
  // what the person sees under the search field: the rule that narrows the
  // pick (the owner's, else the plan's) — and the link that changes it
  const hintFor = (key: string, entity: EntityKey, planned: PickWhere | null) => pickHint(key, planned,
    w => whereSentence(w, f => labelOf(entity, f), (f, v) => optionsOf(entity, f).find(o => o.key === String(v))?.label ?? String(v)),
    `#/verwaltung/anwendung?line=intent:test-abschliessen:read:${entity}`);
  // a fixed value the flow sets itself, as a review row with the link that changes it
  const setting = (entity: EntityKey, field: string, value: unknown): SummaryItem => ({
    key: `setting:${entity}.${field}`, label: labelOf(entity, field),
    value: optionsOf(entity, field).find(o => o.key === String(value))?.label ?? String(value ?? ''),
    href: `#/verwaltung/anwendung?line=intent:test-abschliessen:write:${entity}.${field}`,
  });
  const picks = {
    testeintraege: { ...searches.testeintraege, select: { ...searches.testeintraege.select, create: false as boolean, hint: hintFor('testeintraege', 'testeintraege', {"conditions": [{"field": "status", "op": "ne", "value": "abgeschlossen"}], "mode": "all"} as PickWhere | null) } },
  };

  const plan: PlanStep[] = [
    {
      key: 'testeintraege', entity: 'testeintraege', form: testeintraege, primary: true,
      updates: () => testeintraegeTargetId ?? undefined,
      // the review names the record this step changes; "Ändern" leads back to its pick
      target: () => testeintraegeTargetId
        ? { key: 'target:testeintraege', label: entityLabel('testeintraege'), value: picks.testeintraege.labelOf(testeintraegeTargetId) ?? testeintraegeTargetId, step: steps.testeintraege }
        : undefined,
      values: (): FormValues => ({
        status: policyFixedValue('testeintraege', 'status') ?? "abgeschlossen",
      }),

      // the review shows what this step sets itself — changeable on „Deine Anwendung“, not here
      settings: () => [setting('testeintraege', 'status', policyFixedValue('testeintraege', 'status') ?? "abgeschlossen")],

      // the planner's assumptions that first act here — shown once with „Passt“ / „ändern“
      notices: () => [{"assumed": "vom Tester best\u00e4tigt", "id": "abschluss-testdatum", "question": "Welches Testdatum gilt beim Abschlie\u00dfen eines Tests?"}],
    },
  ];

  const submit = useJourneySubmit(servicePort, plan, { draftKey: 'test-abschliessen' });

  /** The record(s) this flow CHANGES: picked through {...flow.picks.<entity>.select} {...flow.pick('<entity>')};
   *  picking prefills the form with the record's current values, and the plan step updates that record. */
  const targets = {
    testeintraege: {
      selectedId: testeintraegeTargetId,
      onSelect: (id: string) => {
        setTesteintraegeTargetId(id);
        const rec = picks.testeintraege.recordOf(id);
        if (rec) testeintraege.reset({ bestanden: rec.fields["bestanden"] === true, bewertung: fieldNumber(rec, "bewertung"), bemerkungen: fieldText(rec, "bemerkungen"), testdatum: fieldDate(rec, "testdatum"), });
      },
      get record(): JourneyRecord | undefined { return testeintraegeTargetId ? picks.testeintraege.recordOf(testeintraegeTargetId) : undefined; },
    },
  };
  // Opened for one record — `#/intents/test-abschliessen?record=<id>`, the dashboard's
  // flowActionFor(): that record is the one to change. Loaded, taken into the
  // pick and selected — when this flow may change it at all (the pick's rule).
  const [linkedId] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('record'));
  useEffect(() => {
    if (!linkedId) return;
    let on = true;
    void servicePort.get('testeintraege', linkedId).then(rec => {
      if (!on || !rec || !((r: JourneyRecord) => (fieldLookup(r, "status")?.key ?? null) !== "abgeschlossen")(rec)) return;
      picks.testeintraege.adopt(rec);
      targets.testeintraege.onSelect(rec.id);
    }).catch(() => undefined);
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, [linkedId]);
  /** Props for a single-record pick step: {...flow.picks.x.select} {...flow.pick('x')} */
  const pick = (field: TestAbschliessenFieldKey) => {
    if (field in targets) {
      const t = targets[field as keyof typeof targets];
      return { selectedId: t.selectedId, onSelect: t.onSelect };
    }
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return {
      selectedId: (typeof owner.get(field) === 'string' ? (owner.get(field) as string) : null) || null,
      // `field as never` collapsed the conditional SetArgs<E, never> to never and
      // no argument was assignable any more (tsc, live 23.09.2026); widen `set`
      // itself instead — the label stays a required third argument.
      onSelect: (id: string) => (owner.set as (k: string, v: unknown, l?: string) => void)(field, id, search?.labelOf(id)),
    };
  };
  /** Props for a multi-record pick step: {...flow.picks.x.select} {...flow.pickMany('x')} */
  const pickMany = (field: TestAbschliessenFieldKey) => {
    const owner = formList.find(f => f.keys.includes(field)) ?? formList[0];
    const search = (picks as Record<string, { labelOf(id: string): string | undefined }>)[field];
    return owner.records(field, id => search?.labelOf(id));
  };
  /** Validate every field the wizard asks in step `n` — for StepNav.onNext. */
  const validateStep = (n: number): boolean =>
    formList.every(f => f.validate(f.keys.filter(k => steps[k] === n)))    && Object.entries(targets).every(([k, t]) => steps[k] !== n || !!t.selectedId);
  const reset = () => { submit.reset(); formList.forEach(f => f.reset()); setTesteintraegeTargetId(null); };

  return {
    slug: 'test-abschliessen' as const,
    draftKey: 'test-abschliessen' as const,
    entity: 'testeintraege' as const,
    form: testeintraege,
    forms, formList, picks, submit, steps, targets,    reviewStep: TESTABSCHLIESSEN_REVIEW_STEP,
    pick, pickMany, validateStep, reset,
    // the door the hook reads through — for what it does not own: availability
    // (useOccupancy(flow.port, …)), a count (useRecordCount(flow.port, …)). A page
    // importing servicePort next to the hook fails gate 3 (fewo 05.10.2026: the
    // gate taught useOccupancy(servicePort, …) and forbade servicePort at once)
    port: servicePort,
  };
}

export type TestAbschliessenFlow = ReturnType<typeof useTestAbschliessenFlow>;
