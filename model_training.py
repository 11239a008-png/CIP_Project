import pandas as pd
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from data_generator import generate_synthetic_data
from volatility_analyzer import compute_volatility

# Global models
rf_model = None
iso_forest_model = None

def initialize_models():
    """Trains the base models on synthetic system data acting as our core 'experience'."""
    global rf_model, iso_forest_model
    # Generate 5 years of synthetic training data
    df = generate_synthetic_data(num_months=60)
    df = compute_volatility(df)
    
    # Train Isolation Forest
    X_iso = df[['Income', 'Expenses', 'Net_Cash_Flow', 'Volatility_Index']].fillna(0)
    iso_forest_model = IsolationForest(contamination=0.1, random_state=42)
    iso_forest_model.fit(X_iso)
    df['Anomaly_Score'] = iso_forest_model.predict(X_iso)
    df['Is_Anomaly'] = df['Anomaly_Score'].apply(lambda x: 1 if x == -1 else 0)
    
    # Train Random Forest
    features = ['Income', 'Expenses', 'Net_Cash_Flow', 'Volatility_Index', 'Is_Anomaly']
    X_rf = df[features].fillna(0)
    y_rf = df['Stress_Label']
    
    rf_model = RandomForestClassifier(n_estimators=100, random_state=42)
    rf_model.fit(X_rf, y_rf)
    print("Core predictive models initialized.")

def process_user_data(user_df):
    """
    Process new user data through the pre-trained pipeline.
    """
    df = user_df.copy()
    
    # 1. Volatility
    df = compute_volatility(df)
    
    # 2. Anomalies
    X_iso = df[['Income', 'Expenses', 'Net_Cash_Flow', 'Volatility_Index']].fillna(0)
    df['Anomaly_Score'] = iso_forest_model.predict(X_iso)
    df['Is_Anomaly'] = df['Anomaly_Score'].apply(lambda x: 1 if x == -1 else 0)
    
    # 3. Stress Probability
    features = ['Income', 'Expenses', 'Net_Cash_Flow', 'Volatility_Index', 'Is_Anomaly']
    X_rf = df[features].fillna(0)
    
    probabilities = rf_model.predict_proba(X_rf)
    df['Stress_Probability'] = probabilities[:, 1] * 100
    
    # 4. Alerts
    warning_threshold = 70.0
    medium_threshold = 30.0
    df['Alert_Indicator'] = df['Stress_Probability'].apply(
        lambda p: 'High Risk' if p >= warning_threshold else ('Medium Risk' if p >= medium_threshold else 'Low Risk')
    )
    
    return df
