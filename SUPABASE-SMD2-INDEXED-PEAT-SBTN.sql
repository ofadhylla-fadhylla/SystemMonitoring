-- Indexed, versioned indicative peat ecosystem master. No automatic coverage attestation.
create table public.smd2_peat_imports (
 import_id text primary key,
 title text not null,
 metadata_date date not null,
 expected_features integer not null check(expected_features>0),
 source_file text not null,
 notes text not null,
 active boolean not null default false,
 created_at timestamptz not null default now()
);
create unique index smd2_peat_one_active on public.smd2_peat_imports(active) where active;
create table public.smd2_peat_features (
 import_id text not null references public.smd2_peat_imports(import_id),
 feature_id integer not null,
 khg_code text,
 khg_name text,
 function_class text not null,
 dome_class text,
 geom extensions.geometry(MultiPolygon,4326) not null,
 primary key(import_id,feature_id),
 check(extensions.st_isvalid(geom) and not extensions.st_isempty(geom) and
 extensions.st_xmin(geom)>=90 and extensions.st_xmax(geom)<=145 and extensions.st_ymin(geom)>=-15 and extensions.st_ymax(geom)<=10)
);
create index smd2_peat_features_gist on public.smd2_peat_features using gist(geom);
alter table public.smd2_peat_imports enable row level security;
alter table public.smd2_peat_features enable row level security;
revoke all on public.smd2_peat_imports,public.smd2_peat_features from anon,authenticated,public;
grant select on public.smd2_peat_imports,public.smd2_peat_features to authenticated;
create policy smd2_peat_imports_admin_read on public.smd2_peat_imports for select to authenticated using ((select public.smd_is_admin()));
create policy smd2_peat_features_admin_read on public.smd2_peat_features for select to authenticated using ((select public.smd_is_admin()));

create or replace function public.smd2_gw_peat(p_plot extensions.geometry,p_end date)
returns jsonb language plpgsql stable security invoker
set search_path to pg_catalog,extensions as $$
declare v public.smd2_peat_imports%rowtype; hit_count integer; clipped extensions.geometry; overlay jsonb; a numeric; classes text[]; reason text; ispoint boolean;
begin
 if auth.uid() is null or not public.smd_is_admin() then raise exception 'Administrator required' using errcode='42501';end if;
 select * into v from public.smd2_peat_imports where active limit 1;
 if not found then return null;end if;
 if p_end<v.metadata_date then return jsonb_build_object('key','peat','status','INCOMPLETE','covered',false,'source',v.title,'to',v.metadata_date,'reason','Metadata export postdates assessment');end if;
 ispoint:=extensions.st_geometrytype(p_plot)='ST_Point';
 select count(*)::int,extensions.st_unaryunion(extensions.st_collect(extensions.st_intersection(f.geom,p_plot))),array_agg(distinct f.function_class)
 into hit_count,clipped,classes from public.smd2_peat_features f where f.import_id=v.import_id and f.geom && p_plot and extensions.st_intersects(f.geom,p_plot);
 reason:='Indikatif fungsi ekosistem gambut KHG/FEG, bukan sebaran fisik tanah gambut atau penetapan legal. Cakupan dan kemutakhiran belum terverifikasi; tanpa irisan bukan berarti bebas gambut. Metadata ekspor '||v.metadata_date||'.';
 if hit_count>0 then
  if not ispoint then a:=case when extensions.st_isempty(extensions.st_collectionextract(clipped,3)) then 0 else extensions.st_area(extensions.st_collectionextract(clipped,3)::extensions.geography)/10000 end;end if;
  overlay:=extensions.st_asgeojson(clipped,7)::jsonb;
  if octet_length(overlay::text)>350000 then overlay:=null;reason:=reason||' Overlay exceeds display limit.';end if;
  reason:=reason||' Kelas: '||array_to_string(classes,', ')||'.';
 end if;
 return jsonb_build_object('key','peat','status',case when hit_count>0 then 'MATCH' else 'INCOMPLETE' end,'covered',false,'area_ha',a,'point_hits',case when ispoint and hit_count>0 then 1 else 0 end,'overlay',overlay,'source',v.title,'version',v.import_id,'from',v.metadata_date,'to',v.metadata_date,'reason',reason,'source_id',v.import_id,'method','INDEXED_VECTOR','feature_hits',hit_count,'function_classes',classes);
end $$;
revoke all on function public.smd2_gw_peat(extensions.geometry,date) from public,anon;
grant execute on function public.smd2_gw_peat(extensions.geometry,date) to authenticated;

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
 foreach code in array array['gfw','jrc','jrc_baseline','jrc_degradation','sbtn_baseline','sbtn','brwa','peat'] loop
  begin
   if code in ('sbtn','sbtn_baseline') then vals:=vals||jsonb_build_array(jsonb_build_object('key',code,'status','UNAVAILABLE','reason','Computed by public raster screening'));continue;end if;
   if code='peat' then inputs:=public.smd2_gw_peat(plot,p_end);if inputs is not null then vals:=vals||jsonb_build_array(inputs);continue;end if;end if;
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
