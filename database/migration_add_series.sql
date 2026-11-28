-- Run once in phpMyAdmin if the movixzone database already exists.
USE movixzone;
ALTER TABLE titles MODIFY COLUMN `type` ENUM('anime','movie','series','cartoon') NOT NULL;
