CREATE TABLE IF NOT EXISTS cbm_desktop_devices (
  user_id TEXT NOT NULL REFERENCES cbm_users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS cbm_desktop_devices_user_seen_idx
  ON cbm_desktop_devices(user_id, last_seen_at DESC);
