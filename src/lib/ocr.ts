import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { serverEnv } from "@/lib/env";

/**
 * Receipt OCR with Claude vision + structured outputs.
 * Rules: the model must return null for anything not clearly printed on the
 * document and list it in uncertain_fields. We then re-validate server-side and
 * never fill missing amounts ourselves.
 */
export const ReceiptExtraction = z.object({
  document_type: z.enum(["receipt", "tax_invoice", "invoice", "payment_screenshot", "e_invoice", "other", "not_a_receipt"]),
  merchant_name: z.string().nullable(),
  transaction_date: z.string().nullable().describe("ISO date YYYY-MM-DD exactly as shown; null if not visible"),
  receipt_number: z.string().nullable(),
  invoice_number: z.string().nullable(),
  currency: z.string().nullable().describe("ISO 4217 code, e.g. MYR, SGD, CNY, USD, GBP. null if not determinable"),
  total_amount: z.number().nullable().describe("Grand total actually paid, as printed"),
  tax_amount: z.number().nullable().describe("SST / GST / VAT / service tax as printed; null if none shown"),
  payment_method: z.enum(["bank_transfer", "credit_card", "debit_card", "cash", "ewallet", "online_banking", "cheque", "stripe", "paypal", "other"]).nullable(),
  items: z.array(z.object({ description: z.string(), quantity: z.number().nullable(), amount: z.number().nullable() })),
  suggested_category: z.string().nullable().describe("Exactly one of the provided category names, or null"),
  suggested_description: z.string().nullable().describe("Short business-purpose description (max 120 chars) based only on the items"),
  uncertain_fields: z.array(z.enum(["merchant_name", "transaction_date", "receipt_number", "invoice_number", "currency", "total_amount", "tax_amount", "payment_method", "items"])),
  notes: z.string().nullable(),
});
export type ReceiptExtraction = z.infer<typeof ReceiptExtraction>;

const SYSTEM = `You read receipts, tax invoices and payment screenshots for DK Healing, a company registered in Malaysia.
Extract ONLY what is clearly printed on the document.
- Never guess, estimate, or compute a value that is not printed. If a field is missing, cut off, blurry or ambiguous, return null for it AND add it to uncertain_fields.
- If you can read a value but are not fully sure (e.g. a digit could be 1 or 7, a date could be DD/MM or MM/DD), return your best reading AND add it to uncertain_fields.
- Malaysian receipts usually use DD/MM/YYYY. Currency "RM" means MYR.
- total_amount is the final amount paid (after tax, rounding and discounts).
- suggested_category must be copied exactly from the provided list or be null.
- If the image is not a receipt, invoice or payment proof, set document_type to "not_a_receipt".`;

export function ocrConfigured() {
  return !!serverEnv().anthropicApiKey;
}

export async function extractReceipt(file: { data: Buffer; mime: string }, categories: string[]) {
  const env = serverEnv();
  if (!env.anthropicApiKey) throw new Error("AI OCR is not configured (ANTHROPIC_API_KEY missing)");
  const client = new Anthropic({ apiKey: env.anthropicApiKey });
  const b64 = file.data.toString("base64");
  const source =
    file.mime === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } } as const)
      : ({ type: "image", source: { type: "base64", media_type: file.mime as "image/jpeg" | "image/png" | "image/webp", data: b64 } } as const);

  const response = await client.messages.parse({
    model: env.ocrModel,
    max_tokens: 16000,
    output_config: { effort: "low", format: zodOutputFormat(ReceiptExtraction) },
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [source, { type: "text", text: `Allowed expense categories:\n${categories.map((c) => `- ${c}`).join("\n")}\n\nExtract the receipt data.` }],
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new Error("The AI declined to read this document. Please enter the details manually.");
  if (!response.parsed_output) throw new Error("The AI could not read this document. Please enter the details manually.");
  return { model: response.model, extraction: response.parsed_output };
}

/** Server-side sanity checks layered on top of the model output. */
export function postValidate(x: ReceiptExtraction, today = new Date()) {
  const uncertain = new Set<string>(x.uncertain_fields);
  const out = { ...x };
  if (out.transaction_date) {
    const d = new Date(out.transaction_date + "T00:00:00");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(out.transaction_date) || Number.isNaN(d.getTime())) { out.transaction_date = null; uncertain.add("transaction_date"); }
    else if (d.getTime() > today.getTime() + 2 * 86400000 || d.getFullYear() < 2000) uncertain.add("transaction_date");
  } else uncertain.add("transaction_date");
  if (out.total_amount == null || !Number.isFinite(out.total_amount) || out.total_amount <= 0) { out.total_amount = null; uncertain.add("total_amount"); }
  if (out.tax_amount != null && out.total_amount != null && out.tax_amount > out.total_amount) uncertain.add("tax_amount");
  if (out.currency) {
    out.currency = out.currency.toUpperCase().replace("RM", "MYR");
    if (!/^[A-Z]{3}$/.test(out.currency)) { out.currency = null; uncertain.add("currency"); }
  } else uncertain.add("currency");
  if (!out.merchant_name) uncertain.add("merchant_name");
  const itemSum = out.items.reduce((a, i) => a + (i.amount ?? 0), 0);
  if (out.total_amount != null && out.items.length > 1 && itemSum > 0 && Math.abs(itemSum - out.total_amount) > Math.max(1, out.total_amount * 0.15)) {
    uncertain.add("total_amount"); // items don't reconcile with the total — make the user look
  }
  return { extraction: out, uncertain: [...uncertain] };
}
