-- Non-replayable receipts distinguish a revoked Cookie from ordinary expiry
-- even when tabs cannot exchange storage events. No user or credential column.
CREATE TABLE wish_sign_out (
  fingerprint text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX wish_sign_out_expiry ON wish_sign_out(expires_at);
