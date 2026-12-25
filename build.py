"""Builds the site in docs/: index.html (home page, from home.html), play.html (the game, from game.html, the artifact body),
404.html, robots.txt and sitemap.xml. Pass the site address to build for a custom domain: python3 build.py https://example.com/"""
import sys
BASE=sys.argv[1] if len(sys.argv)>1 else 'https://fullsteamquest.com/'
assert BASE.startswith('https://') and BASE.endswith('/'), BASE

# Anonymous play counts. This is the one switch: change 'provider' and rebuild.
#   'none'       send nothing (default)
#   'plausible'  cookie-free page views plus the game's four events (game_start, question_answered, delivery_complete, train_switched)
#   'cloudflare' cookie-free page views only (Cloudflare Web Analytics has no custom events)
# Neither option sets cookies or collects names, emails or anything a player types. Browsers that send
# Do Not Track or Global Privacy Control load no analytics script at all.
ANALYTICS={
    'provider':'none',
    'plausible_domain':'fullsteamquest.com',                 # the site name registered in Plausible
    'plausible_src':'https://plausible.io/js/script.js',     # or the per-site script URL Plausible gives you
    'cloudflare_token':'',                                   # the token from the Cloudflare Web Analytics snippet
}
assert ANALYTICS['provider'] in ('none','plausible','cloudflare'), ANALYTICS['provider']
import json as _json
def analytics_head():
    p=ANALYTICS['provider']
    if p=='none': return ''
    if p=='plausible':
        attrs={'data-domain':ANALYTICS['plausible_domain']}; src=ANALYTICS['plausible_src']
        stub='window.plausible=window.plausible||function(){(window.plausible.q=window.plausible.q||[]).push(arguments)};'
    else:
        assert ANALYTICS['cloudflare_token'], 'set cloudflare_token'
        attrs={'data-cf-beacon':_json.dumps({'token':ANALYTICS['cloudflare_token']})}; src='https://static.cloudflareinsights.com/beacon.min.js'; stub=''
    return ('<script>(function(){if(navigator.doNotTrack==="1"||navigator.globalPrivacyControl===true)return;'
            f'window.FSQ_ANALYTICS={_json.dumps({"provider":p})};{stub}'
            f'var s=document.createElement("script"),a={_json.dumps(attrs)};s.defer=true;s.src={_json.dumps(src)};'
            'for(var k in a)s.setAttribute(k,a[k]);document.head.appendChild(s);})();</script>\n')
PRIVACY_OFF='No accounts, no ads, no chat and no cookies. The game sends nothing anywhere, and it never asks for a name, an email or a birthday. The fonts and the 3D library are served from this site, so there are no third-party trackers. The site is plain files on GitHub Pages, so GitHub sees what any web host sees when a page loads, and that is all. Progress saves in the browser on the device being used, so clearing site data resets it.'
PRIVACY_ON='No accounts, no ads, no chat and no cookies. It never asks for a name, an email or a birthday. The site keeps anonymous totals only, such as how many games were started and how many deliveries were made, with nothing that identifies a player or a device. Browsers set to Do Not Track or Global Privacy Control are not counted at all. Progress saves in the browser on the device being used, so clearing site data resets it.'
g=open('game.html',encoding='utf8').read()
g=g.replace('url(docs/img/summit.jpg)','url(img/summit.jpg)')
for drop in ['<meta charset="utf-8">\n','<title>Full Steam Quest</title>\n','<meta name="claude:viewport-fit-sides" content="cover">\n']:
    assert drop in g, drop
    g=g.replace(drop,'',1)
