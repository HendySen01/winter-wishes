CREATE TABLE wish_media (
  owner_id text NOT NULL REFERENCES "user"(id),
  id uuid NOT NULL UNIQUE,
  kind text NOT NULL CHECK(kind IN ('photo','audio')),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready','failed')),
  upload_session text NOT NULL,
  bytes integer NOT NULL CHECK(bytes BETWEEN 1 AND 20971520),
  received integer NOT NULL DEFAULT 0 CHECK(received BETWEEN 0 AND bytes),
  mime text,
  staged boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  touched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_id,id)
);
CREATE INDEX wish_media_age ON wish_media(touched_at);
CREATE TABLE wish_gift_media (
  owner_id text NOT NULL,
  gift_id uuid NOT NULL,
  media_id uuid NOT NULL,
  PRIMARY KEY(owner_id,gift_id,media_id),
  FOREIGN KEY(owner_id,gift_id) REFERENCES wish_gift(owner_id,id) ON DELETE CASCADE,
  FOREIGN KEY(owner_id,media_id) REFERENCES wish_media(owner_id,id)
);
CREATE INDEX wish_media_usage ON wish_gift_media(owner_id,media_id);
