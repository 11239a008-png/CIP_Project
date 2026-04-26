import pandas as pd
import numpy as np
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report

def detect_anomalies(df):
    """
    Step 3: Detect abnormal spending spikes using Unsupervised Learning (Isolation Forest).
    """
    df = df.copy()
    
    # Features for anomaly detection
    X = df[['Income', 'Expenses', 'Net_Cash_Flow', 'Volatility_Index']].fillna(0)
    
    # Isolation Forest
    iso_forest = IsolationForest(contamination=0.1, random_state=42)
    df['Anomaly_Score'] = iso_forest.fit_predict(X)
    
    # Isolation forest returns -1 for anomaly, 1 for normal. Let's map to 1 (anomaly), 0 (normal)
    df['Is_Anomaly'] = df['Anomaly_Score'].apply(lambda x: 1 if x == -1 else 0)
    df.drop('Anomaly_Score', axis=1, inplace=True)
    
    return df

def train_and_predict_stress(df):
    """
    Step 4 & 5: Train model to predict stress probability and define early warning alerts.
    """
    df = df.copy()
    
    # Features for the supervised model
    features = ['Income', 'Expenses', 'Net_Cash_Flow', 'Volatility_Index', 'Is_Anomaly']
    X = df[features].fillna(0)
    y = df['Stress_Label']
    
    # Train/test split for the prototype model evaluation
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)
    
    # Train Random Forest Classifier
    rf = RandomForestClassifier(n_estimators=100, random_state=42)
    rf.fit(X_train, y_train)
    
    # Print evaluation for testing
    y_pred = rf.predict(X_test)
    print("--- Model Evaluation on Test Set ---")
    print(classification_report(y_test, y_pred, zero_division=0))
    print("------------------------------------")
    
    # Predict probabilities for the entire dataset
    probabilities = rf.predict_proba(X)
    df['Stress_Probability'] = probabilities[:, 1] * 100 # Percentage
    
    # Step 5: Define Threshold for Early Warning Alerts (e.g., > 70% is High Risk)
    warning_threshold = 70.0
    medium_threshold = 30.0
    
    def get_alert_status(prob):
        if prob >= warning_threshold:
            return 'High Risk'
        elif prob >= medium_threshold:
            return 'Medium Risk'
        else:
            return 'Low Risk'
            
    df['Alert_Indicator'] = df['Stress_Probability'].apply(get_alert_status)
    
    return rf, df
