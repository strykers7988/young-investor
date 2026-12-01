"""Download the data exactly as in the group notebook (Sections 1-3) and return them for the website.

Nothing is stored in the repository: the app calls load_data() when it starts and caches the result.
"""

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


def load_data() -> dict:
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
