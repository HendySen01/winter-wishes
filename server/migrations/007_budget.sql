CREATE TABLE wish_budget (
  minute timestamptz NOT NULL,
  bucket text NOT NULL,
  used integer NOT NULL CHECK (used > 0),
  PRIMARY KEY (minute, bucket)
);
