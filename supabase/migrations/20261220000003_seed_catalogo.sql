begin;

-- Seed: catálogo de features del MVP, planes, modos de interfaz y roles de sistema.
-- Precios de los planes: pendientes del dueño (quedan en NULL).

insert into pascaldent.features (code, module, name, description, depends_on) values
  ('agenda',           'agenda',        'Agenda',                'Agenda por día/semana, profesional y sillón',                '{}'),
  ('pacientes',        'pacientes',     'Pacientes',             'Ficha configurable del paciente',                            '{}'),
  ('historia_clinica', 'clinica',       'Historia clínica',      'Historia clínica con trazabilidad (Res. 1995/1999)',         '{pacientes}'),
  ('odontograma',      'clinica',       'Odontograma',           'Odontograma y estados dentales',                             '{historia_clinica}'),
  ('evoluciones',      'clinica',       'Evoluciones',           'Evoluciones clínicas y diagnósticos CIE-10',                 '{historia_clinica}'),
  ('recetas',          'clinica',       'Recetas',               'Recetas y órdenes',                                          '{evoluciones}'),
  ('consentimientos',  'clinica',       'Consentimientos',       'Consentimientos con firma en pantalla y hash',               '{pacientes}'),
  ('presupuestos',     'tratamientos',  'Presupuestos',          'Precios CUPS, servicios, presupuestos y planes',             '{pacientes}'),
  ('convenios',        'tratamientos',  'Convenios',             'Convenios y listas de precios por convenio',                 '{presupuestos}'),
  ('caja',             'cobros',        'Caja',                  'Caja, recibos y anulaciones',                                '{pacientes}'),
  ('cobros_flexibles', 'cobros',        'Cobros flexibles',      'Pagos parciales y mixtos, saldo a favor y cuotas',           '{caja,presupuestos}'),
  ('pago_wompi',       'cobros',        'Pagos con Wompi',       'Enlaces de pago y conciliación con Wompi',                   '{caja}'),
  ('pago_qr',          'cobros',        'Pagos con QR',          'QR/transferencia directa a la cuenta de la clínica',         '{caja}'),
  ('rips',             'cumplimiento',  'RIPS',                  'Generación y validación de RIPS (requiere precios CUPS)',    '{presupuestos,historia_clinica}'),
  ('reportes',         'reportes',      'Reportes',              'Reportes de recaudo y gestión',                              '{}'),
  ('sucursales',       'plataforma',    'Sucursales',            'Varias sedes y sillones por clínica',                        '{}'),
  ('recordatorios',    'agenda',        'Recordatorios',         'Recordatorios por correo y enlaces wa.me',                   '{agenda}');

insert into pascaldent.plans (code, name, description, included_professionals) values
  ('basico',  'Básico',  'Agenda, pacientes, historia clínica y caja',                1),
  ('pro',     'Pro',     'Básico + presupuestos, convenios y cobros flexibles',       1),
  ('premium', 'Premium', 'Todo el catálogo, incluido RIPS y varias sucursales',       1);

insert into pascaldent.plan_features (plan_id, feature_code)
select p.id, f.code from pascaldent.plans p join pascaldent.features f on
  (p.code = 'premium')
  or (p.code = 'pro' and f.code <> all (array['rips', 'sucursales']))
  or (p.code = 'basico' and f.code = any (array['agenda', 'pacientes', 'historia_clinica', 'odontograma',
                                                 'evoluciones', 'recetas', 'consentimientos', 'caja', 'recordatorios']));

insert into pascaldent.ui_modes (code, name, description) values
  ('simple',   'Simple',   'Lo esencial: agenda, pacientes, historia y caja'),
  ('estandar', 'Estándar', 'Uso diario completo de un consultorio'),
  ('completo', 'Completo', 'Todas las funciones del plan');

insert into pascaldent.ui_mode_features (mode_code, feature_code)
select 'simple', c from unnest(array['agenda', 'pacientes', 'historia_clinica', 'odontograma', 'evoluciones', 'recetas', 'caja']) c
union all
select 'estandar', c from unnest(array['agenda', 'pacientes', 'historia_clinica', 'odontograma', 'evoluciones', 'recetas', 'caja',
  'consentimientos', 'presupuestos', 'convenios', 'recordatorios', 'cobros_flexibles', 'pago_qr', 'reportes']) c
union all
select 'completo', code from pascaldent.features;

-- Roles de sistema (clinic_id nulo).
insert into pascaldent.roles (clinic_id, code, name, is_system) values
  (null, 'owner',       'Dueño',          true),
  (null, 'admin',       'Administrador',  true),
  (null, 'profesional', 'Profesional',    true),
  (null, 'asistente',   'Asistente',      true),
  (null, 'recepcion',   'Recepción',      true),
  (null, 'caja',        'Caja',           true);

-- Restricciones por rol: solo filas "false" para lo que el rol NO debe ver. Se evita sembrar "true"
-- para que apagar un módulo a nivel clínica siga funcionando. owner y admin no tienen restricciones.
with allowed(role_code, feature_code) as (values
  ('profesional', 'agenda'), ('profesional', 'pacientes'), ('profesional', 'historia_clinica'),
  ('profesional', 'odontograma'), ('profesional', 'evoluciones'), ('profesional', 'recetas'),
  ('profesional', 'consentimientos'), ('profesional', 'presupuestos'), ('profesional', 'recordatorios'),
  ('asistente', 'agenda'), ('asistente', 'pacientes'), ('asistente', 'historia_clinica'), ('asistente', 'odontograma'), ('asistente', 'recordatorios'),
  ('recepcion', 'agenda'), ('recepcion', 'pacientes'), ('recepcion', 'recordatorios'), ('recepcion', 'convenios'),
  ('recepcion', 'caja'), ('recepcion', 'presupuestos'), ('recepcion', 'cobros_flexibles'), ('recepcion', 'pago_qr'),
  ('caja', 'pacientes'), ('caja', 'presupuestos'), ('caja', 'caja'), ('caja', 'cobros_flexibles'), ('caja', 'pago_wompi'),
  ('caja', 'pago_qr'), ('caja', 'reportes')
)
insert into pascaldent.role_features (role_id, clinic_id, feature_code, enabled)
select r.id, null, f.code, false
from pascaldent.roles r
cross join pascaldent.features f
where r.clinic_id is null and r.code in ('profesional', 'asistente', 'recepcion', 'caja')
  and not exists (select 1 from allowed a where a.role_code = r.code and a.feature_code = f.code);

commit;
