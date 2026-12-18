-- GeoWatch simple plot analysis; existing data stays private. No external calls or writes.
create or replace function public.smd2_gw_collect(p_json jsonb)
returns extensions.geometry language plpgsql stable security invoker
set search_path to pg_catalog, extensions as $$
declare f jsonb; g extensions.geometry; parts extensions.geometry[] := '{}'; n int:=0;
begin
 if auth.uid() is null or not public.smd_is_admin() then raise exception 'Administrator required' using errcode='42501'; end if;
 if p_json->>'type' is distinct from 'FeatureCollection' or jsonb_typeof(p_json->'features') is distinct from 'array' or jsonb_array_length(p_json->'features')>10000 or octet_length(p_json::text)>8000000 then raise exception 'Invalid or oversized FeatureCollection'; end if;
 for f in select value->'geometry' from jsonb_array_elements(p_json->'features') loop
  if f->>'type' not in ('Point','Polygon','MultiPolygon') or f is null then raise exception 'Unsupported geometry';end if;
  g:=extensions.st_force2d(extensions.st_geomfromgeojson(f));
  if g is null or extensions.st_srid(g)<>4326 or extensions.st_isempty(g) or not extensions.st_isvalid(g) or extensions.st_xmin(g)<90 or extensions.st_xmax(g)>145 or extensions.st_ymin(g)<-15 or extensions.st_ymax(g)>10 then raise exception 'Invalid geometry or outside Indonesia analysis bounds';end if;
  n:=n+extensions.st_npoints(g);if n>100000 then raise exception 'Source exceeds 100,000 vertices';end if;
  parts:=array_append(parts,g);
 end loop;
 if cardinality(parts)=0 then return extensions.st_geomfromtext('GEOMETRYCOLLECTION EMPTY',4326);end if;
 return extensions.st_unaryunion(extensions.st_collect(parts));
end $$;
revoke all on function public.smd2_gw_collect(jsonb) from public, anon;
grant execute on function public.smd2_gw_collect(jsonb) to authenticated;

