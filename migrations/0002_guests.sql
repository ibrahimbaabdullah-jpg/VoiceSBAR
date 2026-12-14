-- Guest access: "Continue as guest" on the sign-in page creates a temporary account with no password.
-- Guests have the same default limits as invited users. Signing out deletes the guest account (its sessions
-- and vocabulary cascade; usage rows keep counting toward site totals), and guests whose sessions have all
-- expired are removed automatically.
ALTER TABLE users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0;
