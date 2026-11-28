-- MovixZone safe migration: view counter
-- This does NOT delete or modify existing media/users/sessions data.
USE movixzone;

CREATE TABLE IF NOT EXISTS work_views (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  work_id INT NOT NULL,
  viewer_key VARCHAR(128) NOT NULL,
  viewed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_work_views_work_time (work_id, viewed_at),
  INDEX idx_work_views_viewer_time (viewer_key, viewed_at),
  CONSTRAINT fk_work_views_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