create or replace function public.smd2_gw_screen(p_plot jsonb,p_declared_ha numeric,p_end date)
returns jsonb language plpgsql stable security invoker
set search_path to pg_catalog, extensions set statement_timeout to '20s' as $$
declare plot extensions.geometry; src extensions.geometry; cov extensions.geometry; poly extensions.geometry; clipped extensions.geometry; pclip extensions.geometry; code text; d public.spatial_layers%rowtype; c public.spatial_layers%rowtype; meta jsonb; inputs jsonb; vals jsonb:='[]'; ar numeric; hit boolean; covered boolean; area double precision; pointplot boolean; npoints int; reason text; startdate date; enddate date;
begin
 if auth.uid() is null or not public.smd_is_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 if p_end is null or p_end<date '2021-01-01' or p_end>current_date then raise exception 'Invalid assessment end date';end if;
 if p_plot->>'type' not in ('Point','Polygon','MultiPolygon') or octet_length(p_plot::text)>1000000 then raise exception 'Invalid plot geometry';end if;
 plot:=public.smd2_gw_collect(jsonb_build_object('type','FeatureCollection','features',jsonb_build_array(jsonb_build_object('type','Feature','geometry',p_plot))));
 if extensions.st_xmax(plot)-extensions.st_xmin(plot)>5 or extensions.st_ymax(plot)-extensions.st_ymin(plot)>5 then raise exception 'Plot extent too large';end if;
 pointplot:=extensions.st_geometrytype(plot)='ST_Point';
 if pointplot then
  if p_declared_ha is null or p_declared_ha<=0 or p_declared_ha>=4 then raise exception 'Point requires declared area above zero and below 4 ha';end if;
  ar:=p_declared_ha;
 else
  ar:=extensions.st_area(plot::extensions.geography)/10000;
  if ar<=0 then raise exception 'Polygon area is zero';end if;
 end if;
 foreach code in array array['gfw','jrc','jrc_baseline','jrc_degradation','sbtn','brwa','wdpa','peat'] loop
  begin
   select * into d from public.spatial_layers where source_name='GW2:'||code||':data' and company_id is null and site_id is null and supplier_id is null order by created_at desc,id desc limit 1;
   if not found then vals:=vals||jsonb_build_array(jsonb_build_object('key',code,'status','UNAVAILABLE'));continue;end if;
   meta:=d.notes::jsonb;
   if meta->>'version' is null or meta->>'title' is null then raise exception 'Source metadata missing';end if;
   startdate:=(meta->>'from')::date;enddate:=(meta->>'to')::date;
   if (code in ('gfw','jrc','jrc_degradation','sbtn') and (startdate is distinct from date '2021-01-01' or enddate is distinct from p_end)) or (code='jrc_baseline' and enddate is distinct from date '2020-12-31') or (code not in ('gfw','jrc','jrc_degradation','sbtn','jrc_baseline') and (enddate is null or enddate>p_end)) then
    vals:=vals||jsonb_build_array(jsonb_build_object('key',code,'status','INCOMPLETE','source',meta->>'title','from',meta->>'from','to',meta->>'to','reason','Source period does not match assessment'));continue;
   end if;
   select * into c from public.spatial_layers where source_name='GW2:'||code||':coverage' and company_id is null and site_id is null and supplier_id is null and notes=d.notes order by created_at desc limit 1;
   covered:=false;reason:='Coverage missing';
   if found then
    cov:=public.smd2_gw_collect(c.geojson);
    if not extensions.st_isempty(cov) and extensions.st_geometrytype(cov) in ('ST_Polygon','ST_MultiPolygon') then
     startdate:=(meta->>'from')::date;enddate:=(meta->>'to')::date;
     covered:=extensions.st_covers(cov,plot) and case when code in ('gfw','jrc','jrc_degradation','sbtn') then startdate=date '2021-01-01' and enddate=p_end else enddate<=p_end and enddate is not null end;
     reason:=case when covered then 'Declared coverage and period meet screening criteria' else 'Geographic or temporal coverage incomplete' end;
    end if;
   end if;
   src:=public.smd2_gw_collect(d.geojson);
   hit:=not extensions.st_isempty(src) and extensions.st_intersects(src,plot);
   poly:=extensions.st_collectionextract(src,3);
   clipped:=extensions.st_intersection(plot,poly);
   pclip:=extensions.st_intersection(plot,extensions.st_collectionextract(src,1));
   npoints:=case when extensions.st_isempty(pclip) then 0 else extensions.st_numgeometries(pclip) end;
   area:=null;
   if not pointplot and (not extensions.st_isempty(poly) or extensions.st_isempty(src)) and (covered or hit) then area:=case when extensions.st_isempty(clipped) then 0 else extensions.st_area(extensions.st_collectionextract(clipped,3)::extensions.geography)/10000 end;end if;
   -- Avoid returning overly detailed overlays; report still preserves measured area.
   inputs:=case when hit then extensions.st_asgeojson(extensions.st_intersection(plot,src),7)::jsonb else null end;
   if octet_length(inputs::text)>350000 then inputs:=null;reason:=reason||'; overlay exceeds display limit';end if;
   vals:=vals||jsonb_build_array(jsonb_build_object('key',code,'status',case when hit then 'MATCH' when covered then 'NO_MATCH' else 'INCOMPLETE' end,'covered',covered,'area_ha',area,'point_hits',npoints,'overlay',inputs,'source',meta->>'title','version',meta->>'version','from',meta->>'from','to',meta->>'to','reason',reason,'source_id',d.id));
  exception when others then vals:=vals||jsonb_build_array(jsonb_build_object('key',code,'status','ERROR','reason','Source geometry or metadata could not be analyzed'));end;
 end loop;
 return jsonb_build_object('area_ha',ar,'point_only',pointplot,'end_date',p_end,'cutoff','2020-12-31','sources',vals,'calculated_at',clock_timestamp());
end $$;
revoke all on function public.smd2_gw_screen(jsonb,numeric,date) from public, anon;
grant execute on function public.smd2_gw_screen(jsonb,numeric,date) to authenticated;
