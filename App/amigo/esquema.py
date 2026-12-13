# -*- coding: utf-8 -*-
"""Esquema de SIMon para una instancia nueva (vacia), a partir de las migraciones de app/supabase.

Aplica las migraciones en orden quitando lo que son datos de la instancia de Ramon:
- 014: solo la tabla cuentas (sin las cuentas de Ramon ni la asignacion de sus ordenes).
- 025d y 028: peticiones y precios de activos concretos de Ramon (ids que no existen en una base vacia).
Los UPDATE/DELETE sobre datos de Ramon que quedan no afectan a nada en una base vacia.
Salida: una carpeta (argumento; por defecto salida/esquema) con un .sql por migracion, para aplicarlas
de una en una y ver en cual falla algo.
"""
import os, re, sys

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIG = os.path.join(APP, 'supabase')
SALTAR = {'025d_extra.sql', '028_series_dws_gs.sql'}

def clave(f):
    m = re.match(r'(\d+)([a-z]?)_', f)
    return (int(m.group(1)), m.group(2))

def leer(f):
    t = open(os.path.join(MIG, f), encoding='utf-8-sig').read()
    if f == '014_cuentas.sql':
        lineas = t.splitlines()
        corte = next(i for i, l in enumerate(lineas) if l.startswith('insert into public.cuentas'))
        lineas = [l for l in lineas[:corte] if not l.startswith('insert into public.plataformas')
                  and not l.lstrip().startswith("where not exists (select 1 from public.plataformas")]
        t = '\n'.join(lineas)
    return t

def main():
    salida = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'salida', 'esquema')
    os.makedirs(salida, exist_ok=True)
    fic = sorted((f for f in os.listdir(MIG) if f.endswith('.sql') and re.match(r'\d+[a-z]?_', f)), key=clave)
    n = 0
    for f in fic:
        if f in SALTAR:
            continue
        open(os.path.join(salida, f), 'w', encoding='utf-8').write(leer(f).rstrip() + '\n')
        n += 1
    print(f'{n} migraciones -> {salida}')

if __name__ == '__main__':
    main()
