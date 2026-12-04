-- Transmission 2027: a personal reading of the year (kind 'year', period '2027').
-- Additive only: widens the kind enum; no existing value changes.
ALTER TABLE personal_transmissions MODIFY COLUMN kind enum('mirror','threshold','ritual','echo','year') NOT NULL;
