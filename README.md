# COA GAM Dynamic Forms System (HTML + Supabase + Print-to-PDF)

Dynamic, editable, and print-to-PDF COA Government Accounting Manual (GAM) forms suite running on **HTML + CSS + JS → Supabase Auth/Database**.

## Included Forms (3 Forms)
The active form suite includes:
- **Appendix 61 — Purchase Order** (`PO #26-05-220` — Emcorrect, Inc., Refrigerator Inverter)
- **Appendix 60 — Purchase Request** (`PR #26-04-089` — Engine Parts / SK Auto Parts Trading)
- **Appendix 32 — Disbursement Voucher** (`DV #26-06-0782` — Suarez Sister Metal Arts)

## PDF Read-Only Lock
- Clicking **Print / Save PDF** automatically locks the form in **PDF Locked (Read-Only)** mode so it cannot be edited on screen or in the generated PDF until you click **Unlock to Edit**.
- The toolbar button now toggles: it shows **Lock** while the form is editable (click to lock), and switches to **Unlock to Edit** while locked (click to unlock). **Print / Save PDF** locks automatically before generating the PDF.

## Supabase
- Follow [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md).
- Run [`supabase_setup.sql`](./supabase_setup.sql) in the Supabase SQL Editor.
- Records are isolated per authenticated user through Row Level Security.
