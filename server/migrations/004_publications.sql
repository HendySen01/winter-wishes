CREATE TABLE wish_publication (
  owner_id text NOT NULL REFERENCES "user"(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  source_id uuid NOT NULL,
  revision integer NOT NULL CHECK(revision > 0),
  name text NOT NULL,
  snapshot jsonb NOT NULL,
  digest text NOT NULL UNIQUE,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY(owner_id,id),
  UNIQUE(owner_id,request_id)
);
CREATE TABLE wish_publication_media (
  owner_id text NOT NULL,
  publication_id uuid NOT NULL,
  media_id uuid NOT NULL,
  PRIMARY KEY(owner_id,publication_id,media_id),
  FOREIGN KEY(owner_id,publication_id) REFERENCES wish_publication(owner_id,id),
  FOREIGN KEY(owner_id,media_id) REFERENCES wish_media(owner_id,id)
);
CREATE INDEX wish_publication_usage ON wish_publication_media(owner_id,media_id);
