import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";

/** Placeholder for modules planned in a later phase. Shows the plan, never fake data. */
export function ComingSoon({ title, phase, points, phaseLabel }: { title: string; phase: 2 | 3; points: string[]; phaseLabel: string }) {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={<span className="flex items-center gap-3">{title}<Badge tone="gold">{phaseLabel}</Badge></span>} />
      <Card>
        <CardBody>
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted">{points.map((p) => <li key={p}>{p}</li>)}</ul>
        </CardBody>
      </Card>
      <p className="mt-3 text-xs text-muted">Phase {phase}</p>
    </div>
  );
}
