# COA GAM Dynamic Forms System (HTML + PHP + MySQL + Print-to-PDF)

Full-stack dynamic, editable, and print-to-PDF COA Government Accounting Manual (GAM) forms suite running on **HTML + CSS + JS → PHP Backend API → MySQL (`coa_gam_system`) → XAMPP / phpMyAdmin**.

## Included Forms (9 Forms)
All 9 forms are pre-populated with realistic sample data derived from the June 1–30, 2026 Report of Checks Issued dataset:
- **Appendix 61 — Purchase Order** (`PO #26-05-220` — Emcorrect, Inc., Refrigerator Inverter)
- **Appendix 60 — Purchase Request** (`PR #26-04-089` — Engine Parts / SK Auto Parts Trading)
- **Appendix 32 — Disbursement Voucher** (`DV #26-06-0782` — Suarez Sister Metal Arts)
- **Appendix 36 — Journal Entry Voucher** (`JEV #2026-06-0418` — Checks #1005–#1007)
- **Appendix 44 — Liquidation Report** (`LR-2026-06-019` — Jake Yacapin Cash Advances)
- **Appendix 5 — General Ledger** (`50203990-00` — Other Supplies and Materials Expenses)
- **Appendix 6 — Subsidiary Ledger** (`SDO-0042` — Jake Yacapin Cash Advances & Liquidation)
- **Appendix 57 — Supplies Ledger Card** (`50213060-01` — Engine Parts & Maintenance Kit)
- **Appendix 58 — Stock Card** (`50203990-SR` — Service Ring for Retirees)

## PDF Read-Only Lock
- Clicking **Print / Save PDF** automatically locks the form in **PDF Locked (Read-Only)** mode so it cannot be edited on screen or in the generated PDF until you click **Unlock to Edit**.
- The toolbar button now toggles: it shows **Lock** while the form is editable (click to lock), and switches to **Unlock to Edit** while locked (click to unlock). **Print / Save PDF** locks automatically before generating the PDF.

## Localhost URL (XAMPP)
- Web App: `http://localhost/coa-gam/`
- Database (`phpMyAdmin`): `coa_gam_system`
- Click **Records → Seed Sample DB** anytime to ensure all 9 sample records are stored in MySQL.
