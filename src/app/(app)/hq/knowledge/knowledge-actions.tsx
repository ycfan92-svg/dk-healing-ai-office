"use client";
import { ActionButton } from "@/components/action-button";
import { ACCESS_LEVEL, KNOWLEDGE_CATEGORY, lbl, tx, type Loc } from "@/lib/hq/labels";
import { saveKnowledge, setKnowledgeStatus } from "../actions";

type Doc = { id: string; category: string; title: string; body: string; division_id: string | null; source: string | null; access_level: string; valid_until: string | null };

export function KnowledgeForm({ loc, doc, divisions }: { loc: Loc; doc?: Doc; divisions: { id: string; name: string }[] }) {
  const T = tx(loc);
  return (
    <ActionButton size="sm" variant={doc ? "outline" : "gold"}
      confirm={{ title: doc ? T("编辑知识文件", "Edit knowledge document") : T("新增知识文件", "New knowledge document"), description: doc ? T("修改内容后版本号会 +1，并需要 Founder 重新批准，AI 才会使用。", "Changing content bumps the version and needs Founder approval again before AI uses it.") : undefined }}
      extra={[
        { name: "title", label: T("标题", "Title"), required: true, defaultValue: doc?.title },
        { name: "category", label: T("类别", "Category"), type: "select", required: true, defaultValue: doc?.category ?? "company", options: Object.keys(KNOWLEDGE_CATEGORY).map((k) => ({ value: k, label: lbl(loc, KNOWLEDGE_CATEGORY, k) })) },
        { name: "division_id", label: T("品牌板块（选填）", "Division (optional)"), type: "select", defaultValue: doc?.division_id ?? "", options: [{ value: "", label: T("全公司", "Whole company") }, ...divisions.map((d) => ({ value: d.id, label: d.name }))] },
        { name: "access_level", label: T("谁可以看", "Who can see it"), type: "select", required: true, defaultValue: doc?.access_level ?? "management", options: Object.keys(ACCESS_LEVEL).map((k) => ({ value: k, label: lbl(loc, ACCESS_LEVEL, k) })) },
        { name: "body", label: T("内容", "Content"), type: "textarea", defaultValue: doc?.body },
        { name: "source", label: T("来源（选填）", "Source (optional)"), defaultValue: doc?.source ?? "" },
        { name: "valid_until", label: T("有效期至（选填）", "Valid until (optional)"), type: "date", defaultValue: doc?.valid_until ?? "" },
      ]}
      action={(v) => saveKnowledge(doc?.id ?? null, v)}>
      {doc ? T("编辑", "Edit") : T("新增文件", "New document")}
    </ActionButton>
  );
}

export function KnowledgeStatusButtons({ loc, id, status, isOwner }: { loc: Loc; id: string; status: string; isOwner: boolean }) {
  const T = tx(loc);
  return (
    <div className="flex flex-wrap gap-2">
      {isOwner && status !== "approved" && (
        <ActionButton size="sm" variant="gold" confirm={{ title: T("批准这份文件？", "Approve this document?"), description: T("批准后 AI 员工才可以把它当作正式资料使用。", "Only approved documents are used by AI staff as official information.") }} action={() => setKnowledgeStatus(id, "approved")}>{T("批准", "Approve")}</ActionButton>
      )}
      {status !== "archived" && <ActionButton size="sm" variant="outline" confirm={{ title: T("归档这份文件？", "Archive this document?") }} action={() => setKnowledgeStatus(id, "archived")}>{T("归档", "Archive")}</ActionButton>}
      {status === "archived" && <ActionButton size="sm" variant="outline" action={() => setKnowledgeStatus(id, "draft")}>{T("恢复为草稿", "Restore as draft")}</ActionButton>}
    </div>
  );
}
