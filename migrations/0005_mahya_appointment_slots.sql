-- Prevent two active appointments from occupying the same doctor's exact time slot.
-- This intentionally fails rather than deleting or silently changing existing duplicate records.
CREATE UNIQUE INDEX IF NOT EXISTS doctor_appointments_active_slot
ON doctor_appointments (organization_id, doctor_name, scheduled_at)
WHERE status IN ('pending','confirmed');
