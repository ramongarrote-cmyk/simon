#!/usr/bin/env python3
"""Copia de seguridad de las DOS bases (la de Ramon y la del amigo): cada tabla del esquema public en un .json.

Version para Linux de copia_seguridad.ps1. Deja las copias en Copias/aaaa-mm-dd/<base>/<tabla>.json y guarda
las 8 ultimas completas. No incluye usuarios ni contrasenas (estan en el esquema auth, que gestiona Supabase).

    python3 copia_seguridad.py              -> hace la copia
    python3 copia_seguridad.py --comprobar  -> compara la ultima copia con las filas que hay ahora en Supabase

Usa la Supabase CLI con la sesion ya iniciada; solo lee (--read-only). No necesita ni muestra contrasenas.
"""
import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

AQUI = Path(__file__).resolve().parent
APP = AQUI.parent
RAIZ = APP.parent / "Copias"
CLI = AQUI / "node_modules" / ".bin" / "supabase"
BASES = {"ramon": APP / "herramientas", "amigo": APP / "herramientas_amigo"}
GUARDAR = 8
TABLAS = ("select table_name as t from information_schema.tables "
          "where table_schema = 'public' and table_type = 'BASE TABLE' order by 1;")


def log(texto):
    linea = f"{datetime.now():%Y-%m-%d %H:%M} {texto}"
    print(linea, flush=True)
    with open(RAIZ / "copias.log", "a", encoding="utf-8") as f:
        f.write(linea + "\n")


def ejecutar(carpeta, sql, solo_leer=False):
    """Ejecuta el SQL en la base enlazada a esa carpeta y devuelve la salida de la CLI."""
    with tempfile.NamedTemporaryFile("w", dir=carpeta, prefix="q_tmp_", suffix=".sql", encoding="utf-8") as f:
        f.write(sql)
        f.flush()
        # --agent no -o json: sin esto la CLI cambia de formato segun quien la llame
        r = subprocess.run(
            [str(CLI), "db", "query", "--remote", *(["--read-only"] if solo_leer else []), "--yes",
             "--agent", "no", "-o", "json", "-f", Path(f.name).name],
            cwd=carpeta, stdin=subprocess.DEVNULL, capture_output=True, text=True, encoding="utf-8", timeout=600)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout).strip()[-800:])
    return r.stdout


def consulta(carpeta, sql):
    """Consulta de solo lectura: devuelve las filas."""
    filas = json.loads(ejecutar(carpeta, sql, solo_leer=True))
    if not isinstance(filas, list):
        raise RuntimeError("La CLI no ha devuelto una lista de filas")
    return filas


def nombres_tablas(carpeta):
    tablas = [x["t"] for x in consulta(carpeta, TABLAS)]
    if not tablas:
        raise RuntimeError("No se ha recibido la lista de tablas")
    return tablas


def copiar(nombre, carpeta, destino):
    # Se escribe en <base>.parcial y solo toma su nombre al terminar bien: una carpeta <base> es una copia completa
    final, parcial = destino / nombre, destino / f"{nombre}.parcial"
    if parcial.exists():
        shutil.rmtree(parcial)
    parcial.mkdir(parents=True)
    tablas = nombres_tablas(carpeta)
    total = 0
    for t in tablas:
        # Una fila con toda la tabla como JSON (evita el limite de filas de la salida)
        fila = consulta(carpeta, f"select coalesce(json_agg(x), '[]'::json)::text as datos, count(*) as n from public.\"{t}\" x;")[0]
        recibidas, n = len(json.loads(fila["datos"])), int(fila["n"])
        if recibidas != n:
            raise RuntimeError(f"Tabla {t}: {recibidas} filas recibidas de {n}")
        (parcial / f"{t}.json").write_text(fila["datos"], encoding="utf-8")
        total += n
    if final.exists():
        shutil.rmtree(final)
    parcial.rename(final)
    log(f"OK {nombre}: {len(tablas)} tablas, {total} filas")


def fechas():
    return sorted((d for d in RAIZ.iterdir() if d.is_dir() and re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.name)),
                  key=lambda d: d.name, reverse=True)


def completa(d):
    return all(any((d / b).glob("*.json")) for b in BASES)


def limpiar():
    # Las copias fallidas no cuentan, para que no acaben borrando las buenas
    completas = [d for d in fechas() if completa(d)]
    if len(completas) > GUARDAR:
        limite = completas[GUARDAR - 1].name
        for d in fechas():
            if d.name < limite:
                shutil.rmtree(d)
                log(f"Borrada copia antigua {d.name}")


def comprobar():
    ultima = next((d for d in fechas() if completa(d)), None)
    if ultima is None:
        print("No hay ninguna copia completa")
        return 1
    print(f"Copia {ultima.name}")
    diferencias = 0
    for nombre, carpeta in BASES.items():
        tablas = nombres_tablas(carpeta)
        sql = " union all ".join(f"select '{t}' as t, count(*) as n from public.\"{t}\"" for t in tablas) + ";"
        remoto = {x["t"]: int(x["n"]) for x in consulta(carpeta, sql)}
        local = {f.stem: len(json.loads(f.read_text(encoding="utf-8-sig"))) for f in (ultima / nombre).glob("*.json")}
        for t in sorted(remoto.keys() | local.keys()):
            igual = remoto.get(t) == local.get(t)
            diferencias += not igual
            print(f"  {nombre:6} {t:28} copia {local.get(t)!s:>8}  Supabase {remoto.get(t)!s:>8}  {'ok' if igual else 'DISTINTA'}")
        print(f"  {nombre}: {len(local)} tablas, {sum(local.values())} filas en la copia; {sum(remoto.values())} en Supabase")
    return 1 if diferencias else 0


def main():
    p = argparse.ArgumentParser(description="Copia de seguridad de las dos bases de SIMon")
    p.add_argument("--comprobar", action="store_true", help="compara la ultima copia con Supabase")
    args = p.parse_args()
    RAIZ.mkdir(exist_ok=True)
    if not CLI.exists():
        log(f"ERROR falta la Supabase CLI: ejecutar npm ci en {AQUI}")
        return 1
    if args.comprobar:
        return comprobar()
    destino = RAIZ / f"{datetime.now():%Y-%m-%d}"
    fallos = 0
    for nombre, carpeta in BASES.items():
        try:
            copiar(nombre, carpeta, destino)
        except Exception as e:  # una base que falla no impide copiar la otra
            fallos += 1
            log(f"ERROR {nombre}: {e}")
    if not fallos:
        limpiar()
    return 1 if fallos else 0


if __name__ == "__main__":
    sys.exit(main())
