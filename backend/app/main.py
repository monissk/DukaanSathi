from datetime import datetime, date
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import func
from .database import Base, engine, get_db, SessionLocal
from .models import Customer, Transaction
from .schemas import VoiceText, ConfirmTransaction
from .logic import parse_command, customer_balance

Base.metadata.create_all(bind=engine)
app = FastAPI(title="DukaanSathi API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

# Add sample data only on the first run so the demo has a customer to query.
def seed_demo_data():
    db = SessionLocal()
    try:
        if db.query(Customer).count() == 0:
            ramesh = Customer(name="रमेश")
            db.add(ramesh)
            db.flush()
            db.add(Transaction(kind="credit", amount=700, description="Opening demo balance", customer_id=ramesh.id))
            db.add(Customer(name="सुरेश"))
            db.commit()
    finally:
        db.close()
seed_demo_data()

@app.get("/api/health")
def health():
    return {"status": "ok", "app": "DukaanSathi"}

@app.get("/api/dashboard")
def dashboard(db: Session = Depends(get_db)):
    today = date.today()
    rows = db.query(Transaction).filter(func.date(Transaction.created_at) == today.isoformat()).all()
    sales = sum(t.amount for t in rows if t.kind == "sale")
    expenses = sum(t.amount for t in rows if t.kind == "expense")
    credits = sum(t.amount for t in rows if t.kind == "credit")
    outstanding = db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(Transaction.kind.in_(["credit", "payment"])).scalar() or 0
    return {"today_sales": sales, "today_expenses": expenses, "today_credit": credits, "outstanding_credit": float(outstanding), "today_transactions": len(rows)}

@app.get("/api/customers")
def customers(db: Session = Depends(get_db)):
    result = []
    for customer in db.query(Customer).order_by(Customer.name).all():
        result.append({"id": customer.id, "name": customer.name, "balance": customer_balance(db, customer.id)})
    return result

@app.get("/api/transactions")
def transactions(db: Session = Depends(get_db)):
    rows = db.query(Transaction).order_by(Transaction.created_at.desc()).limit(50).all()
    return [{"id": t.id, "kind": t.kind, "amount": t.amount, "description": t.description, "customer_name": t.customer.name if t.customer else None, "created_at": t.created_at.isoformat()} for t in rows]

@app.post("/api/voice/process")
def process_voice(payload: VoiceText, db: Session = Depends(get_db)):
    return parse_command(payload.text, db)

@app.post("/api/transactions/confirm")
def confirm_transaction(payload: ConfirmTransaction, db: Session = Depends(get_db)):
    if payload.kind not in {"sale", "expense", "credit", "payment"}:
        raise HTTPException(status_code=400, detail="Unsupported transaction type")
    customer = None
    if payload.kind in {"credit", "payment"}:
        if not payload.customer_name:
            raise HTTPException(status_code=400, detail="Customer name is required")
        customer = db.query(Customer).filter(func.lower(Customer.name) == payload.customer_name.lower()).first()
        if not customer:
            customer = Customer(name=payload.customer_name.strip().title())
            db.add(customer)
            db.flush()
    amount = -abs(payload.amount) if payload.kind == "payment" else abs(payload.amount)
    transaction = Transaction(kind=payload.kind, amount=amount, description=payload.description, customer_id=customer.id if customer else None)
    db.add(transaction)
    db.commit()
    db.refresh(transaction)
    return {"message": "Transaction saved", "id": transaction.id}

@app.get("/")
def root():
    return {"message": "DukaanSathi API is running. Open /docs to explore the API."}
