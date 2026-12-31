#!/usr/bin/env python3
"""Aplica a las DOS bases (la de Ramon y la del amigo) las migraciones de App/supabase que les falten.

Version para Linux de migrar.ps1. Cada base guarda las que ya tiene en la tabla public.migraciones (migracion 041).

    python3 migrar.py        -> muestra lo que falta en cada base y pide confirmacion antes de aplicar
    python3 migrar.py --ver  -> solo muestra lo que falta
    python3 migrar.py --si   -> aplica sin preguntar

Usa la Supabase CLI con la sesion ya iniciada: App/herramientas esta enlazada a la base de Ramon y
App/herramientas_amigo a la del amigo. No necesita ni muestra contrasenas.
"""
import argparse
import sys

from copia_seguridad import APP, AQUI, BASES, CLI, consulta, ejecutar


def main():
    p = argparse.ArgumentParser(description="Aplica las migraciones que falten en las dos bases de SIMon")
    p.add_argument("--ver", action="store_true", help="solo muestra lo que falta")
    p.add_argument("--si", action="store_true", help="aplica sin preguntar")
    args = p.parse_args()
    if not CLI.exists():
        print(f"Falta la Supabase CLI: ejecutar npm ci en {AQUI}")
        return 1

    ficheros = sorted((APP / "supabase").glob("*.sql"), key=lambda f: f.name)
    plan = []
    for nombre, carpeta in BASES.items():
        hechas = set()
        if consulta(carpeta, "select to_regclass('public.migraciones') is not null as hay;")[0]["hay"]:
            hechas = {x["nombre"] for x in consulta(carpeta, "select nombre from public.migraciones;")}
            faltan = [f for f in ficheros if f.stem not in hechas]
        else:
            # Sin la tabla, la primera que se aplica es la 041 (que da por aplicadas las anteriores)
            faltan = [f for f in ficheros if f.stem >= "041"]
        print(f"[{nombre}] {len(hechas)} migraciones registradas; faltan {len(faltan)}: {', '.join(f.stem for f in faltan)}")
        plan.append((nombre, carpeta, faltan))

    total = sum(len(faltan) for _, _, faltan in plan)
    if not total:
        print("Las dos bases estan al dia.")
        return 0
    if args.ver:
        return 0
    if not args.si and input(f"Aplicar {total} migraciones? (s/n) ").strip().lower() != "s":
        print("Cancelado.")
        return 0

    for nombre, carpeta, faltan in plan:
        for f in faltan:
            print(f"[{nombre}] aplicando {f.name}...", flush=True)
            # Si una falla, se para aqui: las siguientes pueden depender de ella
            ejecutar(carpeta, f.read_text(encoding="utf-8-sig"))
            ejecutar(carpeta, f"insert into public.migraciones (nombre) values ('{f.stem}') on conflict do nothing;")
    print("Hecho. Las dos bases estan al dia.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
