-- Runs once, the first time the Docker volume is created.
-- A separate database for automated tests, so tests never touch your dev data.
CREATE DATABASE radar_test OWNER radar;
