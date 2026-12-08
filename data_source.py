"""Download the data exactly as in the group notebook (Sections 1-3) and return them for the website.

The app calls load_data() when it starts and caches the result. Yahoo Finance often limits requests from
shared cloud servers ("Too Many Requests") and then returns empty or incomplete tables without an error.
So the download is retried and checked; if it still fails, the app uses data/data_snapshot.json: the same
data, built with this same code from the same sources (prices to 31 December 2025), so every figure is unchanged.
"""

import json
import time
from pathlib import Path

import pandas as pd
import yfinance as yf

# --- notebook Section 1: parameters ---
start_date = '2012-01-01'
end_date = '2026-01-01'      # yfinance excludes the end date: the last price is 31 December 2025
tickers = {'Global equity': 'URTH',
           'EM equity': 'EEM',
           'Euro bonds': 'EUNH.DE',
           'Gold': 'GLD'}
usd_assets = ['Global equity', 'EM equity', 'Gold']
fx_ticker = 'EURUSD=X'
ecb_url = ('https://data-api.ecb.europa.eu/service/data/FM/'
           'D.U2.EUR.4F.KR.DFR.LEV?format=csvdata')

SNAPSHOT = Path(__file__).parent / 'data' / 'data_snapshot.json'
N_MONTHS = 167               # February 2012 to December 2025, as in the notebook
ATTEMPTS = 3


def download() -> dict:
    # --- notebook Section 2: data ---
    data = yf.download(list(tickers.values()) + [fx_ticker], start=start_date, end=end_date,
                       interval='1d', auto_adjust=True, progress=False)
    daily = data['Close'].copy()
    daily = daily.rename(columns={v: k for k, v in tickers.items()})
    daily = daily.rename(columns={fx_ticker: 'EURUSD'})
    prices_local = daily.resample('ME').last()

    prices_eur = prices_local[list(tickers)].copy()
    for col in usd_assets:
        prices_eur[col] = prices_local[col] / prices_local['EURUSD']
    prices_usd = prices_local[list(tickers)].copy()
    prices_usd['Euro bonds'] = prices_local['Euro bonds'] * prices_local['EURUSD']
    prices_eur = prices_eur.dropna()
    prices_usd = prices_usd.loc[prices_eur.index]
    fx = prices_local.loc[prices_eur.index, 'EURUSD']

    # --- notebook Section 3: returns and risk-free rate ---
    rtn_eur = prices_eur.pct_change().dropna()
    rtn_usd = prices_usd.pct_change().dropna()
    ecb = pd.read_csv(ecb_url, usecols=['TIME_PERIOD', 'OBS_VALUE'], index_col=0, parse_dates=True)
    dfr = ecb['OBS_VALUE'].sort_index().resample('ME').last().ffill()
    rf = (dfr.shift(1) / 100 / 12).reindex(rtn_eur.index)
    if rf.isna().sum() != 0:
        raise ValueError('The ECB rate is missing for some months.')

    # --- in the shape the website's strategy.js expects (full precision) ---
    return {
        'assets': list(tickers),
        'tickers': tickers,
        'dates': [f'{d:%Y-%m-%d}' for d in rtn_eur.index],      # month ends of the returns
        'rtn_eur': {a: rtn_eur[a].tolist() for a in tickers},
        'rtn_usd': {a: rtn_usd[a].tolist() for a in tickers},
        'rf': rf.tolist(),
        'fx_dates': [f'{d:%Y-%m-%d}' for d in fx.index],         # includes January 2012
        'fx': fx.tolist(),
    }


def complete(d: dict) -> bool:
    """True if every series covers the whole sample (167 months, February 2012 to December 2025)."""
    n = len(d['dates'])
    return (n == N_MONTHS and d['dates'][0] == '2012-02-29' and d['dates'][-1] == '2025-12-31'
            and all(len(d[k][a]) == n for k in ('rtn_eur', 'rtn_usd') for a in tickers)
            and len(d['rf']) == n and len(d['fx']) == n + 1)


def load_data() -> dict:
    for attempt in range(ATTEMPTS):
        try:
            d = download()
            if complete(d):
                return d
            print(f'Download attempt {attempt + 1}: incomplete data ({len(d["dates"])} months)')
        except Exception as err:  # Yahoo Finance or the ECB unavailable
            print(f'Download attempt {attempt + 1} failed: {err}')
        time.sleep(5 * (attempt + 1))
    print('Using the stored copy of the data (data/data_snapshot.json)')
    d = json.loads(SNAPSHOT.read_text(encoding='utf-8'))
    if not complete(d):
        raise ValueError('The stored copy of the data is incomplete.')
    return d
