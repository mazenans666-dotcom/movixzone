-- MovixZone Phase 1/2 migration.
-- The application startup also ensures the four new work columns.
-- Run this file on an existing database if you prefer explicit DB migration.

CREATE TABLE IF NOT EXISTS sessions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  token_hash CHAR(64) NOT NULL UNIQUE,
  user_id INT NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_expiry (expires_at),
  INDEX idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS favorites (
  user_id INT NOT NULL, work_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,work_id),
  INDEX idx_favorites_work (work_id),
  CONSTRAINT fk_favorites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS watch_progress (
  user_id INT NOT NULL, work_id INT NOT NULL,
  season_number INT NOT NULL DEFAULT 1, episode_number INT NOT NULL DEFAULT 1,
  position_seconds DECIMAL(12,3) NOT NULL DEFAULT 0,
  duration_seconds DECIMAL(12,3) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,work_id),
  INDEX idx_progress_user_updated (user_id,updated_at),
  CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_progress_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS link_reports (
  id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, work_id INT NOT NULL,
  episode_id INT DEFAULT NULL, server_name VARCHAR(100), server_url VARCHAR(1000) NOT NULL,
  message VARCHAR(500), status ENUM('new','reviewing','fixed','ignored') NOT NULL DEFAULT 'new',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_reports_status_created (status,created_at),
  INDEX idx_reports_user_url (user_id,server_url(255)),
  CONSTRAINT fk_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_episode FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Existing installations: add new columns when supported by MySQL/MariaDB.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(500) DEFAULT NULL;
ALTER TABLE works ADD COLUMN IF NOT EXISTS title_en VARCHAR(255) DEFAULT NULL;
ALTER TABLE works ADD COLUMN IF NOT EXISTS coming_soon TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE works ADD COLUMN IF NOT EXISTS trailer_url VARCHAR(1000) DEFAULT NULL;

-- Recommended indexes. If your server reports a duplicate-index warning, the index already exists.
CREATE INDEX idx_works_lang_type ON works(lang,type);
CREATE INDEX idx_works_coming ON works(coming_soon);
