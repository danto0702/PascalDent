-- Se venden dos planes: Básico y Completo (antes Premium). El Pro deja de ofrecerse, pero se conserva por las clínicas y pagos que lo nombran.
begin;

alter table pascaldent.plans add column en_venta boolean not null default true;

update pascaldent.plans set en_venta = false where code = 'pro';
update pascaldent.plans set description = 'Citas, historia clínica, presupuestos, abonos y recibos' where code = 'basico';
update pascaldent.plans set name = 'Completo', description = 'Todo lo del Básico, más cuotas, varios medios de pago, QR, convenios, reportes y RIPS' where code = 'premium';

-- Los abonos se aplican a un presupuesto: sin ellos, la caja del Básico no servía para cobrar tratamientos.
insert into pascaldent.plan_features (plan_id, feature_code)
select id, 'presupuestos' from pascaldent.plans where code = 'basico'
on conflict do nothing;

-- El modo Simple (consultorio propio) muestra todo lo del Básico.
insert into pascaldent.ui_mode_features (mode_code, feature_code)
select 'simple', c from unnest(array['presupuestos', 'consentimientos', 'recordatorios']) c
on conflict do nothing;
update pascaldent.ui_modes set description = 'Lo esencial: agenda, pacientes, historia, presupuestos y caja' where code = 'simple';

commit;
