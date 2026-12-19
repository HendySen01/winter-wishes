ALTER TABLE wish_share_policy
  ADD COLUMN reply boolean NOT NULL DEFAULT true,
  ADD COLUMN bottle boolean NOT NULL DEFAULT true,
  ADD COLUMN book boolean NOT NULL DEFAULT false;

CREATE TABLE wish_interaction (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id text NOT NULL,
  publication_id uuid NOT NULL,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK(kind IN ('reply','bottle','book')),
  signature text NOT NULL CHECK(char_length(signature)<=40),
  body text,
  consent boolean NOT NULL DEFAULT false,
  state text NOT NULL CHECK(state IN ('private','pending','visible','hidden','deleted')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(owner_id,publication_id,request_id),
  FOREIGN KEY(owner_id,publication_id) REFERENCES wish_publication(owner_id,id),
  CHECK (NOT consent OR kind='book'),
  CHECK (state NOT IN ('pending','visible','hidden') OR consent),
  CHECK ((state='deleted' AND body IS NULL AND signature='' AND NOT consent)
      OR (state<>'deleted' AND body IS NOT NULL AND char_length(body) BETWEEN 1 AND
         CASE kind WHEN 'reply' THEN 4000 WHEN 'bottle' THEN 160 ELSE 500 END))
);
CREATE INDEX wish_inbox ON wish_interaction(owner_id,publication_id,seq DESC);
CREATE INDEX wish_post_times ON wish_interaction(owner_id,publication_id,created_at);
