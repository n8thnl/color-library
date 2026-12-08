#!/usr/bin/env python3
"""Adds a strict Content-Security-Policy to the app's copy of the page (build step).
Only the page's own inline scripts may run (allowed by hash), and the page can't load or send
anything outside the app: injected markup can't run script or leak data even if it gets in."""
import base64, hashlib, re, sys

path = sys.argv[1]
html = open(path, encoding='utf-8').read()
scripts = re.findall(r'<script>(.*?)</script>', html, re.S)
if re.search(r'<script\s+[^>]*src=', html) or not scripts:
    sys.exit('add-csp: expected only inline <script> blocks')
hashes = ' '.join("'sha256-%s'" % base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() for s in scripts)
policy = '; '.join([
    "default-src 'none'",
    f"script-src {hashes}",
    "style-src 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "connect-src 'self' blob: data:",
    "font-src 'self' data:",
    "base-uri 'none'", "form-action 'none'", "frame-src 'none'", "object-src 'none'",
])
meta = f'<meta http-equiv="Content-Security-Policy" content="{policy}">'
html, n = re.subn(r'(<head[^>]*>)', r'\1\n' + meta.replace('\\', '\\\\'), html, count=1)
if n != 1: sys.exit('add-csp: no <head>')
open(path, 'w', encoding='utf-8').write(html)
print(f'CSP added ({len(scripts)} script hashes)')
