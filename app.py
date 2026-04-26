from flask import Flask, jsonify, request, session, send_file
from werkzeug.security import generate_password_hash, check_password_hash
from flask_login import LoginManager, login_user, logout_user, login_required, current_user
import pandas as pd
import pyotp
import os
import uuid
import io
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter

from models import db, User, FinancialRecord, LinkedAccount, Goal, Subscription
from model_training import initialize_models, process_user_data

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['SECRET_KEY'] = 'finguard-super-secret-key-2026'
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///finguard.db'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)

login_manager = LoginManager()
login_manager.init_app(app)

@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))

@app.before_request
def setup_db():
    if not hasattr(app, 'db_initialized'):
        with app.app_context():
            db.create_all()
        app.db_initialized = True

print("Training core machine learning models...")
initialize_models()

@app.route('/')
def index():
    return app.send_static_file('index.html')

@app.route('/api/status', methods=['GET'])
def auth_status():
    if current_user.is_authenticated:
        if current_user.mfa_enabled and not session.get('mfa_verified'):
            return jsonify({"status": "mfa_required", "username": current_user.username})
        return jsonify({
            "status": "authenticated", 
            "username": current_user.username, 
            "mfa_enabled": current_user.mfa_enabled,
            "currency": current_user.currency
        })
    return jsonify({"status": "unauthenticated"})

@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    username = data.get('username')
    email = data.get('email')
    password = data.get('password')
    currency = data.get('currency', 'USD')
    
    if User.query.filter_by(username=username).first() or User.query.filter_by(email=email).first():
        return jsonify({"error": "Username or Email already exists"}), 400
        
    hashed_pw = generate_password_hash(password)
    user = User(username=username, email=email, password_hash=hashed_pw, currency=currency)
    db.session.add(user)
    db.session.commit()
    
    return jsonify({"message": "Registration successful. Please log in."})

@app.route('/api/forgot_password', methods=['POST'])
def forgot_password():
    data = request.json
    ident = data.get('identifier')
    user = User.query.filter((User.username == ident) | (User.email == ident)).first()
    if user:
        token = str(uuid.uuid4())
        user.recovery_token = token
        db.session.commit()
        return jsonify({"message": "Recovery successful", "token": token})
    return jsonify({"error": "Account not found"}), 404

@app.route('/api/reset_password', methods=['POST'])
def reset_password():
    data = request.json
    token = data.get('token')
    new_pw = data.get('new_password')
    user = User.query.filter_by(recovery_token=token).first()
    if user and new_pw:
        user.password_hash = generate_password_hash(new_pw)
        user.recovery_token = None
        db.session.commit()
        return jsonify({"message": "Password updated successfully!"})
    return jsonify({"error": "Invalid token"}), 400

@app.route('/api/login', methods=['POST'])
def login():
    data = request.json
    user = User.query.filter_by(username=data.get('username')).first()
    
    if user and check_password_hash(user.password_hash, data.get('password')):
        login_user(user)
        if user.mfa_enabled:
            session['mfa_verified'] = False
            return jsonify({"status": "mfa_required", "message": "MFA code required"})
        else:
            session['mfa_verified'] = True
            return jsonify({"status": "authenticated", "message": "Logged in successfully"})
            
    return jsonify({"error": "Invalid credentials"}), 401

@app.route('/api/logout', methods=['POST'])
@login_required
def logout():
    logout_user()
    session.pop('mfa_verified', None)
    return jsonify({"message": "Logged out successfully"})

@app.route('/api/mfa/setup', methods=['GET'])
@login_required
def mfa_setup():
    if current_user.mfa_enabled:
        return jsonify({"error": "MFA is already enabled"}), 400
        
    secret = pyotp.random_base32()
    current_user.mfa_secret = secret
    db.session.commit()
    
    totp = pyotp.TOTP(secret)
    uri = totp.provisioning_uri(name=current_user.username, issuer_name="FinGuard AI")
    return jsonify({"secret": secret, "uri": uri})

@app.route('/api/mfa/enable', methods=['POST'])
@login_required
def mfa_enable():
    data = request.json
    code = data.get('code')
    if not current_user.mfa_secret: return jsonify({"error": "Secret not set up"}), 400
        
    totp = pyotp.TOTP(current_user.mfa_secret)
    if totp.verify(code):
        current_user.mfa_enabled = True
        db.session.commit()
        session['mfa_verified'] = True
        return jsonify({"message": "MFA enabled successfully"})
    return jsonify({"error": "Invalid code"}), 400

