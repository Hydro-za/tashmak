-- DTF costing from the owner's DTF costing sheet (DTF 75 micron).
-- Film R24.90/m² on the 600mm roll = R14.94 per metre; powder R281.96/kg; CMYK ink R785/L; white ink R1,082/L.
-- The sheet's own film waste allowance replaces the old 5% material wastage on film and powder.
-- Old values stay in config_audit (materials_audit / products_audit triggers).

update public.materials set data = data || '{"cost": 14.94, "wastagePct": 0}'::jsonb where id = 'mat_dtffilm';
update public.materials set data = data || '{"cost": 281.96, "wastagePct": 0}'::jsonb where id = 'mat_dtfpowder';

insert into public.materials (id, name, data) values
  ('mat_dtf_ink_cmyk', 'DTF CMYK ink (per litre)', '{"id":"mat_dtf_ink_cmyk","name":"DTF CMYK ink (per litre)","type":"dtf","costBasis":"unit","cost":785,"supplier":"","wastagePct":0,"stock":0,"minStock":0,"tags":["dtf"],"notes":"Priced per litre; DTF products use it by ml per m² of print.","demo":false,"active":true}'::jsonb),
  ('mat_dtf_ink_white', 'DTF white ink (per litre)', '{"id":"mat_dtf_ink_white","name":"DTF white ink (per litre)","type":"dtf","costBasis":"unit","cost":1082,"supplier":"","wastagePct":0,"stock":0,"minStock":0,"tags":["dtf"],"notes":"Priced per litre; DTF products use it by ml per m² of print.","demo":false,"active":true}'::jsonb)
on conflict (id) do nothing;

-- Swap film / powder / flat-rate ink on the DTF products for the four costing-sheet roles.
-- Other components (garment, poly bag) keep their place. Products already converted are skipped.
do $$
declare r record; c jsonb; nc jsonb;
begin
  for r in select id, data from public.products
           where id in ('p_dtf_tee', 'p_dtf_hoodie', 'p_dtf_transfer')
             and not (data -> 'components' @> '[{"dtf":"film"}]'::jsonb)
  loop
    nc := '[]'::jsonb;
    for c in select value from jsonb_array_elements(r.data -> 'components') loop
      if c ->> 'materialId' = 'mat_dtffilm' then
        nc := nc || jsonb_build_array((c - 'qtyPer' - 'perBasis') || '{"dtf":"film"}'::jsonb);
      elsif c ->> 'materialId' = 'mat_dtfpowder' then
        nc := nc || jsonb_build_array((c - 'qtyPer' - 'perBasis') || '{"dtf":"powder"}'::jsonb);
      elsif c ->> 'materialId' is null and c ->> 'label' = 'DTF ink' then
        nc := nc || '[{"label":"DTF CMYK ink","materialId":"mat_dtf_ink_cmyk","group":"print","dtf":"cmyk"},{"label":"DTF white ink","materialId":"mat_dtf_ink_white","group":"print","dtf":"white"}]'::jsonb;
      else
        nc := nc || jsonb_build_array(c);
      end if;
    end loop;
    if not (nc @> '[{"dtf":"film"}]' and nc @> '[{"dtf":"powder"}]' and nc @> '[{"dtf":"cmyk"}]' and nc @> '[{"dtf":"white"}]') then
      raise exception 'dtf_components_not_found on %', r.id;
    end if;
    update public.products
       set data = data || jsonb_build_object('components', nc, 'dtf',
         '{"edgeCm":0.5,"spacingHCm":1,"spacingVCm":1,"startGutterCm":1,"endGutterCm":5,"wasteSqm":0.06,"powderGsm":80,"cmykMlPerSqm":18,"whiteMlPerSqm":36,"coveragePct":80,"colourPct":80,"whitePct":100}'::jsonb)
     where id = r.id;
  end loop;
end $$;
