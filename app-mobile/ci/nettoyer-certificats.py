"""Supprime chez Apple les certificats « Apple Development » créés par Xcode
pendant un envoi automatique (Mac jetable de GitHub), pour ne pas les accumuler.
Ne touche pas aux certificats de distribution. Variables : ASC_KEY_ID, ASC_ISSUER_ID,
ASC_KEY_PATH ; arguments : numéros de série des certificats créés sur ce Mac."""
import json, os, sys, time, urllib.request
import jwt  # pip install pyjwt cryptography

series = {s.lower().lstrip('0') for s in sys.argv[1:] if s.strip()}
if not series:
    print('Aucun certificat de développement à supprimer.')
    sys.exit(0)
cle = open(os.environ['ASC_KEY_PATH']).read()
jeton = jwt.encode({'iss': os.environ['ASC_ISSUER_ID'], 'iat': int(time.time()),
                    'exp': int(time.time()) + 600, 'aud': 'appstoreconnect-v1'},
                   cle, algorithm='ES256', headers={'kid': os.environ['ASC_KEY_ID']})

def appel(methode, url):
    req = urllib.request.Request(url, method=methode, headers={'Authorization': f'Bearer {jeton}'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or b'{}')

url = 'https://api.appstoreconnect.apple.com/v1/certificates?limit=200&filter[certificateType]=DEVELOPMENT,IOS_DEVELOPMENT'
for c in appel('GET', url).get('data', []):
    if c['attributes'].get('serialNumber', '').lower().lstrip('0') in series:
        appel('DELETE', f"https://api.appstoreconnect.apple.com/v1/certificates/{c['id']}")
        print('Certificat de développement temporaire supprimé :', c['attributes'].get('name'))
