import { useMemo, useState } from 'react';
import { IconPlus, IconCircleCheck, IconStar } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor } from '@/config/plan';
import { LOOKUP_OPTIONS } from '@/types/app';
import { lookupKey, formatDate } from '@/lib/formatters';
import { tx, appLabel } from '@/i18n';
import { useClock, gruss, undoToast } from '@/lib/polish';
import { Button } from '@/components/ui/button';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { KanbanWidget, type KanbanCard, type KanbanColumn } from '@/components/widgets/KanbanWidget';

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { testeintraege } = data;
  const crud = useEntityCrud(data);
  const clock = useClock();
  const [onlyPassed, setOnlyPassed] = useState(false);

  const columns = useMemo<KanbanColumn[]>(
    () => (LOOKUP_OPTIONS['testeintraege']?.['status'] ?? []).map(o => ({ key: o.key, label: o.label })),
    [],
  );

  const passed = testeintraege.filter(r => r.fields.bestanden === true);
  const rated = testeintraege.filter(r => typeof r.fields.bewertung === 'number');
  const avg = rated.length
    ? rated.reduce((s, r) => s + (r.fields.bewertung ?? 0), 0) / rated.length
    : null;

  const shown = onlyPassed ? passed : testeintraege;
  const cards: KanbanCard[] = shown.map(r => {
    const status = lookupKey(r.fields.status) ?? columns[0]?.key ?? '';
    return {
      id: `testeintrag:${r.record_id}`,
      column: status,
      title: r.fields.titel ?? tx('Ohne Titel'),
      subtitle: r.fields.testdatum ? formatDate(r.fields.testdatum) : undefined,
      tone: r.fields.bestanden ? 'success' : status === 'in_arbeit' ? 'primary' : 'default',
    };
  });

  const open = testeintraege
    .filter(r => lookupKey(r.fields.status) !== 'abgeschlossen')
    .sort((a, b) => (a.fields.testdatum ?? '9999').localeCompare(b.fields.testdatum ?? '9999'));

  const openCount = testeintraege.filter(r => lookupKey(r.fields.status) === 'offen').length;
  const nextOpen = open[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold truncate">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">
            {nextOpen
              ? tx`${openCount} offene Tests — als Nächstes: ${nextOpen.fields.titel ?? ''}`
              : tx('Alle Tests sind abgeschlossen — lege einen neuen Testeintrag an.')}
          </p>
        </div>
        {crud.testeintraege.canWrite && (
          <Button onClick={() => crud.testeintraege.openCreate({ status: 'offen' })}>
            <IconPlus size={16} className="shrink-0" />
            <span>{tx('Neuer Test')}</span>
          </Button>
        )}
      </div>

      <DashboardGrid
        variant="wide"
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Bestanden')}
              value={passed.length}
              icon={<IconCircleCheck size={16} className="text-muted-foreground" />}
              tone={passed.length > 0 ? 'success' : 'default'}
              onClick={() => setOnlyPassed(v => !v)}
              active={onlyPassed}
            />
            <StatStripItem
              title={tx('Ø Bewertung')}
              value={avg === null ? tx('Noch keine') : avg.toFixed(1)}
              icon={<IconStar size={16} className="text-muted-foreground" />}
            />
          </StatStrip>
        }
        aside={
          <WorkList
            title={tx('Als Nächstes zu testen')}
            items={open.map(r => {
              const go = flowActionFor('testeintraege', 'status', r.record_id, 'abgeschlossen');
              return {
                id: r.record_id,
                title: r.fields.titel ?? tx('Ohne Titel'),
                secondLine: (
                  <>
                    <span className="font-medium">{r.fields.status?.label}</span>
                    <span className="text-muted-foreground"> · {r.fields.testdatum ? formatDate(r.fields.testdatum) : tx('Kein Datum')}</span>
                  </>
                ),
                action: go ? { label: tx('Abschließen'), onClick: go } : undefined,
              };
            })}
            onItemClick={id => {
              const rec = testeintraege.find(r => r.record_id === id);
              if (rec) crud.testeintraege.openDetail(rec);
            }}
            empty={{
              text: tx('Nichts offen — alles abgeschlossen.'),
              action: crud.testeintraege.canWrite
                ? { label: tx('Neuer Test'), onClick: () => crud.testeintraege.openCreate({ status: 'offen' }) }
                : undefined,
            }}
          />
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={columns}
            onCardClick={card => {
              const rec = testeintraege.find(r => r.record_id === card.id.split(':')[1]);
              if (rec) crud.testeintraege.openDetail(rec);
            }}
            onCardMove={(cardId, newColumn) => {
              const rid = cardId.split(':')[1] ?? '';
              if (newColumn === 'abgeschlossen') {
                const go = flowActionFor('testeintraege', 'status', rid, 'abgeschlossen');
                if (go) { go(); undoToast(tx('Ablauf „Test abschließen“ geöffnet')); }
                return tx('Im Ablauf „Test abschließen“ bestätigen');
              }
              return tx('Status bitte im Eintrag bearbeiten');
            }}
            onAddCard={column => crud.testeintraege.openCreate({ status: column })}
          />
        }
      />
      {crud.surfaces}
    </div>
  );
}
