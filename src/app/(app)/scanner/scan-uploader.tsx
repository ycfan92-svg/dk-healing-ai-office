"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, Loader2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import { uploadAttachment } from "@/lib/upload-client";
import { enhanceReceiptImage } from "@/lib/image-enhance";

export function ScanUploader() {
  const { t } = useT();
  const router = useRouter();
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [enhance, setEnhance] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  async function handle(list: FileList | File[] | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const ids: string[] = [];
    try {
      for (const [i, f] of files.entries()) {
        setProgress(`${t("common.upload")} ${i + 1}/${files.length} · ${f.name}`);
        const processed = enhance ? await enhanceReceiptImage(f) : null;
        const att = await uploadAttachment(f, { kind: f.type === "application/pdf" ? "invoice" : "receipt", processed });
        ids.push(att.id);
      }
      setProgress(`${t("scan.read")}… (${files.length})`);
      const res = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attachmentIds: ids }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Scan failed");
      toast.success(`${files.length} ✓`);
      if (body.scanIds?.length === 1) router.push(`/scanner/${body.scanIds[0]}`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
      router.refresh();
    } finally {
      setProgress(null);
      if (camera.current) camera.current.value = "";
      if (picker.current) picker.current.value = "";
    }
  }

  return (
    <Card>
      <CardBody>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer.files); }}
          className={`flex flex-col items-center gap-4 rounded-xl border-2 border-dashed px-4 py-10 text-center transition-colors ${drag ? "border-gold bg-gold-soft/40" : "border-border"}`}
        >
          {progress ? (
            <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />{progress}</p>
          ) : (
            <>
              <UploadCloud className="size-8 text-gold" />
              <p className="max-w-md text-sm text-muted">{t("scan.drop")}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => camera.current?.click()} size="lg"><Camera />{t("scan.take_photo")}</Button>
                <Button onClick={() => picker.current?.click()} size="lg" variant="outline"><ImagePlus />{t("scan.choose_files")}</Button>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" checked={enhance} onChange={(e) => setEnhance(e.target.checked)} className="accent-[var(--gold)]" />{t("scan.enhance")}
              </label>
            </>
          )}
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handle(e.target.files)} />
        <input ref={picker} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => handle(e.target.files)} />
      </CardBody>
    </Card>
  );
}
