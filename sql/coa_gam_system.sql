CREATE DATABASE IF NOT EXISTS `coa_gam_system`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `coa_gam_system`;

CREATE TABLE IF NOT EXISTS `form_records` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `form_id` VARCHAR(32) NOT NULL,
  `appendix` VARCHAR(32) NOT NULL,
  `form_title` VARCHAR(120) NOT NULL,
  `record_label` VARCHAR(191) NOT NULL,
  `reference_no` VARCHAR(100) NOT NULL DEFAULT '',
  `entity_name` VARCHAR(191) NOT NULL DEFAULT '',
  `fund_cluster` VARCHAR(120) NOT NULL DEFAULT '',
  `payee_or_party` VARCHAR(191) NOT NULL DEFAULT '',
  `record_date` VARCHAR(64) NOT NULL DEFAULT '',
  `total_amount` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `form_data` LONGTEXT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_form_id` (`form_id`),
  KEY `idx_reference_no` (`reference_no`),
  KEY `idx_entity_name` (`entity_name`),
  KEY `idx_payee_or_party` (`payee_or_party`),
  KEY `idx_updated_at` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_settings` (
  `setting_key` VARCHAR(64) NOT NULL,
  `setting_value` TEXT NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `app_settings` (`setting_key`, `setting_value`) VALUES
  ('entityName', 'Department of Agriculture - Regional Field Office'),
  ('fundCluster', 'MDS Current')
ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`);
