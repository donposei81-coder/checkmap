#!/usr/bin/env python3
"""Qualité de l'air de fond par commune, pour CheckMap.

Source : « Concentration de polluants dans l'air » (Ineris, data.gouv.fr, Licence Ouverte) :
concentrations moyennes annuelles modélisées de NO2, PM2,5, PM10 et O3 pour chaque commune
de France métropolitaine, depuis 2009. On garde la dernière année publiée pour chaque commune
et on découpe par département, pour que l'appli ne lise que quelques kilo-octets.

Python 3.9+, sans dépendance.

    python air_ineris.py --sortie air                 # télécharge le fichier des communes (environ 120 Mo)
    python air_ineris.py --csv communes.csv --sortie air
    python air_ineris.py --sortie air --verifie 69123

Fichiers produits :
    index.json  : {"annee": 2024, "communes": 34000, "source": "...", "maj": "2026-11-30"}
    {dep}.json  : {"a": 2024, "c": {"69123": [no2, pm25, pm10, o3], ...}}   valeurs en µg/m³, au dixième
"""
import argparse
import csv
import io
import json
import os
import shutil
import sys
import time
import urllib.request
import datetime as dt

# Lien stable vers la dernière version du fichier « commune » du jeu de données
URL = 'https://www.data.gouv.fr/api/1/datasets/r/314cd14d-cab2-4082-9448-d8755bf1dbab'
JEU = 'https://www.data.gouv.fr/api/1/datasets/concentration-de-polluants-dans-lair/'
UA = 'CheckMap-air/1.0'
POLLUANTS = ['NO2', 'PM2.5', 'PM10', 'O3']


def telecharge(url, dest):
    for essai in range(5):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=300) as r, open(dest, 'wb') as f:
                shutil.copyfileobj(r, f, 1 << 20)
            return
        except Exception as e:  # réseau capricieux : on réessaie
            if essai == 4:
                raise
            attente = 20 * 2 ** essai
            print(f'  échec ({e}), nouvel essai dans {attente} s', flush=True)
            time.sleep(attente)


def url_communes():
    """Le lien stable d'abord ; s'il a changé, on cherche la ressource « commune » dans le jeu de données."""
    try:
        req = urllib.request.Request(JEU, headers={'User-Agent': UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            jeu = json.load(r)
        for res in jeu.get('resources', []):
            if 'commune' in (res.get('title') or '').lower() and (res.get('format') or '').lower() == 'csv':
                return res['url']
    except Exception as e:
        print(f'  jeu de données illisible ({e}) : lien stable', flush=True)
    return URL


def departement(code):
    return code[:3] if code.startswith('97') else code[:2]


def lit(chemin):
    """{code commune: {polluant: (année, valeur)}} en gardant l'année la plus récente."""
    with open(chemin, 'rb') as f:
        debut = f.read(4096).decode('utf-8-sig', 'replace')
    sep = ';' if debut.count(';') > debut.count(',') else ','
    meilleurs = {}
    with open(chemin, encoding='utf-8-sig', newline='') as f:
        lecteur = csv.DictReader(f, delimiter=sep)
        champs = lecteur.fieldnames or []
        c_code = next((c for c in champs if c.startswith('geocode') and 'commune' in c), None) or next((c for c in champs if c.startswith('geocode')), None)
        c_date = next((c for c in champs if 'date' in c or 'annee' in c), None)
        c_pol = next((c for c in champs if 'polluant' in c), None)
        c_val = next((c for c in champs if c == 'valeur'), None) or next((c for c in champs if 'valeur' in c), None)
        if not all((c_code, c_date, c_pol, c_val)):
            sys.exit(f'Colonnes inattendues : {champs}')
        print(f'  colonnes : code={c_code}, date={c_date}, polluant={c_pol}, valeur={c_val}', flush=True)
        n = 0
        for ligne in lecteur:
            n += 1
            code = (ligne[c_code] or '').strip()
            pol = (ligne[c_pol] or '').strip().upper().replace(',', '.')
            if pol not in POLLUANTS or len(code) != 5:
                continue
            try:
                annee = int(str(ligne[c_date])[:4])
                val = float(str(ligne[c_val]).replace(',', '.'))
            except ValueError:
                continue
            d = meilleurs.setdefault(code, {})
            if pol not in d or annee > d[pol][0]:
                d[pol] = (annee, val)
        print(f'  {n} lignes lues, {len(meilleurs)} communes', flush=True)
    return meilleurs


def ecrit(meilleurs, sortie):
    if os.path.isdir(sortie):
        shutil.rmtree(sortie)
    os.makedirs(sortie)
    annees = {}
    par_dep = {}
    for code, d in meilleurs.items():
        if 'NO2' not in d and 'PM2.5' not in d:
            continue
        a = max(v[0] for v in d.values())
        annees[a] = annees.get(a, 0) + 1
        vals = [round(d[p][1], 1) if p in d else None for p in POLLUANTS]
        par_dep.setdefault(departement(code), {})[code] = vals
    if not par_dep:
        sys.exit('Aucune commune lue : rien n\'est écrit.')
    annee = max(annees, key=annees.get)
    for dep, communes in par_dep.items():
        with open(os.path.join(sortie, f'{dep}.json'), 'w') as f:
            json.dump({'a': annee, 'c': communes}, f, separators=(',', ':'))
    total = sum(len(c) for c in par_dep.values())
    with open(os.path.join(sortie, 'index.json'), 'w') as f:
        json.dump({'annee': annee, 'communes': total, 'departements': len(par_dep),
                   'source': 'Ineris, Concentration de polluants dans l\'air (data.gouv.fr, Licence Ouverte)',
                   'maj': dt.date.today().isoformat()}, f, ensure_ascii=False)
    print(f'{total} communes, {len(par_dep)} départements, année {annee} ({annees})', flush=True)


def verifie(sortie, code):
    dep = departement(code)
    with open(os.path.join(sortie, f'{dep}.json')) as f:
        j = json.load(f)
    v = j['c'].get(code)
    print(f'{code} ({j["a"]}) : ' + (', '.join(f'{p} {x}' for p, x in zip(POLLUANTS, v)) if v else 'absente'))
    if not v:
        sys.exit(1)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--sortie', default='air')
    ap.add_argument('--csv', help='fichier des communes déjà téléchargé')
    ap.add_argument('--verifie', metavar='CODE_INSEE', help='affiche les valeurs d\'une commune (après génération)')
    a = ap.parse_args()
    if a.verifie:
        return verifie(a.sortie, a.verifie)
    chemin = a.csv
    if not chemin:
        chemin = '/tmp/air-communes.csv'
        url = url_communes()
        print(f'Téléchargement : {url}', flush=True)
        telecharge(url, chemin)
    ecrit(lit(chemin), a.sortie)


if __name__ == '__main__':
    main()
