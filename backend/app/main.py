from datetime import datetime, date
from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import func
from .database import Base, engine, get_db, SessionLocal
from .models import Customer, Transaction
from .schemas import VoiceText, ConfirmTransaction
from .logic import parse_command, customer_balance, find_customer
import re
from datetime import datetime, date, timedelta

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


@app.get("/api/analytics")
def analytics(period: str = "week", db: Session = Depends(get_db)):
    today = date.today()

    # Determine the selected reporting period.
    if period == "day":
        start_date = today
    elif period == "week":
        start_date = today - timedelta(days=today.weekday())
    elif period == "month":
        start_date = today.replace(day=1)
    else:
        raise HTTPException(
            status_code=400,
            detail="Period must be day, week or month"
        )

    start_datetime = datetime.combine(start_date, datetime.min.time())
    end_datetime = datetime.combine(
        today + timedelta(days=1),
        datetime.min.time()
    )

    rows = (
        db.query(Transaction)
        .filter(
            Transaction.created_at >= start_datetime,
            Transaction.created_at < end_datetime
        )
        .order_by(Transaction.created_at.asc())
        .all()
    )

    sales = sum(
        t.amount for t in rows if t.kind == "sale"
    )

    expenses = sum(
        t.amount for t in rows if t.kind == "expense"
    )

    credits = sum(
        t.amount for t in rows if t.kind == "credit"
    )

    profit = sales - expenses

    # Prepare daily chart data, including days with zero transactions.
    daily_data = []
    current_date = start_date

    while current_date <= today:
        day_rows = [
            t for t in rows
            if t.created_at.date() == current_date
        ]

        day_sales = sum(
            t.amount for t in day_rows if t.kind == "sale"
        )

        day_expenses = sum(
            t.amount for t in day_rows if t.kind == "expense"
        )

        daily_data.append({
            "date": current_date.isoformat(),
            "sales": float(day_sales),
            "expenses": float(day_expenses),
            "profit": float(day_sales - day_expenses)
        })

        current_date += timedelta(days=1)

    # Find customers with the highest outstanding balances.
    top_customers = []

    for customer in db.query(Customer).all():
        balance = customer_balance(db, customer.id)

        if balance > 0:
            top_customers.append({
                "id": customer.id,
                "name": customer.name,
                "balance": float(balance)
            })

    top_customers.sort(
        key=lambda customer: customer["balance"],
        reverse=True
    )

    return {
        "period": period,
        "start_date": start_date.isoformat(),
        "end_date": today.isoformat(),
        "total_sales": float(sales),
        "total_expenses": float(expenses),
        "total_credit": float(credits),
        "estimated_profit": float(profit),
        "transaction_count": len(rows),
        "daily_data": daily_data,
        "top_customers": top_customers[:5]
    }

@app.get("/api/customers")
def customers(db: Session = Depends(get_db)):
    result = []
    for customer in db.query(Customer).order_by(Customer.name).all():
        result.append({"id": customer.id, "name": customer.name, "balance": customer_balance(db, customer.id)})
    return result

@app.get("/api/customers/{customer_id}")
def customer_details(customer_id: int, db: Session = Depends(get_db)):
    customer = (
        db.query(Customer)
        .filter(Customer.id == customer_id)
        .first()
    )

    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    rows = (
        db.query(Transaction)
        .filter(Transaction.customer_id == customer_id)
        .order_by(Transaction.created_at.desc())
        .all()
    )

    total_credit = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(
            Transaction.customer_id == customer_id,
            Transaction.kind == "credit"
        )
        .scalar()
    )

    # Payments are stored as negative amounts.
    # Reversals automatically adjust this net total.
    total_payments = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(
            Transaction.customer_id == customer_id,
            Transaction.kind == "payment"
        )
        .scalar()
    )

    history = []

    for t in rows:
        reversal_match = re.match(
            r"^\[REVERSAL_OF:(\d+)\]",
            t.description or ""
        )

        history.append({
            "id": t.id,
            "kind": t.kind,
            "amount": t.amount,
            "description": t.description,
            "created_at": t.created_at.isoformat(),
            "is_reversal": reversal_match is not None,
            "reversal_of_id": (
                int(reversal_match.group(1))
                if reversal_match else None
            )
        })

    return {
        "id": customer.id,
        "name": customer.name,
        "balance": customer_balance(db, customer.id),
        "total_credit": float(total_credit or 0),
        "total_payments": float(-total_payments or 0),
        "transaction_count": len(rows),
        "transactions": history
    }

