-- A transmission the guard holds for crisis: status 'held', refunded, and the Seeker told why.
-- Additive only: widens the status enum and adds three nullable columns.
ALTER TABLE personal_transmissions MODIFY COLUMN status enum('pending_payment','requested','draft_ready','approved','voiced','delivered','failed','held') NOT NULL DEFAULT 'requested';
ALTER TABLE personal_transmissions ADD COLUMN refundId varchar(64) NULL;
ALTER TABLE personal_transmissions ADD COLUMN refundedAt timestamp NULL;
ALTER TABLE personal_transmissions ADD COLUMN careEmailedAt timestamp NULL;
