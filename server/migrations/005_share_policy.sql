CREATE TABLE wish_share_policy (
  owner_id text NOT NULL,
  id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  opens_at timestamptz,
  expires_at timestamptz,
  password_hash text,
  failures integer NOT NULL DEFAULT 0,
  window_start timestamptz,
  opened_at timestamptz,
  CHECK (expires_at > opens_at),
  PRIMARY KEY(owner_id,id),
  FOREIGN KEY(owner_id,id) REFERENCES wish_publication(owner_id,id)
);
INSERT INTO wish_share_policy(owner_id,id) SELECT owner_id,id FROM wish_publication;
CREATE INDEX wish_share_expiry ON wish_share_policy(expires_at) WHERE expires_at IS NOT NULL;