import re as _re
g,_n=_re.subn(r'<meta name="claude:search" content="[^"]*">\n','',g,count=1); assert _n==1
DESC='A free 3D train game a dad built for his second grader, with K to 8 grade levels. Drive to the platform, answer a question to load the freight, and deliver it. Real railroad signals and whistle codes, open source, one file, no ads, no accounts and no tracking.'
head=f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Play Full Steam Quest</title>
<meta name="description" content="{DESC}">
<link rel="canonical" href="{BASE}play.html">
<meta name="theme-color" content="#0d0f10">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Full Steam Quest">
<link rel="apple-touch-icon" href="img/touch-icon.png">
<link rel="manifest" href="app.webmanifest">
<meta property="og:type" content="website">
<meta property="og:title" content="Full Steam Quest">
<meta property="og:description" content="{DESC}">
<meta property="og:url" content="{BASE}play.html">
<meta property="og:image" content="{BASE}og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%9A%82%3C/text%3E%3C/svg%3E">
{analytics_head()}<style>:root{{box-sizing:border-box}}body{{margin:0;padding:0}}img{{max-width:100%}}[hidden]:not([hidden=until-found i]){{display:none!important}}</style>
</head><body>
'''
for a,b in [('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@500;600;700&display=swap">','<link rel="stylesheet" href="fonts.css">'),('<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>','<script src="three.min.js"></script>')]:
    assert a in g, a
    g=g.replace(a,b,1)
import re
g,n=re.subn(r'<p id="siteLink">.*?</p>','<p><a href="parents.html" style="color:var(--amber)">Grown-ups guide</a></p>',g,count=1)
assert n==1
open('docs/play.html','w',encoding='utf8').write(head+g+'\n</body></html>\n')
# The grown-ups page is hand-written in docs/parents.html. Only its privacy paragraph follows the ANALYTICS switch.
pp=open('docs/parents.html',encoding='utf8').read()
pp,n=re.subn(r'(<p id="privacy">).*?(</p>)',lambda m:m.group(1)+(PRIVACY_OFF if ANALYTICS['provider']=='none' else PRIVACY_ON)+m.group(2),pp,count=1,flags=re.S)
assert n==1
pp,n=re.subn(r'<link rel="canonical" href="[^"]*">',f'<link rel="canonical" href="{BASE}parents.html">',pp,count=1); assert n==1
open('docs/parents.html','w',encoding='utf8').write(pp)

# Home page
PRIV_SHORT_OFF='No accounts, no ads, no chat and no cookies. The game sends nothing anywhere and never asks for a name, an email or a birthday.'
PRIV_SHORT_ON='No accounts, no ads, no chat and no cookies. It never asks for a name, an email or a birthday. The site keeps anonymous totals only, with nothing that identifies a player or a device.'
h=open('home.html',encoding='utf8').read()
for k,v in [('{{BASE}}',BASE),('{{DESC}}',DESC),('{{ANALYTICS}}',analytics_head()),('{{PRIVACY_SHORT}}',PRIV_SHORT_OFF if ANALYTICS['provider']=='none' else PRIV_SHORT_ON)]:
    assert k in h, k
    h=h.replace(k,v)
assert '{{' not in h
open('docs/index.html','w',encoding='utf8').write(h)

# Today's five. The questions in docs/daily/ come from tools/make-daily.mjs, which reads them out of the built game.
d=open('today.html',encoding='utf8').read()
for k,v in [('{{BASE}}',BASE),('{{ANALYTICS}}',analytics_head())]:
    assert k in d, k
    d=d.replace(k,v)
assert '{{' not in d
open('docs/today.html','w',encoding='utf8').write(d)
import shutil as _sh
for f in ('daily.js','daily.css'): _sh.copyfile(f,'docs/'+f)

# 404 page. Pages serves it for any missing path, at any depth, so every link in it is absolute.
open('docs/404.html','w',encoding='utf8').write(f"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Page not found | Full Steam Quest</title>
<meta name="robots" content="noindex">
<link rel="stylesheet" href="{BASE}fonts.css">
<style>
:root{{color-scheme:dark}}
body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0f10;color:#ece8df;font:18px/1.5 'Barlow','Helvetica Neue',Arial,sans-serif;text-align:center}}
main{{padding:32px 20px;max-width:520px}}
.sig{{display:inline-grid;gap:10px;padding:14px 12px;border-radius:14px;background:#16191b;border:1px solid rgba(236,232,223,.14);margin-bottom:22px}}
.sig i{{width:26px;height:26px;border-radius:50%;background:#2a2e31;display:block}} .sig i:first-child{{background:#e5484d;box-shadow:0 0 22px #e5484d}}
h1{{font:700 clamp(40px,9vw,64px)/1 'Barlow Condensed','Arial Narrow',Arial,sans-serif;text-transform:uppercase;margin:0 0 10px}}
p{{color:#a9a498;margin:0 0 24px}}
a.btn{{display:inline-block;background:#f0b03c;color:#17130a;font:700 20px 'Barlow Condensed','Arial Narrow',Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;padding:15px 28px;border-radius:10px;margin:6px}}
a.btn.ghost{{background:none;color:#ece8df;border:1px solid rgba(236,232,223,.45)}}
</style></head><body><main>
<div class="sig" aria-hidden="true"><i></i><i></i><i></i></div>
<h1>Red signal</h1>
<p>This track does not go anywhere. The page you were looking for is not here.</p>
<a class="btn" href="{BASE}play.html">Play the game</a><a class="btn ghost" href="{BASE}">Home</a>
</main></body></html>
""")

# Search listing basics
# Add to Home Screen on a phone opens the game full screen, with no browser bars. Same-site files only.
import json as _json
open('docs/app.webmanifest','w',encoding='utf8').write(_json.dumps({"name":"Full Steam Quest","short_name":"Full Steam","start_url":"play.html","scope":"./","display":"fullscreen","background_color":"#0d0f10","theme_color":"#0d0f10","icons":[{"src":"img/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"img/icon-512.png","sizes":"512x512","type":"image/png"}]},indent=1)+'\n')
open('docs/robots.txt','w',encoding='utf8').write(f'User-agent: *\nAllow: /\n\nSitemap: {BASE}sitemap.xml\n')
import datetime, os
today=datetime.date.today().isoformat()
open('docs/sitemap.xml','w',encoding='utf8').write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'  <url><loc>{BASE}{u}</loc><lastmod>{today}</lastmod></url>\n' for u in ('','play.html','today.html','parents.html'))+'</urlset>\n')

# Custom domain: Pages reads docs/CNAME. It is written only when BASE is not the github.io address, because
# once it is there github.io redirects to the custom domain, which must already be bought and pointed at Pages.
from urllib.parse import urlparse
host=urlparse(BASE).netloc
if host.endswith('github.io'):
    if os.path.exists('docs/CNAME'): os.remove('docs/CNAME')
else:
    assert urlparse(BASE).path=='/', 'a custom domain serves the site from its root'
    open('docs/CNAME','w').write(host+'\n')
print('built',len(head+g),'home',len(h),'base:',BASE,'analytics:',ANALYTICS['provider'])
