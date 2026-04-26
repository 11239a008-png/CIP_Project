import pandas as pd
from data_generator import generate_synthetic_data
from volatility_analyzer import compute_volatility
from stress_model import detect_anomalies, train_and_predict_stress
import os

def main():
    print("Step 1: Generating Synthetic Data...")
    df = generate_synthetic_data(num_months=60) # 5 years
    
    print("Step 2: Tracking Fluctuations & Calculating Volatility Index...")
    df = compute_volatility(df)
    
    print("Step 3: Detecting Abnormal Spending Spikes...")
    df = detect_anomalies(df)
    
    print("Step 4 & 5: Training Stress Model & Defining Thresholds...\n")
    model, df_final = train_and_predict_stress(df)
    
    print("\nStep 6: Exporting Data for Power BI Dashboard...")
    # Exporting the rich dataset
    output_path = "powerbi_dashboard_data.csv"
    df_final.to_csv(output_path, index=False)
    
    print(f"Pipeline Complete! Data saved to {os.path.abspath(output_path)}")
    print("\nSample Output (Last 5 Months):")
    print(df_final[['Date', 'Net_Cash_Flow', 'Volatility_Index', 'Is_Anomaly', 'Stress_Probability', 'Alert_Indicator']].tail())

if __name__ == "__main__":
    main()
