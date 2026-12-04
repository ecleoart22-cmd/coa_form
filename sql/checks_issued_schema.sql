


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
  ('entityName',     'National Government Agency (confirm printed name)'),
  ('fundCluster',    'MDS Current'),
  ('bankName',       ''),
  ('bankAccountNo',  '2-445-900-00');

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

-- Only the UACS codes that appear in the sample. Descriptions stay blank.
INSERT IGNORE INTO `uacs_codes` (`code`) VALUES
  ('50207000-00'),
  ('50129900-00'),
  ('50203900-00'),
  ('50209900-00'),
  ('10120001-00'),
  ('13000101-00');

INSERT IGNORE INTO `payees` (`payee_name`, `payee_type`) VALUES
  ('Jave Vasquez',                'individual'),
  ('Staress Biter Metal Arts',    'supplier'),
  ('Bays Bays Ventures',          'supplier'),
  ('Emmacor, Inc.',               'supplier'),
  ('C and I Catering Services',   'supplier'),
  ('Starlinger Sister Metal Arts','supplier'),
  ('Landbank of the Philippines', 'government'),
  ('DWC',                         'other'),
  ('SK Auto Parts Trading',       'supplier'),
  ('HDMF',                        'government');

-- ----------------------------------------------------------------------------
-- 8. SAMPLE REPORT — Report No. 2026-06-06, Sheet 1
--    Header values are transcribed from the supplied report. Items marked
--    "confirm" in section 9 of the notes are left as transcribed, not fixed.
-- ----------------------------------------------------------------------------
INSERT INTO `checks_issued_reports`
  (`report_no`, `sheet_no`, `entity_name`, `fund_cluster_code`,
   `bank_name`, `bank_account_no`, `period_from`, `period_to`, `period_label`,
   `grand_total`, `certifier_name`, `certifier_position`, `status`, `remarks`,
   `created_by`, `updated_by`)
VALUES
  ('2026-06-06', '1',
   'National Government Agency (confirm printed name)',
   'MDS-CUR', '', '2-445-900-00',
   '2026-06-01', '2026-06-30', 'June 1-30, 2026',
   1682700.00,
   '', '',
   'draft',
   'Imported from the June 2026 sample. The 18 lines sum to PHP 1,688,200.00; the printed Grand Total is PHP 1,682,700.00 (PHP 5,500.00 variance) — confirm against the signed form.',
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

-- Replace the sample lines so a re-import always reflects this transcription.
DELETE FROM `checks_issued_items` WHERE `report_id` = @report_id;

-- 18 lines in printed order. payee_id is resolved by payee_name.
-- Notes:
--   line 5  payee is ditto in the source; recorded as Jave Vasquez.
--   line 9  DV/Payroll No. starts with 2026-05, although the check date is June.
--   line 17 "Salary of Project Staff" carries UACS 50129900-00; confirm.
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
         '100-06-0876' AS `check_no`, '2026-06-0014' AS `dv_payroll_no`,
         '' AS `ors_burs_no`, 'Jave Vasquez' AS `payee_name`,
         '50207000-00' AS `uacs_code`,
         'CA, Salary of Project Staff for May 16-31, 2026' AS `nature_of_payment`,
         9500.00 AS `amount`
  UNION ALL SELECT 2,  '2026-06-04', '100-06-0702', '2026-06-0015', '',
         'Jave Vasquez', '50129900-00',
         'CA, Salary of Project Staff for May 16-31, 2026', 16800.00
  UNION ALL SELECT 3,  '2026-06-05', '100-06-0846', '2026-06-0478', '',
         'Jave Vasquez', '50207000-00',
         'CA, Payroll for Student Prizes', 12300.00
  UNION ALL SELECT 4,  '2026-06-05', '100-06-0878', '2026-06-0444', '',
         'Staress Biter Metal Arts', '50203900-00',
         'POM, PO#-26-05-265-A, Service Ring for Retirees', 91000.00
  UNION ALL SELECT 5,  '2026-06-15', '100-06-0846', '2026-06-0831', '',
         'Jave Vasquez', '50207000-00',
         'CA, Payment for Farm Tractor Operator for Soybean Project', 15300.00
  UNION ALL SELECT 6,  '2026-06-10', '100-06-0879', '2026-06-0823', '',
         'Bays Bays Ventures', '50209900-00',
         'POM, PO#-26-06-312, Catering Services', 104400.00
  UNION ALL SELECT 7,  '2026-06-15', '100-06-0879', '2026-06-0822', '',
         'Emmacor, Inc.', '50207000-00',
         'POM, PO#-26-05-232, Refrigerator Inverter', 41200.00
  UNION ALL SELECT 8,  '2026-06-16', '100-06-0874', '2026-06-0822', '',
         'C and I Catering Services', '50209900-00',
         'POM, PO#-26-05-263, Catering Services for TESDA Visit', 2000.00
  UNION ALL SELECT 9,  '2026-06-16', '100-06-0876', '2026-05-0820', '',
         'Starlinger Sister Metal Arts', '50209900-00',
         'POM, PO#-26-06-024, Catering Services for 2026 Women''s Month', 4300.00
  UNION ALL SELECT 10, '2026-06-17', '1010', '2026-06-0816', '',
         'Jave Vasquez', '50207000-00',
         'CA, Establishment of solar panel housing structure', 27500.00
  UNION ALL SELECT 11, '2026-06-19', '1011', '2026-06-0869', '',
         'Landbank of the Philippines', '50209900-00',
         'POM, Rent, LBP Loan for June 2026', 1207200.00
  UNION ALL SELECT 12, '2026-06-19', '1012', '2026-06-0868', '',
         'DWC', '10120001-00',
         'POM, Honoraria and Other Welfare Support for PDL for April 2026', 58200.00
  UNION ALL SELECT 13, '2026-06-19', '1013', '2026-06-0875', '',
         'SK Auto Parts Trading', '13000101-00',
         'POM, PO#-26-04-151, Engine Parts', 21100.00
  UNION ALL SELECT 14, '2026-06-19', '1014', '2026-06-0478', '',
         'C and I Catering Services', '50209900-00',
         'POM, PO#-26-05-263, Catering Services for 2026 Women''s Month', 42800.00
  UNION ALL SELECT 15, '2026-06-20', '1015', '2026-06-0869', '',
         'Jave Vasquez', '50207000-00',
         'CA, Salary of Project Staff for June 1-15, 2026', 16600.00
  UNION ALL SELECT 16, '2026-06-20', '1016', '2026-06-0878', '',
         'Jave Vasquez', '50129900-00',
         'CA, Labor and Wages of Student Assistant', 3900.00
  UNION ALL SELECT 17, '2026-06-20', '1017', '2026-06-0869', '',
         'Jave Vasquez', '50129900-00',
         'CA, Salary of Project Staff for June 1-15, 2026', 3400.00
  UNION ALL SELECT 18, '2026-06-20', '1018', '2026-06-0833', '',
         'HDMF', '50207000-00',
         'CA, Pag-IBIG Premiums and Loan Payment of JO Staff for April 2026', 10700.00
) v
LEFT JOIN `payees` p ON p.`payee_name` = v.`payee_name`
ORDER BY v.`line_no`;

