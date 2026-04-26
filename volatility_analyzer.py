import pandas as pd

def compute_volatility(df):
    """
    Step 1 & 2: Track income-expense fluctuations and calculate a moving volatility index.
    """
    df = df.copy()
    
    # Calculate net cash flow
    df['Net_Cash_Flow'] = df['Income'] - df['Expenses']
    
    # Volatility Index: Rolling standard deviation of Net Cash Flow over 3 months
    rolling_std = df['Net_Cash_Flow'].rolling(window=3, min_periods=1).std()
    
    # Fill NaN for the first element
    rolling_std = rolling_std.fillna(0)
    
    # Normalize volatility to a 0-100 scale (relative to the maximum volatility observed)
    max_vol = rolling_std.max() if rolling_std.max() != 0 else 1
    df['Volatility_Index'] = (rolling_std / max_vol) * 100
    
    return df
