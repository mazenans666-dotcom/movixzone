CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(30)  NOT NULL UNIQUE,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_salt CHAR(32)     NOT NULL,
  password_hash CHAR(128)    NOT NULL,
  role          ENUM('user','admin') NOT NULL DEFAULT 'user',
  avatar_url    VARCHAR(500) DEFAULT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS works (
  id            INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title         VARCHAR(255) NOT NULL,
  title_en      VARCHAR(255) DEFAULT NULL,
  type          VARCHAR(20) NOT NULL,
  category      VARCHAR(50) DEFAULT NULL,
  year          VARCHAR(10) DEFAULT NULL,
  overview      TEXT,
  release_date  VARCHAR(30) DEFAULT NULL,
  actors        TEXT,
  poster        VARCHAR(500) DEFAULT NULL,
  rating        VARCHAR(30) DEFAULT NULL,
  backdrop      VARCHAR(500) DEFAULT NULL,
  genres        VARCHAR(255) DEFAULT NULL,
  lang          VARCHAR(8) DEFAULT NULL,
  cast_json     MEDIUMTEXT DEFAULT NULL,
  tmdb_id       INT DEFAULT NULL,
  coming_soon   TINYINT(1) NOT NULL DEFAULT 0,
  trailer_url   VARCHAR(1000) DEFAULT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_works_type (type),
  INDEX idx_works_year (year),
  INDEX idx_works_lang_type (lang,type),
  INDEX idx_works_type_lang_created (type,lang,created_at,id),
  INDEX idx_works_coming (coming_soon),
  FULLTEXT KEY ft_works_search (title,title_en,genres)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS episodes (
  id              INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  work_id         INT NOT NULL,
  season_number   INT NOT NULL,
  episode_number  INT NOT NULL,
  title           VARCHAR(255) DEFAULT NULL,
  link            TEXT NOT NULL,
  KEY work_id (work_id),
  CONSTRAINT fk_episodes_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS episode_servers (
  id              INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  work_id         INT NOT NULL,
  season_number   INT NOT NULL,
  episode_number  INT NOT NULL,
  server_name     VARCHAR(100) DEFAULT NULL,
  server_url      TEXT NOT NULL,
  KEY work_id (work_id),
  CONSTRAINT fk_episode_servers_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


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
  user_id INT NOT NULL,
  work_id INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, work_id),
  INDEX idx_favorites_work (work_id),
  CONSTRAINT fk_favorites_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS watch_progress (
  user_id INT NOT NULL,
  work_id INT NOT NULL,
  season_number INT NOT NULL DEFAULT 1,
  episode_number INT NOT NULL DEFAULT 1,
  position_seconds DECIMAL(12,3) NOT NULL DEFAULT 0,
  duration_seconds DECIMAL(12,3) NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, work_id),
  INDEX idx_progress_user_updated (user_id, updated_at),
  CONSTRAINT fk_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_progress_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS link_reports (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  work_id INT NOT NULL,
  episode_id INT DEFAULT NULL,
  server_name VARCHAR(100) DEFAULT NULL,
  server_url VARCHAR(1000) NOT NULL,
  message VARCHAR(500) DEFAULT NULL,
  status ENUM('new','reviewing','fixed','ignored') NOT NULL DEFAULT 'new',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_reports_status_created (status, created_at),
  INDEX idx_reports_user_url (user_id, server_url(255)),
  CONSTRAINT fk_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_work FOREIGN KEY (work_id) REFERENCES works(id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_episode FOREIGN KEY (episode_id) REFERENCES episodes(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contact_messages (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(255) NOT NULL,
  subject VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('new','read','replied','archived') NOT NULL DEFAULT 'new',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NULL DEFAULT NULL,
  INDEX idx_contact_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