@app.get("/api/transactions")
def transactions(db: Session = Depends(get_db)):
    rows = (
        db.query(Transaction)
        .order_by(Transaction.created_at.desc())
        .limit(50)
        .all()
    )

    # Find the original transaction IDs that already have reversals.
    all_rows = db.query(Transaction).all()
    reversed_ids = set()

    for row in all_rows:
        match = re.match(r"^\[REVERSAL_OF:(\d+)\]", row.description or "")
        if match:
            reversed_ids.add(int(match.group(1)))

    result = []

    for t in rows:
        reversal_match = re.match(
            r"^\[REVERSAL_OF:(\d+)\]",
            t.description or ""
        )

        result.append({
            "id": t.id,
            "kind": t.kind,
            "amount": t.amount,
            "description": t.description,
            "customer_name": t.customer.name if t.customer else None,
            "created_at": t.created_at.isoformat(),
            "is_reversed": t.id in reversed_ids,
            "is_reversal": reversal_match is not None,
            "reversal_of_id": int(reversal_match.group(1)) if reversal_match else None
        })

    return result

@app.post("/api/transactions/{transaction_id}/reverse")
def reverse_transaction(
    transaction_id: int,
    db: Session = Depends(get_db)
):
    original = (
        db.query(Transaction)
        .filter(Transaction.id == transaction_id)
        .first()
    )

    if not original:
        raise HTTPException(
            status_code=404,
            detail="Transaction not found"
        )

    # A reversal cannot itself be reversed through this endpoint.
    if re.match(r"^\[REVERSAL_OF:\d+\]", original.description or ""):
        raise HTTPException(
            status_code=400,
            detail="A reversal transaction cannot be reversed"
        )

    # Prevent reversing the same original transaction twice.
    existing_reversal = (
        db.query(Transaction)
        .filter(
            Transaction.description.like(
                f"[REVERSAL_OF:{original.id}]%"
            )
        )
        .first()
    )

    if existing_reversal:
        raise HTTPException(
            status_code=400,
            detail="This transaction has already been reversed"
        )

    reversal = Transaction(
        kind=original.kind,
        amount=-original.amount,
        description=f"[REVERSAL_OF:{original.id}] Reversal of transaction #{original.id}",
        customer_id=original.customer_id
    )

    try:
        db.add(reversal)
        db.commit()
        db.refresh(reversal)

        return {
            "message": "Transaction reversed successfully",
            "original_transaction_id": original.id,
            "reversal_transaction_id": reversal.id,
            "amount": reversal.amount
        }

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Transaction could not be reversed"
        )

    
@app.post("/api/voice/process")
def process_voice(payload: VoiceText, db: Session = Depends(get_db)):
    return parse_command(payload.text, db)


@app.post("/api/transactions/confirm")
def confirm_transaction(
    payload: ConfirmTransaction,
    db: Session = Depends(get_db)
):
    """
    Save a confirmed transaction.
    Reuse an existing customer instead of creating duplicates.
    """

    allowed_kinds = {"sale", "expense", "credit", "payment"}

    if payload.kind not in allowed_kinds:
        raise HTTPException(
            status_code=400,
            detail="Unsupported transaction type"
        )

    if payload.amount <= 0 or payload.amount > 10000000:
        raise HTTPException(
            status_code=400,
            detail="Enter a valid transaction amount"
        )

    customer = None

    if payload.kind in {"credit", "payment"}:

        if not payload.customer_name or not payload.customer_name.strip():
            raise HTTPException(
                status_code=400,
                detail="Customer name is required"
            )

        customer_name = payload.customer_name.strip()

        # First search for an existing customer.
        customer = find_customer(db, customer_name)

        # Create a customer only if no exact normalized match exists.
        if customer is None:
            customer = Customer(name=customer_name)
            db.add(customer)
            db.flush()

    # Customer payments reduce the outstanding balance.
    amount = (
        -abs(payload.amount)
        if payload.kind == "payment"
        else abs(payload.amount)
    )

    transaction = Transaction(
        kind=payload.kind,
        amount=amount,
        description=payload.description.strip(),
        customer_id=customer.id if customer else None
    )

    try:
        db.add(transaction)
        db.commit()
        db.refresh(transaction)

        return {
            "message": "Transaction saved successfully",
            "id": transaction.id,
            "customer_id": customer.id if customer else None,
            "customer_name": customer.name if customer else None,
            "kind": transaction.kind,
            "amount": transaction.amount
        }

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Transaction could not be saved. Please try again."
        )


@app.get("/")
def root():
    return {"message": "DukaanSathi API is running. Open /docs to explore the API."}
