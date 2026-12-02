#!/usr/bin/env python3
"""Déchiffre une copie en ligne BCD (.bcdx) en base SQLite, sans BCD. Usage : python3 dechiffrer-bcdx.py copie.bcdx sortie.sqlite (format décrit dans format.md)"""
import getpass
import gzip
import hashlib
import re
import sys
import unicodedata

from cryptography.hazmat.primitives.ciphers.aead import AESGCM


def normaliser(phrase: str) -> bytes:
    # NFC, minuscules, sans espaces ni tirets (U+002D, U+2010 à U+2015)
    p = unicodedata.normalize('NFC', phrase).lower()
    return re.sub(r'[\s\-‐-―]+', '', p).encode('utf-8')


def dechiffrer(donnees: bytes, phrase: str) -> bytes:
    entete, corps = donnees[:33], donnees[33:]
    if entete[:4] != b'BCDX':
        raise ValueError("pas un fichier .bcdx")
    if entete[4] != 1:
        raise ValueError(f"version {entete[4]} inconnue")
    sel, nonce = entete[5:21], entete[21:33]
    cle = hashlib.scrypt(normaliser(phrase), salt=sel, n=2**15, r=8, p=1, maxmem=64 * 1024 * 1024, dklen=32)
    # corps = texte chiffré suivi de l'étiquette GCM (16 octets) ; l'en-tête est authentifié (AAD)
    return gzip.decompress(AESGCM(cle).decrypt(nonce, corps, entete))


if __name__ == '__main__':
    source, cible = sys.argv[1], sys.argv[2]
    base = dechiffrer(open(source, 'rb').read(), getpass.getpass('Phrase secrète : '))
    assert base[:16] == b'SQLite format 3\x00'
    open(cible, 'wb').write(base)
    print(f'{cible} : {len(base)} octets')
