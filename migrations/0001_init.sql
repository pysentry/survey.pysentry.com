-- The page promises that contacts cannot be linked to answers. Random ids with
-- WITHOUT ROWID keep both tables free of insertion order, and contacts carry no date.
CREATE TABLE responses (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  answers TEXT NOT NULL,
  other TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE contacts (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  email TEXT,
  company TEXT,
  may_name INTEGER NOT NULL,
  may_call INTEGER NOT NULL,
  may_letter INTEGER NOT NULL
) WITHOUT ROWID;
