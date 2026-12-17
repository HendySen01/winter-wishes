CREATE TABLE wish_gift (
  owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  draft jsonb NOT NULL CHECK (jsonb_typeof(draft) = 'object' AND draft ? 'version'),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX wish_recent ON wish_gift(owner_id, updated_at DESC, id);
