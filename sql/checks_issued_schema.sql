


CREATE TABLE IF NOT EXISTS `fund_clusters` (
  `code`       VARCHAR(20)  NOT NULL,
  `name`       VARCHAR(120) NOT NULL,
  `is_active`  TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (`code`),
  UNIQUE KEY `uq_fund_cluster_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS `payees` (
  `id`          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `payee_name`  VARCHAR(191) NOT NULL,
  `payee_type`  ENUM('individual','supplier','government','other')
                 NOT NULL DEFAULT 'other',
  `tin`         VARCHAR(30)  NOT NULL DEFAULT '',
  `is_active`   TINYINT(1)   NOT NULL DEFAULT 1,
  `created_at`  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                              ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payee_name` (`payee_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS `uacs_codes` (
  `code`         VARCHAR(20)  NOT NULL,
  `description`  VARCHAR(191) NOT NULL DEFAULT '',
  `is_active`    TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS `checks_issued_reports` (
  `id`                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `report_no`           VARCHAR(30)   NOT NULL,
  `sheet_no`            VARCHAR(10)   NOT NULL DEFAULT '1',
  `entity_name`         VARCHAR(191)  NOT NULL,
  `fund_cluster_code`   VARCHAR(20)   NULL,
  `bank_name`           VARCHAR(120)  NOT NULL DEFAULT '',
  `bank_account_no`     VARCHAR(60)   NOT NULL DEFAULT '',
  `period_from`         DATE          NOT NULL,
  `period_to`           DATE          NOT NULL,
  `period_label`        VARCHAR(60)   NOT NULL DEFAULT '',
  `grand_total`         DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `certifier_name`      VARCHAR(191)  NOT NULL DEFAULT '',
  `certifier_position`  VARCHAR(120)  NOT NULL DEFAULT '',
  `status`              ENUM('draft','final','posted','cancelled')
                         NOT NULL DEFAULT 'draft',
  `remarks`             VARCHAR(500)  NOT NULL DEFAULT '',
  `created_by`          VARCHAR(100)  NOT NULL DEFAULT '',
  `updated_by`          VARCHAR(100)  NOT NULL DEFAULT '',
  `created_at`          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                      ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_report_sheet` (`report_no`, `sheet_no`),
  KEY `idx_report_period` (`period_from`, `period_to`),
  KEY `idx_report_status` (`status`),
  KEY `idx_report_fund` (`fund_cluster_code`),
  CONSTRAINT `fk_report_fund`
    FOREIGN KEY (`fund_cluster_code`) REFERENCES `fund_clusters` (`code`)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT `chk_report_period` CHECK (`period_from` <= `period_to`),
  CONSTRAINT `chk_report_total` CHECK (`grand_total` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS `checks_issued_items` (
  `id`                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `report_id`           BIGINT UNSIGNED NOT NULL,
  `line_no`             INT UNSIGNED  NOT NULL,
  `check_date`          DATE          NOT NULL,
  `check_no`            VARCHAR(30)   NOT NULL,
  `dv_payroll_no`       VARCHAR(60)   NOT NULL DEFAULT '',
  `ors_burs_no`         VARCHAR(60)   NOT NULL DEFAULT '',
  `payee_id`            INT UNSIGNED  NULL,
  `payee_name`          VARCHAR(191)  NOT NULL,
  `uacs_code`           VARCHAR(20)   NULL,
  `nature_of_payment`   VARCHAR(500)  NOT NULL DEFAULT '',
  `amount`              DECIMAL(15,2) NOT NULL,
  `created_at`          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`          TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                      ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_report_line` (`report_id`, `line_no`),
  KEY `idx_item_report` (`report_id`),
  KEY `idx_item_check_date` (`check_date`),
  KEY `idx_item_check_no` (`check_no`),
  KEY `idx_item_payee` (`payee_id`),
  KEY `idx_item_uacs` (`uacs_code`),
  CONSTRAINT `fk_item_report`
    FOREIGN KEY (`report_id`) REFERENCES `checks_issued_reports` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_item_payee`
    FOREIGN KEY (`payee_id`) REFERENCES `payees` (`id`)
    ON DELETE RESTRICT,
  CONSTRAINT `fk_item_uacs`
    FOREIGN KEY (`uacs_code`) REFERENCES `uacs_codes` (`code`)
    ON DELETE RESTRICT,
  CONSTRAINT `chk_item_amount` CHECK (`amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS `audit_trail` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `table_name`  VARCHAR(64)  NOT NULL,
  `record_id`   VARCHAR(64)  NOT NULL,
  `action`      ENUM('INSERT','UPDATE','DELETE') NOT NULL,
  `changed_by`  VARCHAR(100) NOT NULL DEFAULT '',
  `changed_at`  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `details`     LONGTEXT     NULL COMMENT 'JSON summary of the change',
  PRIMARY KEY (`id`),
  KEY `idx_audit_table_record` (`table_name`, `record_id`),
  KEY `idx_audit_changed_at` (`changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE IF NOT EXISTS `form_records` (
  `id`             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `form_id`        VARCHAR(32)  NOT NULL,
  `appendix`       VARCHAR(32)  NOT NULL,
  `form_title`     VARCHAR(120) NOT NULL,
  `record_label`   VARCHAR(191) NOT NULL,
  `reference_no`   VARCHAR(100) NOT NULL DEFAULT '',
  `entity_name`    VARCHAR(191) NOT NULL DEFAULT '',
  `fund_cluster`   VARCHAR(120) NOT NULL DEFAULT '',
  `payee_or_party` VARCHAR(191) NOT NULL DEFAULT '',
  `record_date`    VARCHAR(64)  NOT NULL DEFAULT '',
  `total_amount`   DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  `form_data`      LONGTEXT     NOT NULL,
  `created_at`     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
                               ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_form_id` (`form_id`),
  KEY `idx_reference_no` (`reference_no`),
  KEY `idx_entity_name` (`entity_name`),
  KEY `idx_updated_at` (`updated_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `app_settings` (
  `setting_key`   VARCHAR(64) NOT NULL,
  `setting_value` TEXT        NOT NULL,
  `updated_at`    TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
                              ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- INSERT IGNORE: do not overwrite an agency's configured defaults on re-import.
INSERT IGNORE INTO `app_settings` (`setting_key`, `setting_value`) VALUES
  ('entityName',     'Agusan del Sur State University'),
  ('fundCluster',    'MDS Current'),
  ('bankName',       'Land Bank of the Philippines'),
  ('bankAccountNo',  '2452-9000-00');

-- ----------------------------------------------------------------------------
-- 6. REPORTING VIEWS
-- ----------------------------------------------------------------------------

-- Printed total vs. computed total. `variance` = printed - computed.
CREATE OR REPLACE VIEW `v_checks_issued_totals` AS
SELECT
  r.`id`,
  r.`report_no`,
  r.`sheet_no`,
  r.`period_label`,
  r.`grand_total` AS `reported_total`,
  COALESCE(SUM(i.`amount`), 0.00) AS `computed_total`,
  COUNT(i.`id`) AS `line_count`,
  ROUND(r.`grand_total` - COALESCE(SUM(i.`amount`), 0.00), 2) AS `variance`
FROM `checks_issued_reports` r
LEFT JOIN `checks_issued_items` i ON i.`report_id` = r.`id`
GROUP BY
  r.`id`, r.`report_no`, r.`sheet_no`, r.`period_label`, r.`grand_total`;

-- Flattened lines for search, CSV export and the printed report.
CREATE OR REPLACE VIEW `v_checks_issued_lines` AS
SELECT
  i.`id`,
  i.`report_id`,
  r.`report_no`,
  r.`sheet_no`,
  r.`period_label`,
  r.`entity_name`,
  fc.`name` AS `fund_cluster_name`,
  i.`line_no`,
  i.`check_date`,
  i.`check_no`,
  i.`dv_payroll_no`,
  i.`ors_burs_no`,
  i.`payee_id`,
  i.`payee_name`,
  i.`uacs_code`,
  u.`description` AS `uacs_description`,
  i.`nature_of_payment`,
  i.`amount`
FROM `checks_issued_items` i
JOIN `checks_issued_reports` r ON r.`id` = i.`report_id`
LEFT JOIN `fund_clusters` fc ON fc.`code` = r.`fund_cluster_code`
LEFT JOIN `uacs_codes` u ON u.`code` = i.`uacs_code`;

-- ----------------------------------------------------------------------------
-- 7. LOOKUP SEED DATA
-- ----------------------------------------------------------------------------
INSERT IGNORE INTO `fund_clusters` (`code`, `name`) VALUES
  ('MDS-CUR',  'MDS Current'),
  ('MDS-CONT', 'MDS Continuing'),
  ('REG-AGY',  'Regular Agency');

-- Only the UACS codes that appear in the sample.
INSERT IGNORE INTO `uacs_codes` (`code`, `description`) VALUES
  ('50207020-00', 'Other Maintenance and Operating Expenses'),
  ('50212990-00', 'Other General Services'),
  ('50206010-00', 'Awards/Rewards Expenses'),
  ('50203990-00', 'Other Supplies and Materials Expenses'),
  ('50213060-01', 'Repairs and Maintenance - Transportation Equipment'),
  ('50216010-00', 'Labor and Wages');

INSERT IGNORE INTO `payees` (`payee_name`, `payee_type`) VALUES
  ('Jake Yacapin',                'individual'),
  ('Suarez Sister Metal Arts',    'supplier'),
  ('Bora bora Resort',            'supplier'),
  ('Emcorrect, Inc.',             'supplier'),
  ('U and I Catering Services',   'supplier'),
  ('Landbank of the Philippines', 'government'),
  ('PHIC',                        'government'),
  ('SK Auto Parts Trading',       'supplier'),
  ('HDMF',                        'government');

-- ----------------------------------------------------------------------------
-- 8. SAMPLE REPORT — Report No. 2026-06-06, Sheet 1
--    Matches the June 1-30, 2026 Report of Checks Issued (exact PHP 1,682,700.00).
-- ----------------------------------------------------------------------------
INSERT INTO `checks_issued_reports`
  (`report_no`, `sheet_no`, `entity_name`, `fund_cluster_code`,
   `bank_name`, `bank_account_no`, `period_from`, `period_to`, `period_label`,
   `grand_total`, `certifier_name`, `certifier_position`, `status`, `remarks`,
   `created_by`, `updated_by`)
VALUES
  ('2026-06-06', '1',
   'Agusan del Sur State University',
   'MDS-CUR', 'Land Bank of the Philippines', '2452-9000-00',
   '2026-06-01', '2026-06-30', 'June 1-30, 2026',
   1682700.00,
   'ELENA R. VILLANUEVA, CPA', 'Head, Accounting Unit',
   'final',
   'June 1-30, 2026 Report of Checks Issued (18 checks #1001-#1018, Grand Total PHP 1,682,700.00, 0.00 variance).',
   'seed', 'seed')
ON DUPLICATE KEY UPDATE
  `entity_name`        = VALUES(`entity_name`),
  `fund_cluster_code`  = VALUES(`fund_cluster_code`),
  `bank_name`          = VALUES(`bank_name`),
  `bank_account_no`    = VALUES(`bank_account_no`),
  `period_from`        = VALUES(`period_from`),
  `period_to`          = VALUES(`period_to`),
  `period_label`       = VALUES(`period_label`),
  `grand_total`        = VALUES(`grand_total`),
  `certifier_name`     = VALUES(`certifier_name`),
  `certifier_position` = VALUES(`certifier_position`),
  `status`             = VALUES(`status`),
  `remarks`            = VALUES(`remarks`),
  `updated_by`         = VALUES(`updated_by`);

SET @report_id := (
  SELECT `id`
  FROM `checks_issued_reports`
  WHERE `report_no` = '2026-06-06' AND `sheet_no` = '1'
);

-- Replace the sample lines so a re-import always reflects the exact June 2026 report.
DELETE FROM `checks_issued_items` WHERE `report_id` = @report_id;

-- 18 lines in printed order. payee_id is resolved by payee_name.
INSERT INTO `checks_issued_items`
  (`report_id`, `line_no`, `check_date`, `check_no`, `dv_payroll_no`,
   `ors_burs_no`, `payee_id`, `payee_name`, `uacs_code`,
   `nature_of_payment`, `amount`)
SELECT
  @report_id, v.`line_no`, v.`check_date`, v.`check_no`, v.`dv_payroll_no`,
  v.`ors_burs_no`, p.`id`, v.`payee_name`, v.`uacs_code`,
  v.`nature_of_payment`, v.`amount`
FROM (
  SELECT 1  AS `line_no`, '2026-06-04' AS `check_date`,
         '1001' AS `check_no`, '26-06-0765' AS `dv_payroll_no`,
         '2026-06-0614' AS `ors_burs_no`, 'Jake Yacapin' AS `payee_name`,
         '50207020-00' AS `uacs_code`,
         'CA, Salary of Project Staff for May 16-31, 2026' AS `nature_of_payment`,
         9900.00 AS `amount`
  UNION ALL SELECT 2,  '2026-06-04', '1002', '26-06-0770', '2026-06-0615',
         'Jake Yacapin', '50212990-00',
         'CA, Salary of JO Staff for May 16-31, 2026', 16800.00
  UNION ALL SELECT 3,  '2026-06-05', '1003', '26-04-0592', '2026-04-0467',
         'Jake Yacapin', '50206010-00',
         'CA, Payroll for Student Prizes', 12800.00
  UNION ALL SELECT 4,  '2026-06-05', '1004', '26-06-0782', '2026-06-0644',
         'Suarez Sister Metal Arts', '50203990-00',
         'Pymt., PO#26-05-265A, Service Ring for Retirees', 91000.00
  UNION ALL SELECT 5,  '2026-06-13', '1005', '26-06-0778', '2026-06-0631',
         'Jake Yacapin', '50207020-00',
         'CA, Payment for Farm Tractor Operator for Soybean Project', 13500.00
  UNION ALL SELECT 6,  '2026-06-13', '1006', '26-06-0781', '2026-06-0623',
         'Bora bora Resort', '50203990-00',
         'Pymt., PO#26-03-102, Catering Services', 104400.00
  UNION ALL SELECT 7,  '2026-06-13', '1007', '26-06-0793', '2026-06-0652',
         'Emcorrect, Inc.', '50207020-00',
         'Pymt. PO#26-05-220, Refrigerator Inverter', 41200.00
  UNION ALL SELECT 8,  '2026-06-13', '1008', '26-06-0780', '2026-06-0622',
         'U and I Catering Services', '50203990-00',
         'Pymt., PO#26-05-263, Catering Services for TESDA Visit', 2000.00
  UNION ALL SELECT 9,  '2026-06-13', '1009', '26-06-0783', '2026-06-0624',
         'U and I Catering Services', '50203990-00',
         'Pymt., PO#26-03-107, Catering Services for 2026 Women''s Month', 4300.00
  UNION ALL SELECT 10, '2026-06-18', '1010', '26-06-0816', '2026-06-0667',
         'Jake Yacapin', '50207020-00',
         'CA, Establishment of solar panel mounting structure', 27600.00
  UNION ALL SELECT 11, '2026-06-18', '1011', '26-06-0801', '2026-06-0669',
         'Landbank of the Philippines', NULL,
         'Remitt., LBP Loan for June 2026', 1207200.00
  UNION ALL SELECT 12, '2026-06-18', '1012', '26-06-0809', '2026-06-0641',
         'PHIC', NULL,
         'Remitt., Newly Hired Personnel for Dec. 2024 - Apr. 2026', 58500.00
  UNION ALL SELECT 13, '2026-06-18', '1013', '26-06-0834', '2026-06-0675',
         'SK Auto Parts Trading', '50213060-01',
         'Pymt., PO#26-04-151, Engine Parts', 20100.00
  UNION ALL SELECT 14, '2026-06-18', '1014', '26-06-0787', '2026-06-0606',
         'U and I Catering Services', '50203990-00',
         'Pymt., PO#26-03-106, Catering Services for 2026 Women''s Month', 42800.00
  UNION ALL SELECT 15, '2026-06-20', '1015', '26-06-0864', '2026-06-0695',
         'Jake Yacapin', '50207020-00',
         'CA, Salary of Project Staff for June 1 - 15, 2026', 10600.00
  UNION ALL SELECT 16, '2026-06-20', '1016', '26-06-0876', '2026-05-0604',
         'Jake Yacapin', '50216010-00',
         'CA, Labor and wages of Student Assistant', 3900.00
  UNION ALL SELECT 17, '2026-06-20', '1017', '26-06-0867', '2026-06-0700',
         'Jake Yacapin', '50212990-00',
         'CA, Salary of JO Staff for June 1 - 15, 2026', 5400.00
  UNION ALL SELECT 18, '2026-06-20', '1018', '26-06-0838', '2026-06-0701',
         'HDMF', NULL,
         'Remitt., Premiums and Loan Payment of JO Staff for April 2026', 10700.00
) v
LEFT JOIN `payees` p ON p.`payee_name` = v.`payee_name`
ORDER BY v.`line_no`;

