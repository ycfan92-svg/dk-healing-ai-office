"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, FileText, Paperclip, RefreshCw, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadAttachment, type UploadOptions } from "@/lib/upload-client";
import { enhanceReceiptImage } from "@/lib/image-enhance";
import { formatDateTime } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

export type AttachmentRow = {
  id: string; file_name: string; mime_type: string; size_bytes: number; kind: string; version: number; is_current: boolean; created_at: string; processed_path: string | null;
};

export function AttachmentPanel({
  attachments, entityType, entityId, kind = "receipt", canUpload = true,
}: {
  attachments: AttachmentRow[]; entityType: NonNullable<UploadOptions["entityType"]>; entityId: string; kind?: UploadOptions["kind"]; canUpload?: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const current = attachments.filter((a) => a.is_current);
  const old = attachments.filter((a) => !a.is_current);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const processed = kind === "receipt" ? await enhanceReceiptImage(f) : null;
        await uploadAttachment(f, { kind, entityType, entityId, replacesId: replaceId ?? undefined, processed });
      }
      toast.success(t("common.saved"));
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      setReplaceId(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      {current.length === 0 && <p className="rounded-lg border border-dashed border-warning/50 bg-warning-soft/40 px-3 py-3 text-sm text-warning">{t("exp.missing_receipt")}</p>}
      <ul className="space-y-2">
        {current.map((a) => <FileRow key={a.id} a={a} onReplace={canUpload ? () => { setReplaceId(a.id); input.current?.click(); } : undefined} />)}
      </ul>
      {old.length > 0 && (
        <div>
          <button className="text-xs text-muted hover:text-foreground" onClick={() => setShowOld((v) => !v)}>
            {showOld ? "▾" : "▸"} {old.length} previous version(s)
          </button>
          {showOld && <ul className="mt-2 space-y-2 opacity-70">{old.map((a) => <FileRow key={a.id} a={a} />)}</ul>}
        </div>
      )}
      {canUpload && (
        <>
          <input ref={input} type="file" multiple={!replaceId} accept="image/*,application/pdf" className="hidden" onChange={(e) => onFiles(e.target.files)} />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => { setReplaceId(null); input.current?.click(); }}>
            <Upload /> {busy ? t("common.loading") : t("common.upload")}
          </Button>
        </>
      )}
    </div>
  );
}

function FileRow({ a, onReplace }: { a: AttachmentRow; onReplace?: () => void }) {
  const isImage = a.mime_type.startsWith("image/");
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
      {isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${a.id}${a.processed_path ? "?processed=1" : ""}`} alt="" className="size-10 rounded object-cover" />
      ) : (
        <span className="grid size-10 place-items-center rounded bg-surface-2"><FileText className="size-4 text-muted" /></span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{a.file_name}</p>
        <p className="text-[11px] text-muted">v{a.version} · {(a.size_bytes / 1024).toFixed(0)} KB · {formatDateTime(a.created_at)}</p>
      </div>
      <a href={`/api/files/${a.id}`} target="_blank" rel="noreferrer" className="rounded p-1.5 text-muted hover:bg-surface-2" title="Preview"><Eye className="size-4" /></a>
      <a href={`/api/files/${a.id}?download=1`} className="rounded p-1.5 text-muted hover:bg-surface-2" title="Download"><Download className="size-4" /></a>
      {onReplace && <button onClick={onReplace} className="rounded p-1.5 text-muted hover:bg-surface-2" title="Re-upload (keeps old version)"><RefreshCw className="size-4" /></button>}
    </li>
  );
}

export function AttachmentCount({ n }: { n: number }) {
  return n > 0 ? <span className="inline-flex items-center gap-1 text-xs text-muted"><Paperclip className="size-3" />{n}</span> : null;
}
