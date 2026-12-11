-- Migration 001: Enforce unique_key uniqueness and add query indexes on public.service_requests
-- Run this in Supabase Dashboard -> SQL Editor AFTER confirming no duplicate unique_key rows exist:
--   SELECT unique_key, COUNT(*) FROM public.service_requests GROUP BY unique_key HAVING COUNT(*) > 1;

ALTER TABLE public.service_requests
  ADD CONSTRAINT service_requests_unique_key_key UNIQUE (unique_key);

CREATE INDEX IF NOT EXISTS idx_service_requests_created_date
  ON public.service_requests (created_date DESC);

CREATE INDEX IF NOT EXISTS idx_service_requests_borough
  ON public.service_requests (borough);

CREATE INDEX IF NOT EXISTS idx_service_requests_status
  ON public.service_requests (status);
