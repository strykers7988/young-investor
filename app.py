"""Young Investor — 2270 Financial Modeling, Nova SBE, group CI.

A Streamlit app that serves the group's website: the briefing, the live monitor and the check against the
notebook. When the app starts it downloads the data with the notebook's own code (data_source.py); if Yahoo
Finance refuses the download, it uses a stored copy of the same data (data/data_snapshot.json). Every figure is
then computed in the browser by site/strategy.js, a line-by-line translation of the notebook's backtest,
cumulative, drawdown and performance functions.

Run locally:  pip install -r requirements.txt  then  streamlit run app.py
"""

import base64
import json
import re
from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components

from data_source import load_data

SITE = Path(__file__).parent / 'site'
PAGES = ['index.html', 'monitor.html', 'test.html']

st.set_page_config(page_title='Young Investor', page_icon='📈', layout='wide',
                   initial_sidebar_state='collapsed')

# the site fills the whole window: no Streamlit header, padding or footer around it
st.markdown("""
<style>
  header[data-testid="stHeader"], #MainMenu, footer, [data-testid="stToolbar"], [data-testid="stDecoration"] { display: none !important; }
  .stApp, [data-testid="stAppViewContainer"], [data-testid="stMain"] { background: #f3f6fa; }
  [data-testid="stMainBlockContainer"], .block-container { padding: 0 !important; max-width: none !important; }
  [data-testid="stVerticalBlock"] { gap: 0 !important; }
  [data-testid="stElementContainer"]:has(iframe) { line-height: 0; }
  iframe { display: block; width: 100% !important; height: 100vh !important; height: 100dvh !important; border: 0; }
</style>
""", unsafe_allow_html=True)


@st.cache_data(show_spinner='Downloading prices from Yahoo Finance and the ECB rate…')
def data_json() -> str:
    """The notebook's data, downloaded once per server start and shared by every visitor."""
    return json.dumps(load_data(), separators=(',', ':'))


def font_css() -> str:
    """fonts.css with the font files embedded, so the pages need no other request."""
    css = (SITE / 'fonts.css').read_text(encoding='utf-8')

    def embed(m):
        b64 = base64.b64encode((SITE / m.group(1)).read_bytes()).decode()
        return f'url(data:font/woff2;base64,{b64})'
    return re.sub(r'url\(([^)]+\.woff2)\)', embed, css)


def page_html(name: str) -> str:
    """One page of the site with its own stylesheets and scripts inlined; data.js becomes the downloaded data."""
    html = (SITE / name).read_text(encoding='utf-8')
    html = html.replace('<link rel="stylesheet" href="fonts.css">', '<!--FONTS-->')

    def css(m):
        return '<style>\n' + (SITE / m.group(1)).read_text(encoding='utf-8') + '\n</style>'
    html = re.sub(r'<link rel="stylesheet" href="(?!https?:)([^"]+\.css)">', css, html)

    def js(m):
        if m.group(1) == 'data.js':
            return '<script>const DATA = /*DATA*/null;</script>'
        return '<script>\n' + (SITE / m.group(1)).read_text(encoding='utf-8') + '\n</script>'
    return re.sub(r'<script src="(?!https?:)([^"]+\.js)"></script>', js, html)


def safe(obj) -> str:
    """JSON that can sit inside a <script> element."""
    return json.dumps(obj).replace('</', '<\\/')


try:
    data = data_json()
except Exception as err:  # no internet, Yahoo or the ECB unavailable
    st.error(f'The data could not be downloaded from Yahoo Finance or the ECB ({err}). Please reload in a minute.')
    st.stop()

pages = {name: page_html(name) for name in PAGES}

# A small shell that shows one page at a time in a frame and follows the links between pages,
# so the three pages of the site work inside the app as they do on their own.
shell = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<style>html, body {{ margin: 0; height: 100%; background: #f3f6fa; overflow: hidden; }}
iframe {{ border: 0; width: 100%; height: 100%; display: block; }}</style></head>
<body><iframe id="page" title="Young Investor"></iframe>
<script>
const PAGES = {safe(pages)};
const FONTS = {safe('<style>' + font_css() + '</style>')};
const DATA_JSON = {safe(data)};
const frame = document.getElementById('page');
const LINK = /^(index|monitor|test)\\.html(\\?[^#]*)?(#.*)?$/;

function go(name, query, hash) {{
  const head = '<head><script>window.YI_QUERY = ' + JSON.stringify(query || '') + ';<\\/script>';
  const html = PAGES[name].replace('<head>', () => head).replace('<!--FONTS-->', () => FONTS)
                          .replace('/*DATA*/null', () => DATA_JSON);
  frame.onload = () => {{
    const doc = frame.contentDocument;
    doc.addEventListener('click', e => {{
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href');
      const m = href.match(LINK);
      if (m) {{ e.preventDefault(); go(m[1] + '.html', m[2], m[3]); return; }}
      if (href.startsWith('#')) {{                       // same-page anchors scroll inside the frame
        const t = href.length > 1 && doc.getElementById(href.slice(1));
        if (t) {{ e.preventDefault(); t.scrollIntoView({{ behavior: 'smooth' }}); }}
        else if (href === '#') {{ e.preventDefault(); }}
      }}
    }}, true);
    if (hash && hash.length > 1) {{ const t = doc.getElementById(hash.slice(1)); if (t) t.scrollIntoView(); }}
    else frame.contentWindow.scrollTo(0, 0);
  }};
  frame.srcdoc = html;
}}
go('index.html', '', '');
</script></body></html>"""

components.html(shell, height=900, scrolling=False)
