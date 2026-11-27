import re
from sqlalchemy.orm import Session
from sqlalchemy import func
from .models import Customer, Transaction

NUMBER_WORDS = {
    "एक": 1, "दोन": 2, "तीन": 3, "चार": 4, "पाच": 5,
    "सहा": 6, "सात": 7, "आठ": 8, "नऊ": 9, "दहा": 10,
    "ek": 1, "do": 2, "teen": 3, "char": 4, "paanch": 5,
}

def normalize_digits(text: str):
    devanagari = "०१२३४५६७८९"
    return text.translate(str.maketrans(devanagari, "0123456789"))

def extract_amount(text: str):
    text = normalize_digits(text)
    match = re.search(r"(?:₹|rs\.?\s*)?([0-9]+(?:\.[0-9]{1,2})?)\s*(?:रुपये|रुपया|रुपये|rupees?|rs)?", text, re.I)
    if match:
        return float(match.group(1))
    lowered = text.lower()
    for word, value in NUMBER_WORDS.items():
        if word in text or word in lowered:
            return float(value)
    return None

def extract_customer(text: str):
    # Accept Hindi/Hinglish spaces and Marathi suffixes joined to the name:
    # "Ramesh ne", "Ramesh ka", "रमेशने", "रमेशचा", "रमेशला".
    patterns = [
        r"([A-Za-z]+)\s+(?:ने|ne)\b",
        r"([A-Za-z]+)\s+(?:का|की|के|को|ka|ki|ke|ko)\b",
        r"([\u0900-\u097F]+?)(?:ने|नी)(?=\s|[0-9])",
        r"([\u0900-\u097F]+?)(?:चा|ची|चे|ला|कडे)(?=\s|[0-9])",
        r"([\u0900-\u097F]+)\s+(?:का|की|के|को)",
    ]
    for pattern in patterns:
        match = re.search(pattern, text, re.I)
        if match:
            name = match.group(1).strip()
            if name.lower() not in {"aaj", "आज", "माझ्या", "मेरा", "ग्राहक"}:
                return name.title() if name.isascii() else name
    return None

def parse_command(text: str, db: Session):
    raw = text.strip()
    t = raw.lower()
    normalized = normalize_digits(raw)
    if any(word in t for word in ["kitna udhaar", "कितना उधार", "बाकी", "balance", "बैलेंस", "उधारी कितनी"]):
        customer_name = extract_customer(raw)
        if not customer_name:
            return {"type": "question", "reply": "कृपया ग्राहक का नाम बताइए। उदाहरण: रमेश का कितना उधार बाकी है?", "needs_customer": True}
        customer = db.query(Customer).filter(func.lower(Customer.name) == customer_name.lower()).first()
        if not customer:
            return {"type": "answer", "reply": f"{customer_name} नावाचा ग्राहक अजून यादीत नाही.", "balance": 0, "customer_name": customer_name}
        balance = db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(Transaction.customer_id == customer.id, Transaction.kind.in_(["credit", "payment"])).scalar()
        # payments are stored as negative values
        balance = float(balance or 0)
        return {"type": "answer", "reply": f"{customer.name} यांचे एकूण बाकी उधार {balance:.0f} रुपये आहे.", "balance": balance, "customer_name": customer.name}

    amount = extract_amount(normalized)
    if any(word in t for word in ["आज का हिसाब", "आजचा हिशोब", "आजचा हिशेब", "daily summary", "summary", "एकूण हिशोब"]):
        return {"type": "summary", "reply": "तुमच्या आजच्या व्यवहारांचा तपशील डॅशबोर्डवर तयार आहे."}

    customer_name = extract_customer(raw)
    is_payment = any(word in t for word in ["jama", "जमा", "भरले", "परत केले", "paid", "payment", "भुगतान", "पैसे दिए"])
    is_credit = any(word in t for word in ["udhaar", "उधार", "उधारी", "credit", "बाद में देगा"])
    is_expense = any(word in t for word in ["kharcha", "खर्च", "खरेदी", "खरीदा", "purchase", "expense", "stock"])
    is_sale = any(word in t for word in ["sale", "बिक्री", "आज की बिक्री", "विक्री", "आजची विक्री", "बेचा", "विकले", "cash", "सेल"])

    if amount is None:
        return {"type": "error", "reply": "मला रक्कम समजली नाही. कृपया ५०० रुपये अशा प्रकारे पुन्हा सांगा."}
    if is_payment:
        if not customer_name:
            return {"type": "error", "reply": "कोणत्या ग्राहकाने पैसे दिले? कृपया ग्राहकाचे नाव सांगा."}
        return {"type": "draft", "kind": "payment", "amount": amount, "customer_name": customer_name, "description": "Customer payment", "reply": f"{customer_name} यांनी दिलेले {amount:.0f} रुपये जमा करू का?"}
    if is_credit:
        if not customer_name:
            return {"type": "error", "reply": "कोणत्या ग्राहकाने उधार घेतले? कृपया ग्राहकाचे नाव सांगा."}
        return {"type": "draft", "kind": "credit", "amount": amount, "customer_name": customer_name, "description": "Customer credit", "reply": f"{customer_name} यांच्या खात्यात {amount:.0f} रुपये उधार जमा करू का?"}
    if is_expense:
        return {"type": "draft", "kind": "expense", "amount": amount, "customer_name": None, "description": "Shop expense / stock purchase", "reply": f"{amount:.0f} रुपयांचा खर्च नोंदवू का?"}
    if is_sale:
        return {"type": "draft", "kind": "sale", "amount": amount, "customer_name": None, "description": "Shop sale", "reply": f"आजची {amount:.0f} रुपयांची विक्री नोंदवू का?"}
    return {"type": "error", "reply": "मला समजले नाही. तुम्ही विक्री, खर्च, उधार किंवा ग्राहकाची बाकी रक्कम विचारू शकता."}

def customer_balance(db: Session, customer_id: int):
    total = db.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(Transaction.customer_id == customer_id, Transaction.kind.in_(["credit", "payment"])).scalar()
    return float(total or 0)