@app.route('/api/mfa/verify', methods=['POST'])
@login_required
def mfa_verify():
    data = request.json
    code = data.get('code')
    
    totp = pyotp.TOTP(current_user.mfa_secret)
    if totp.verify(code):
        session['mfa_verified'] = True
        return jsonify({"status": "authenticated", "message": "MFA verified"})
    return jsonify({"error": "Invalid code"}), 400

def full_auth_required(f):
    @login_required
    def decorated_function(*args, **kwargs):
        if current_user.mfa_enabled and not session.get('mfa_verified'):
            return jsonify({"error": "MFA verification required"}), 403
        return f(*args, **kwargs)
    decorated_function.__name__ = f.__name__
    return decorated_function

@app.route('/api/link_account', methods=['POST'])
@full_auth_required
def link_account():
    provider = request.json.get('provider')
    name = request.json.get('account_name', f"{provider} Account")
    db.session.add(LinkedAccount(user_id=current_user.id, provider=provider, account_name=name))
    db.session.commit()
    return jsonify({"message": f"{provider} synced successfully!"})

@app.route('/api/chat', methods=['POST'])
@full_auth_required
def ai_chat():
    msg = request.json.get('message', '').lower()
    records = FinancialRecord.query.filter_by(user_id=current_user.id).order_by(FinancialRecord.id.desc()).limit(1).all()
    
    if not records:
        return jsonify({"response": "Hi there! I am FinGuard's AI. I can give you amazing tips, but I need you to upload some financial data first!"})
    
    latest = records[0]
    if "tip" in msg or "save" in msg or "help" in msg or "overspend" in msg:
        if latest.expenses > latest.income:
            deficit = latest.expenses - latest.income
            return jsonify({"response": f"🚨 Oh no! You overspent by {current_user.currency}{deficit:.2f} recently! 💡 **Kid-friendly Tip:** Try the 'Wait 24 Hours' rule. When you want to buy a toy or game, wait a day. If you still want it, you can buy it. This helps stop impulse buying!"})
        else:
            savings = latest.income - latest.expenses
            return jsonify({"response": f"🌟 Fantastic job! You saved {current_user.currency}{savings:.2f}! 💡 **Tip:** Ask a parent to help you move half of this into a piggy bank or a real savings account so it can grow. Paying yourself first is the secret to wealth!"})
            
    return jsonify({"response": "I am your smart AI helper! Ask me for 'tips' or ways to stop overspending!"})

@app.route('/api/submit_data', methods=['POST'])
@full_auth_required
def submit_data():
    data = request.json
    if not data or not isinstance(data, list): return jsonify({"error": "Invalid format"}), 400
    
    FinancialRecord.query.filter_by(user_id=current_user.id).delete()
    for row in data:
        db.session.add(FinancialRecord(user_id=current_user.id, date_str=row.get('Date', ''), income=float(row.get('Income', 0)), expenses=float(row.get('Expenses', 0))))
    db.session.commit()
    return jsonify({"message": "Data saved!"})

@app.route('/api/raw_data', methods=['GET'])
@full_auth_required
def get_raw_data():
    records = FinancialRecord.query.filter_by(user_id=current_user.id).all()
    return jsonify([{'Date': r.date_str, 'Income': r.income, 'Expenses': r.expenses} for r in records])

@app.route('/api/data', methods=['GET'])
@full_auth_required
def get_data():
    records = FinancialRecord.query.filter_by(user_id=current_user.id).all()
    if records:
        df = pd.DataFrame([{'Date': r.date_str, 'Income': r.income, 'Expenses': r.expenses} for r in records])
        processed = process_user_data(df)
        return jsonify(processed.to_dict(orient='records'))
    return jsonify({"error": "No data"}), 404

@app.route('/api/goals', methods=['GET', 'POST'])
@full_auth_required
def api_goals():
    if request.method == 'POST':
        data = request.json
        goal = Goal(
            user_id=current_user.id,
            name=data.get('name'),
            current_amount=data.get('current_amount', 0.0),
            target_amount=data.get('target_amount', 0.0),
            deadline_str=data.get('deadline_str', '')
        )
        db.session.add(goal)
        db.session.commit()
        return jsonify({"message": "Goal created!"})
    
    goals = Goal.query.filter_by(user_id=current_user.id).all()
    return jsonify([{'id': g.id, 'name': g.name, 'current_amount': g.current_amount, 'target_amount': g.target_amount, 'deadline_str': g.deadline_str, 'status': g.status} for g in goals])

