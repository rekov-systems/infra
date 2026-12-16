<?php

/* Rekov Ops: public consumer requests with a traceable reference and follow-up history. */
defined('FROM_DB_UPDATER') || die("Direct file access is not allowed");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `consumer_requests` (
  `consumer_request_id` bigint(20) NOT NULL AUTO_INCREMENT,
  `consumer_request_reference` varchar(32) NOT NULL,
  `consumer_request_kind` varchar(24) NOT NULL,
  `consumer_request_name` varchar(200) NOT NULL,
  `consumer_request_email` varchar(254) NOT NULL,
  `consumer_request_phone` varchar(40) DEFAULT NULL,
  `consumer_request_related_reference` varchar(120) DEFAULT NULL,
  `consumer_request_subject` varchar(200) NOT NULL,
  `consumer_request_message` text NOT NULL,
  `consumer_request_status` varchar(24) NOT NULL DEFAULT 'received',
  `consumer_request_tracking_hash` char(64) NOT NULL,
  `consumer_request_privacy_version` varchar(32) NOT NULL,
  `consumer_request_privacy_accepted_at` datetime NOT NULL,
  `consumer_request_received_at` datetime NOT NULL DEFAULT current_timestamp(),
  `consumer_request_updated_at` datetime DEFAULT NULL ON UPDATE current_timestamp(),
  `consumer_request_client_id` int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY (`consumer_request_id`),
  UNIQUE KEY `consumer_request_reference` (`consumer_request_reference`),
  UNIQUE KEY `consumer_request_tracking_hash` (`consumer_request_tracking_hash`),
  KEY `consumer_request_status_received` (`consumer_request_status`,`consumer_request_received_at`),
  KEY `consumer_request_email_received` (`consumer_request_email`,`consumer_request_received_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

mysqli_query($mysqli, "CREATE TABLE IF NOT EXISTS `consumer_request_events` (
  `consumer_request_event_id` bigint(20) NOT NULL AUTO_INCREMENT,
  `consumer_request_event_request_id` bigint(20) NOT NULL,
  `consumer_request_event_kind` varchar(24) NOT NULL,
  `consumer_request_event_body` text NOT NULL,
  `consumer_request_event_created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `consumer_request_event_created_by` int(11) NOT NULL DEFAULT 0,
  PRIMARY KEY (`consumer_request_event_id`),
  KEY `consumer_request_event_history` (`consumer_request_event_request_id`,`consumer_request_event_created_at`),
  CONSTRAINT `consumer_request_event_request_fk` FOREIGN KEY (`consumer_request_event_request_id`) REFERENCES `consumer_requests` (`consumer_request_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
