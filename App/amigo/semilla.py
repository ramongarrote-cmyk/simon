# -*- coding: utf-8 -*-
"""SQL de puesta a punto de una instancia nueva de SIMon (despues del esquema y de importar_excel.py).

Uso: python semilla.py <salida.sql> --nombre NOMBRE --correo CORREO [--segundo NOMBRE2] [--inicio AAAA-MM-01]
     [--aportacion EUR_MES (por defecto 0: no heredar la de Ramon)] [--objetivos RV,ORO,RF,CASH]

- Nombres y correo son datos personales: la salida va al scratchpad y se borra tras cargarla.
- El correo es el del usuario que el propio amigo crea en Authentication (con su contrasena): aqui solo se le
  da de alta en usuarios_app para que las politicas RLS (es_miembro()) le dejen ver sus datos.
- Sin --segundo: una sola persona (se borra el titular 2; la fila "Ganancial" queda vacia).
- Crea una cuenta por plataforma a nombre del titular 1 y se la asigna a sus ordenes.
"""
import argparse

def q(s): return "'" + str(s).replace("'", "''") + "'"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('salida'); ap.add_argument('--nombre', required=True); ap.add_argument('--correo', required=True)
    ap.add_argument('--segundo'); ap.add_argument('--inicio'); ap.add_argument('--aportacion', type=float, default=0.0)
    ap.add_argument('--objetivos', default='0.30,0.25,0.25,0.20')
    a = ap.parse_args()
    rv, oro, rf, cash = (float(x) for x in a.objetivos.split(','))
    assert abs(rv + oro + rf + cash - 1) < 1e-9, 'los objetivos deben sumar 1'
    s = ['begin;',
         f'update public.titulares set nombre = {q(a.nombre)} where id = 1;']
    if a.segundo:
        s.append(f'update public.titulares set nombre = {q(a.segundo)} where id = 2;')
    else:
        s.append('delete from public.titulares where id = 2;')
    s += [
        f"update public.objetivos set peso = case pata when 'RV' then {rv} when 'ORO' then {oro} when 'RF' then {rf} when 'CASH' then {cash} end;",
        # la restriccion de 014 lleva los nombres de la instancia de Ramon: aqui vale cualquier titular
        'alter table public.cuentas drop constraint if exists cuentas_titular_check;',
        'alter table public.cuentas drop constraint if exists cuentas_cotitular_check;',
        f"insert into public.cuentas (nombre, plataforma_id, titular, origen_defecto) "
        f"select p.nombre || ' ' || {q(a.nombre)}, p.id, {q(a.nombre)}, 1 from public.plataformas p on conflict (nombre) do nothing;",
        f"update public.operaciones o set cuenta_id = c.id from public.cuentas c "
        f"where c.plataforma_id = o.plataforma_id and c.titular = {q(a.nombre)} and o.cuenta_id is null;",
        "update public.configuracion set valor = jsonb_set(valor, '{titular_id}', '1') where clave = 'aportacion';",
    ]
    s.append(f"update public.configuracion set valor = jsonb_set(valor, '{{importe_mensual}}', '{a.aportacion}') where clave = 'aportacion';")
    if a.inicio:
        s.append(f"""update public.configuracion set valor = '"{a.inicio}"' where clave = 'inicio_sistema';""")
        # Patrimonio neto: lo invertido lo calcula la app desde el inicio (no hay historico de Excel)
        s.append(f"""update public.configuracion set valor = '{{"inversiones_app_desde": "{a.inicio}"}}' where clave = 'patrimonio_neto';""")
    # Claves que en la instancia de Ramon se fijaron a mano desde la app: referencia de RF e hipotesis de la proyeccion
    s.append("update public.configuracion set valor = jsonb_set(valor, '{rf}', '\"EUNA.DE\"') where clave = 'referencias' and not valor ? 'rf';")
    s.append("""insert into public.configuracion (clave, valor) values ('hipotesis_proyeccion', '{"vol": {"RF": 0.135, "RV": 0.14, "ORO": 0.155, "CASH": 0.005}, "rent": {"RF": 0.043, "RV": 0.067, "ORO": 0.1, "CASH": 0.014}}') on conflict (clave) do nothing;""")
    s.append(f"insert into public.usuarios_app (user_id, nombre) select id, {q(a.nombre)} from auth.users "
             f"where lower(email) = lower({q(a.correo)}) on conflict (user_id) do nothing;")
    s.append(f"do $$ begin if not exists (select 1 from public.usuarios_app) then "
             f"raise exception 'No existe en Authentication el usuario con ese correo'; end if; end $$;")
    s.append('commit;')
    open(a.salida, 'w', encoding='utf-8').write('\n'.join(s) + '\n')
    print('->', a.salida)

if __name__ == '__main__':
    main()
