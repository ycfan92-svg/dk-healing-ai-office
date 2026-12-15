import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { ACCESS_LEVEL, KNOWLEDGE_CATEGORY, lbl } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HqNotInstalled, hqPage } from "../../hq-ui";
import { KnowledgeForm, KnowledgeStatusButtons } from "../knowledge-actions";

export const metadata = { title: "Knowledge document" };

export default async function KnowledgeDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { s, loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [doc, versions, divisions] = await Promise.all([
    supabase.from("hq_knowledge_docs").select("*").eq("id", id).maybeSingle(),
    supabase.from("hq_knowledge_versions").select("id, version, title, body, status, changed_at").eq("doc_id", id).order("version", { ascending: false }).limit(50),
    supabase.from("business_divisions").select("id, name").order("sort_order"),
  ]);
  const d = doc.data;
  if (!d) notFound();
  const division = (divisions.data ?? []).find((x) => x.id === d.division_id);
  const tone = d.status === "approved" ? "success" : d.status === "draft" ? "warning" : "neutral";
  const statusLabel = d.status === "approved" ? T("已批准 · AI 可使用", "Approved · usable by AI") : d.status === "draft" ? T("草稿 · 等待 Founder 批准", "Draft · awaiting Founder approval") : T("已归档", "Archived");

  return (
    <div className="space-y-6">
      <Link href="/hq/knowledge" className="inline-flex items-center gap-1 text-xs text-muted hover:text-gold"><ArrowLeft className="size-3" />{T("企业知识库", "Knowledge base")}</Link>
      <PageHeader title={d.title}
        description={`${lbl(loc, KNOWLEDGE_CATEGORY, d.category)} · ${division?.name ?? T("全公司", "Whole company")} · v${d.version}`}
        actions={<div className="flex flex-wrap gap-2"><KnowledgeForm loc={loc} doc={d} divisions={divisions.data ?? []} /><KnowledgeStatusButtons loc={loc} id={d.id} status={d.status} isOwner={s.role === "owner"} /></div>} />
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge tone={tone}>{statusLabel}</Badge>
        <Badge tone="neutral">{T("权限：", "Access: ")}{lbl(loc, ACCESS_LEVEL, d.access_level)}</Badge>
        {d.valid_until && <Badge tone={d.valid_until < new Date().toISOString().slice(0, 10) ? "danger" : "neutral"}>{T("有效期至 ", "Valid until ")}{formatDate(d.valid_until)}</Badge>}
        {d.approved_at && <Badge tone="neutral">{T("批准于 ", "Approved ")}{formatDateTime(d.approved_at)}</Badge>}
      </div>
      <Card>
        <CardBody>
          {d.body ? <div className="whitespace-pre-wrap text-sm leading-relaxed">{d.body}</div> : <p className="text-sm text-muted">{T("还没有内容。", "No content yet.")}</p>}
          {d.source && <p className="mt-4 text-xs text-muted">{T("来源：", "Source: ")}{d.source}</p>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={T("版本记录", "Version history")} />
        <CardBody>
          {(versions.data ?? []).length === 0 ? <p className="text-sm text-muted">{T("这是第一版。", "This is the first version.")}</p> : (
            <ul className="space-y-3">
              {(versions.data ?? []).map((v) => (
                <li key={v.id} className="rounded-lg bg-surface-2/50 p-3 text-sm">
                  <details>
                    <summary className="cursor-pointer"><b>v{v.version}</b> · {v.title} <span className="text-xs text-muted">· {formatDateTime(v.changed_at)}</span></summary>
                    <div className="mt-2 whitespace-pre-wrap text-xs text-muted">{v.body || "—"}</div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
