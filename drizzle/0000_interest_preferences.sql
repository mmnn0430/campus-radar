CREATE TABLE `interest_preferences` (
	`user_id` text NOT NULL,
	`school_id` text NOT NULL,
	`keywords` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `school_id`)
);
