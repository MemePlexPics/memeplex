CREATE TABLE `web_actions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`action` varchar(32) NOT NULL,
	`query` varchar(255),
	`page` varchar(128),
	`meme_id` varchar(32),
	`country` varchar(2),
	`status` int NOT NULL,
	`timestamp` int NOT NULL,
	CONSTRAINT `web_actions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `timestamp` ON `web_actions` (`timestamp`);