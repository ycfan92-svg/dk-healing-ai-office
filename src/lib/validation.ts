import { z } from "zod";

const money = z.coerce.number().finite().min(0).max(999_999_999);
const optText = (max = 500) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date");

export const PAYMENT_METHODS = ["bank_transfer", "credit_card", "debit_card", "cash", "ewallet", "online_banking", "cheque", "stripe", "paypal", "other"] as const;

export const ExpenseInput = z
  .object({
    transaction_date: isoDate,
    vendor_name: z.string().trim().min(1, "Vendor is required").max(200),
    category_id: z.string().uuid("Choose a category"),
    description: optText(2000),
    currency: z.string().length(3),
    original_amount: money.refine((v) => v > 0, "Amount must be greater than 0"),
    exchange_rate: z.coerce.number().positive("Exchange rate is required"),
    tax_amount: money.default(0),
    receipt_number: optText(100),
    invoice_number: optText(100),
    payment_method: z.enum(PAYMENT_METHODS).optional().nullable(),
    funding_source: z.enum(["company", "personal"]),
    paid_by: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
    payment_account_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
    related_project: optText(200),
    save_as_draft: z.boolean().optional(),
    confirm_duplicate: z.boolean().optional(),
    ai_extracted: z.boolean().optional(),
  })
  .refine((v) => v.tax_amount <= v.original_amount, { message: "Tax cannot exceed the amount", path: ["tax_amount"] });
export type ExpenseInput = z.infer<typeof ExpenseInput>;

export const InvoiceItemInput = z.object({
  description: z.string().trim().min(1, "Description is required").max(500),
  quantity: z.coerce.number().positive(),
  unit_price: money,
  discount: money.default(0),
  tax_rate: z.coerce.number().min(0).max(100).default(0),
});

export const SalesInvoiceInput = z.object({
  customer_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  customer_name: z.string().trim().min(1, "Customer name is required").max(200),
  customer_email: z.string().trim().email().optional().nullable().or(z.literal("").transform(() => null)),
  customer_phone: optText(50),
  billing_address: optText(1000),
  customer_tin: optText(50),
  business_unit_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  invoice_date: isoDate,
  due_date: isoDate,
  currency: z.string().length(3),
  exchange_rate: z.coerce.number().positive(),
  payment_terms: optText(500),
  payment_method: optText(100),
  notes: optText(2000),
  items: z.array(InvoiceItemInput).min(1, "Add at least one item"),
}).refine((v) => v.due_date >= v.invoice_date, { message: "Due date must be on or after the invoice date", path: ["due_date"] });
export type SalesInvoiceInput = z.infer<typeof SalesInvoiceInput>;

export const SupplierInvoiceInput = z.object({
  supplier_name: z.string().trim().min(1).max(200),
  supplier_invoice_number: z.string().trim().min(1).max(100),
  supplier_tin: optText(50),
  invoice_date: isoDate,
  due_date: isoDate.optional().nullable().or(z.literal("").transform(() => null)),
  category_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  description: optText(2000),
  currency: z.string().length(3),
  exchange_rate: z.coerce.number().positive(),
  total_amount: money.refine((v) => v > 0, "Amount must be greater than 0"),
  tax_amount: money.default(0),
});

export const PaymentInput = z.object({
  payment_date: isoDate,
  amount: money.refine((v) => v > 0, "Amount must be greater than 0"),
  method: optText(100),
  reference: optText(200),
  account_id: z.string().uuid().optional().nullable().or(z.literal("").transform(() => null)),
  gateway_fee: money.default(0),
  notes: optText(1000),
});

export function firstError(e: z.ZodError) {
  const i = e.issues[0];
  return i ? `${i.path.join(".") ? i.path.join(".") + ": " : ""}${i.message}` : "Invalid input";
}

const optUuid = z.string().uuid().optional().nullable().or(z.literal("").transform(() => null));

export const IncomeInput = z.object({
  income_date: isoDate,
  business_unit_id: optUuid,
  customer_name: optText(200),
  description: z.string().trim().min(1, "Description is required").max(500),
  currency: z.string().length(3),
  amount: money.refine((v) => v > 0, "Amount must be greater than 0"),
  exchange_rate: z.coerce.number().positive("Exchange rate is required"),
  gateway_fee: money.default(0),
  commission: money.default(0),
  payment_method: optText(50),
  payment_reference: optText(200),
  order_reference: optText(200),
  referral_code: optText(50),
  deposit_account_id: optUuid,
});

export const AccountInput = z.object({
  name: z.string().trim().min(1).max(100),
  account_type: z.enum(["bank", "cash", "stripe", "ewallet", "founder_advance", "other"]),
  currency: z.string().length(3),
  bank_name: optText(100),
  account_number_last4: z.string().trim().regex(/^\d{0,4}$/, "Last 4 digits only").optional().nullable().or(z.literal("").transform(() => null)),
  opening_balance: z.coerce.number().default(0),
  opening_date: isoDate,
  notes: optText(500),
});

export const BankTxInput = z.object({
  account_id: z.string().uuid("Choose an account"),
  transaction_date: isoDate,
  description: z.string().trim().min(1).max(300),
  direction: z.enum(["in", "out"]),
  amount: money.refine((v) => v > 0, "Amount must be greater than 0"),
  reference: optText(200),
});

export const TransferInput = z.object({
  from: z.string().uuid("Choose the source account"),
  to: z.string().uuid("Choose the destination account"),
  date: isoDate,
  amount: money.refine((v) => v > 0, "Amount must be greater than 0"),
  to_amount: z.coerce.number().positive().optional().or(z.literal("").transform(() => undefined)),
  description: optText(300),
  reference: optText(200),
}).refine((v) => v.from !== v.to, { message: "Choose two different accounts", path: ["to"] });

export const CustomerInput = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(200),
  company_name: optText(200),
  email: z.string().trim().email().optional().nullable().or(z.literal("").transform(() => null)),
  phone: optText(50),
  country: optText(60),
  preferred_language: optText(20),
  billing_address: optText(500),
  tin: optText(50),
  membership_status: optText(50),
  referral_code: optText(50),
  remarks: optText(2000),
});