@app.route('/api/subscriptions', methods=['GET', 'POST', 'DELETE'])
@full_auth_required
def api_subscriptions():
    if request.method == 'POST':
        data = request.json
        sub = Subscription(
            user_id=current_user.id,
            service_name=data.get('service_name'),
            cost=data.get('cost', 0.0),
            frequency=data.get('frequency', 'Monthly')
        )
        db.session.add(sub)
        db.session.commit()
        return jsonify({"message": "Subscription added!"})
        
    if request.method == 'DELETE':
        sub_id = request.json.get('id')
        Subscription.query.filter_by(id=sub_id, user_id=current_user.id).delete()
        db.session.commit()
        return jsonify({"message": "Subscription removed!"})
        
    subs = Subscription.query.filter_by(user_id=current_user.id).all()
    return jsonify([{'id': s.id, 'service_name': s.service_name, 'cost': s.cost, 'frequency': s.frequency, 'status': s.status} for s in subs])

@app.route('/api/export_pdf', methods=['GET'])
@full_auth_required
def export_pdf():
    period = request.args.get('period')
    buffer = io.BytesIO()
    p = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter
    
    # Fake Bank / Professional Branding
    p.setFont("Helvetica-Bold", 24)
    p.drawString(50, height - 50, "FinGuard AI Financial Bank")
    p.setFont("Helvetica", 10)
    p.drawString(50, height - 65, "123 Secure Data Lane, San Francisco, CA")
    
    p.setFont("Helvetica-Bold", 14)
    p.drawString(50, height - 100, f"Account Statement for {current_user.username}")
    p.setFont("Helvetica", 12)
    p.drawString(50, height - 115, f"Period: {period if period else 'All Time'}")
    
    # Financial Record for Period
    records = FinancialRecord.query.filter_by(user_id=current_user.id).all()
    if period and period != 'all':
        records = [r for r in records if r.date_str == period]
    
    total_inc = sum([r.income for r in records])
    total_exp = sum([r.expenses for r in records])
    
    p.line(50, height - 130, width - 50, height - 130)
    p.setFont("Helvetica-Bold", 12)
    p.drawString(50, height - 150, "Transaction Summary")
    p.setFont("Helvetica", 10)
    p.drawString(50, height - 170, f"Total Income: {current_user.currency} {total_inc:,.2f}")
    p.drawString(50, height - 185, f"Total Expenses: {current_user.currency} {total_exp:,.2f}")
    p.drawString(50, height - 200, f"Net Cash Flow: {current_user.currency} {(total_inc - total_exp):,.2f}")
    
    y = height - 230
    p.line(50, y, width - 50, y)
    y -= 20
    
    p.setFont("Helvetica-Bold", 12)
    p.drawString(50, y, "Active Subscriptions")
    y -= 20
    subs = Subscription.query.filter_by(user_id=current_user.id).all()
    p.setFont("Helvetica", 10)
    for s in subs:
        p.drawString(50, y, f"- {s.service_name} ({s.frequency}): {current_user.currency} {s.cost:,.2f}")
        y -= 15
        
    y -= 10
    p.line(50, y, width - 50, y)
    y -= 20
    
    p.setFont("Helvetica-Bold", 12)
    p.drawString(50, y, "Goal Status")
    y -= 20
    goals = Goal.query.filter_by(user_id=current_user.id).all()
    p.setFont("Helvetica", 10)
    for g in goals:
        p.drawString(50, y, f"- {g.name}: {current_user.currency} {g.current_amount:,.2f} / {g.target_amount:,.2f}")
        y -= 15
        
    p.setFont("Helvetica", 8)
    p.drawString(50, 40, "This is an automatically generated system document for audit purposes. FinGuard AI Engine.")
    
    p.showPage()
    p.save()
    buffer.seek(0)
    
    return send_file(
        buffer,
        as_attachment=True,
        download_name=f"FinGuard_Statement_{period}.pdf",
        mimetype='application/pdf'
    )

if __name__ == '__main__':
    print("Starting Professional FinGuard AI App at http://127.0.0.1:5001")
    app.run(debug=True, port=5001, use_reloader=False)
