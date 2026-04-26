import pandas as pd
import numpy as np
from datetime import datetime

def generate_synthetic_data(num_months=36, seed=42):
    np.random.seed(seed)
    
    # Base income and expenses for an SME
    base_income = 50000
    base_expense = 40000
    
    # Start date 5 years ago
    start_date = datetime(2019, 1, 1)
    dates = [start_date + pd.DateOffset(months=i) for i in range(num_months)]
    
    incomes = []
    expenses = []
    labels = []
    
    for i in range(num_months):
        # Normal fluctuation (random noise)
        inc = np.random.normal(base_income, 5000)
        exp = np.random.normal(base_expense, 3000)
        
        # Introduce "stress" periods (e.g., months 15-18 and month 28)
        if 15 <= i <= 18:
            inc *= 0.7  # 30% drop in income
            exp *= 1.2  # 20% spike in expenses
            labels.append(1)
        elif i == 28:
            exp *= 1.8  # Huge abnormal spending spike
            labels.append(1)
        # Random noise stress
        elif np.random.rand() < 0.05: # 5% chance of random stress month
            exp *= 1.5
            labels.append(1)
        else:
            labels.append(0)
            
        incomes.append(round(inc, 2))
        expenses.append(round(exp, 2))
        
    df = pd.DataFrame({
        'Date': dates,
        'Income': incomes,
        'Expenses': expenses,
        'Stress_Label': labels
    })
    
    return df

if __name__ == "__main__":
    df = generate_synthetic_data(60) # Generate 5 years of data
    df.to_csv("sme_financial_data.csv", index=False)
    print("Synthetic data generated: sme_financial_data.csv")
