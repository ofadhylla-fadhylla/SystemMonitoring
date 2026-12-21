-- Add a separate per-user daily quota for public-raster requests; existing limits unchanged.
alter table public.smd2_external_request_slots
 drop constraint smd2_external_request_slots_check,
 drop constraint smd2_external_request_slots_service_check,
 add constraint smd2_external_request_slots_check check (
 slot >= 1 and ((service='firms' and slot<=24) or (service='knowledge_ai' and slot<=10)
 or (service='gfw' and slot<=12) or (service='imagery' and slot<=100) or (service='raster' and slot<=100))),
 add constraint smd2_external_request_slots_service_check check (service in ('firms','knowledge_ai','gfw','imagery','raster'));
