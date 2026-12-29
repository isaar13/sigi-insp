ALTER TABLE procurement_attachments
  ADD COLUMN IF NOT EXISTS doc_category text NOT NULL DEFAULT 'other'
    CHECK (doc_category IN ('proforma', 'final_invoice', 'receipt', 'other')),
  ADD COLUMN IF NOT EXISTS supplier_name text,
  ADD COLUMN IF NOT EXISTS supplier_nif text,
  ADD COLUMN IF NOT EXISTS quoted_value numeric(14,2),
  ADD COLUMN IF NOT EXISTS is_selected boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS procurement_attachments_req_cat_idx
  ON procurement_attachments (requisition_id, doc_category);
