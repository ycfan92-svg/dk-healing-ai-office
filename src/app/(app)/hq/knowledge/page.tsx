import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { ACCESS_LEVEL, KNOWLEDGE_CATEGORY, lbl } from "@/lib/hq/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th } from "@/components/ui/table";
import { HqNotInstalled, hqPage, SubNav } from "../hq-ui";
import { KnowledgeForm } from "./knowledge-actions";

export const metadata = { title: "Knowledge Base" };

const STATUS_TONE = { approved: "success", draft: "warning", archived: "neutral" } as const;

export default async function KnowledgePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { loc, T, ready, installed } = await hqPage();
  if (!ready) return <HqNotInstalled loc={loc} installed={installed} />;
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("hq_knowledge_docs").select("id, category, title, division_id, version, status, access_level, valid_until, updated_at").order("updated_at", { ascending: false }).limit(500);
  if (sp.category) q = q.eq("category", sp.category);
  q = sp.status === "all" ? q : q.neq("status", "archived");
  if (sp.q) q = q.ilike("title", `%${sp.q.replace(/[%_]/g, "")}%`);
  const [docs, divisions] = await Promise.all([q, supabase.from("business_divisions").select("id, name").order("sort_order")]);
  const divById = new Map((divisions.data ?? []).map((d) => [d.id, d.name]));
  const list = docs.data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const statusLabel = (s: string) => s === "approved" ? T("已批准", "Approved") : s === "draft" ? T("草稿（待批准）", "Draft (awaiting approval)") : T("已归档", "Archived");

  return (
    <div className="space-y-6">
      <PageHeader title={T("企业知识库", "Knowledge base")}
        description={T("AI 员工只能使用 Founder 已批准的资料，不能自己编造价格、政策或承诺。修改内容会自动保留旧版本，并需要重新批准。",
          "AI staff may only use Founder-approved documents and never invent prices, policies or promises. Edits keep the old version and need approval again.")}
        actions={<KnowledgeForm loc={loc} divisions={divisions.data ?? []} />} />
      <SubNav active={sp.category ? `/hq/knowledge?category=${sp.category}` : "/hq/knowledge"} items={[
        { href: "/hq/knowledge", label: T("全部", "All") },
        ...Object.keys(KNOWLEDGE_CATEGORY).map((k) => ({ href: `/hq/knowledge?category=${k}`, label: lbl(loc, KNOWLEDGE_CATEGORY, k) })),
      ]} />
      {list.length === 0 ? (
        <Card><CardBody className="text-sm text-muted">{T("还没有知识文件。建议先加入：公司资料、各品牌的正式价目表、退款政策、客服 SOP。", "No documents yet. Start with company information, each brand's official price list, refund policy and customer-service SOP.")}</CardBody></Card>
      ) : (
        <Card>
          <Table>
            <thead><tr><Th>{T("标题", "Title")}</Th><Th className="hidden md:table-cell">{T("类别", "Category")}</Th><Th className="hidden md:table-cell">{T("板块", "Division")}</Th><Th className="hidden lg:table-cell">{T("权限", "Access")}</Th><Th className="hidden lg:table-cell">{T("更新", "Updated")}</Th><Th>{T("状态", "Status")}</Th></tr></thead>
            <tbody>
              {list.map((d) => (
                <tr key={d.id} className="hover:bg-surface-2/50">
                  <Td><Link href={`/hq/knowledge/${d.id}`} className="font-medium hover:text-gold">{d.title}</Link><span className="block text-[11px] text-muted">v{d.version}{d.valid_until && d.valid_until < today ? ` · ${T("已过期", "Expired")}` : ""}</span></Td>
                  <Td className="hidden md:table-cell text-muted">{lbl(loc, KNOWLEDGE_CATEGORY, d.category)}</Td>
                  <Td className="hidden md:table-cell text-muted">{d.division_id ? divById.get(d.division_id) : T("全公司", "Company")}</Td>
                  <Td className="hidden lg:table-cell text-muted">{lbl(loc, ACCESS_LEVEL, d.access_level)}</Td>
                  <Td className="hidden lg:table-cell text-muted">{formatDate(d.updated_at)}</Td>
                  <Td><Badge tone={STATUS_TONE[d.status as keyof typeof STATUS_TONE] ?? "neutral"}>{statusLabel(d.status)}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
      <p className="text-xs text-muted"><Link href={sp.status === "all" ? "/hq/knowledge" : "/hq/knowledge?status=all"} className="hover:text-gold">{sp.status === "all" ? T("隐藏已归档", "Hide archived") : T("显示已归档", "Show archived")}</Link></p>
    </div>
  );
}
