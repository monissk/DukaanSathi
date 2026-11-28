
import re
from sqlalchemy.orm import Session
from sqlalchemy import func
from .models import Customer, Transaction


# Common Marathi, Hindi and Hinglish number words.
NUMBER_WORDS = {
    "एक": 1, "एक्का": 1, "ek": 1,
    "दोन": 2, "दो": 2, "do": 2,
    "तीन": 3, "तीन": 3, "teen": 3,
    "चार": 4, "char": 4,
    "पाच": 5, "पांच": 5, "paanch": 5,
    "सहा": 6, "छह": 6,
    "सात": 7, "सात": 7,
    "आठ": 8, "आठ": 8,
    "नऊ": 9, "नौ": 9,
    "दहा": 10, "दस": 10,
    "वीस": 20, "बीस": 20,
    "पन्नास": 50, "पचास": 50,
    "शंभर": 100, "सौ": 100,
    "दोनशे": 200, "दो सौ": 200,
    "तीनशे": 300, "तीन सौ": 300,
    "चारशे": 400, "चार सौ": 400,
    "पाचशे": 500, "पांच सौ": 500,
    "सहाशे": 600, "सातशे": 700,
    "आठशे": 800, "नऊशे": 900,
    "हजार": 1000, "एक हजार": 1000,
}


def normalize_digits(text: str) -> str:
    """Convert Marathi/Hindi digits into English digits."""
    devanagari = "०१२३४५६७८९"
    return text.translate(str.maketrans(devanagari, "0123456789"))


def normalize_text(text: str) -> str:
    """Normalize text for easier matching."""
    text = normalize_digits(text.strip().lower())
    text = re.sub(r"[,\s]+", " ", text)
    return text.strip()


def extract_amount(text: str):
    """Extract a numeric amount or a supported number word."""
    normalized = normalize_digits(text)

    # First try numeric amounts: 500, 500.50, ₹500, Rs 500.
    match = re.search(
        r"(?:₹|rs\.?\s*)?([0-9]+(?:\.[0-9]{1,2})?)\s*"
        r"(?:रुपये|रुपया|रुपए|रुपये|rupees?|rs)?",
        normalized,
        re.IGNORECASE
    )

    if match:
        amount = float(match.group(1))
        if 0 < amount <= 10000000:
            return amount

    # Then try common Marathi/Hindi number words.
    lowered = normalized.lower()

    for word, value in sorted(
        NUMBER_WORDS.items(),
        key=lambda item: len(item[0]),
        reverse=True
    ):
        if word.lower() in lowered:
            return float(value)

    return None


def extract_customer(text: str):
    """Extract customer names from common Marathi/Hindi/Hinglish sentences."""
    patterns = [
        # Ramesh ne 500 rupaye udhar liye
        r"\b([A-Za-z][A-Za-z0-9 ]{0,35}?)\s+(?:ne|ka|ki|ke|ko)\b",

        # रमेशने ५०० रुपये उधार घेतले
        # रमेशचे किती पैसे बाकी आहेत
        r"([\u0900-\u097F]{2,30}?)(?:ने|नी|चा|ची|चे|ला|कडे)(?=\s|[0-9]|$)",

        # रमेश का कितना उधार बाकी है
        r"([\u0900-\u097F]{2,30})\s+(?:का|की|के|को)\b",
    ]

    ignored_names = {
        "आज", "माझ्या", "माझे", "मेरा", "मेरे",
        "ग्राहक", "दुकान", "एकूण", "किती", "कितना"
    }

    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)

        if match:
            name = match.group(1).strip()
            name = re.sub(r"\s+", " ", name)

            if name.lower() in ignored_names:
                continue

            if len(name) >= 2:
                return name.title() if name.isascii() else name

    return None



def normalize_customer_name(name: str) -> str:
    """
    Normalize a customer name for reliable matching.
    Handles extra spaces, case differences and punctuation.
    """
    if not name:
        return ""

    name = name.strip().lower()
    name = re.sub(r"[.,!?।]+", "", name)
    name = re.sub(r"\s+", " ", name)

    return name


def find_customer(db: Session, customer_name: str):
    """
    Find an existing customer using normalized exact matching.
    Avoids creating duplicate records because of spaces,
    punctuation or English letter case.
    """
    if not customer_name:
        return None

    target = normalize_customer_name(customer_name)

    customers = db.query(Customer).all()

    for customer in customers:
        existing = normalize_customer_name(customer.name)

        if existing == target:
            return customer

    return None


def parse_command(text: str, db: Session):
    """Understand voice commands and prepare a transaction draft."""
    raw = text.strip()

    if not raw:
        return {
            "type": "error",
            "reply": "कृपया काहीतरी बोला."
        }

    normalized = normalize_text(raw)

    # 1. Daily summary questions
    summary_words = [
        "आजचा हिशोब",
        "आजचा हिशेब",
        "आजचा एकूण हिशोब",
        "आज का हिसाब",
        "daily summary",
        "summary",
        "एकूण हिशोब",
        "आजची माहिती"
    ]

    if any(word in normalized for word in summary_words):
        return {
            "type": "summary",
            "reply": "तुमच्या आजच्या व्यवहारांचा तपशील डॅशबोर्डवर तयार आहे."
        }

    # 2. Customer balance questions
    balance_words = [
        "किती उधार",
        "किती उधारी",
        "किती बाकी",
        "कितने बाकी",
        "कितना उधार",
        "बाकी आहे",
        "बाकी आहे का",
        "balance",
        "उधारी किती"
    ]

    if any(word in normalized for word in balance_words):
        customer_name = extract_customer(raw)

        if not customer_name:
            return {
                "type": "question",
                "reply": "कृपया ग्राहकाचे नाव सांगा. उदाहरण: रमेशचे किती पैसे बाकी आहेत?",
                "needs_customer": True
            }

        customer = find_customer(db, customer_name)

        if not customer:
            return {
                "type": "answer",
                "reply": f"{customer_name} नावाचा ग्राहक यादीत सापडला नाही.",
                "balance": 0,
                "customer_name": customer_name
            }

        balance = customer_balance(db, customer.id)

        return {
            "type": "answer",
            "reply": f"{customer.name} यांचे एकूण बाकी उधार {balance:.0f} रुपये आहे.",
            "balance": balance,
            "customer_name": customer.name
        }

    # 3. Identify transaction type
    is_payment = any(word in normalized for word in [
        "जमा", "भरले", "परत केले", "पैसे दिले",
        "पैसे जमा", "paid", "payment", "jama",
        "paisa diya", "rupaye diye"
    ])

    is_credit = any(word in normalized for word in [
        "उधार", "उधारी", "उधार घेतले", "उधार दिले",
        "credit", "udhaar", "baad mein dega"
    ])

    is_expense = any(word in normalized for word in [
        "खर्च", "खरेदी", "खरेदी केली", "विकत घेतले",
        "expense", "purchase", "stock", "kharcha",
        "kharidi"
    ])

    is_sale = any(word in normalized for word in [
        "विक्री", "बिक्री", "विकले", "बेचले",
        "sale", "cash sale", "सेल"
    ])

    # 4. Extract amount
    amount = extract_amount(raw)

    if amount is None:
        return {
            "type": "error",
            "reply": "मला रक्कम समजली नाही. कृपया ५०० रुपये अशा प्रकारे पुन्हा सांगा."
        }

    customer_name = extract_customer(raw)

    # 5. Customer payment
    if is_payment:
        if not customer_name:
            return {
                "type": "error",
                "reply": "कोणत्या ग्राहकाने पैसे दिले? कृपया ग्राहकाचे नाव सांगा."
            }

        return {
            "type": "draft",
            "kind": "payment",
            "amount": amount,
            "customer_name": customer_name,
            "description": "Customer payment",
            "reply": f"{customer_name} यांनी दिलेले {amount:.0f} रुपये जमा करू का?"
        }

    # 6. Customer credit
    if is_credit:
        if not customer_name:
            return {
                "type": "error",
                "reply": "कोणत्या ग्राहकाने उधार घेतले? कृपया ग्राहकाचे नाव सांगा."
            }

        return {
            "type": "draft",
            "kind": "credit",
            "amount": amount,
            "customer_name": customer_name,
            "description": "Customer credit",
            "reply": f"{customer_name} यांच्या खात्यात {amount:.0f} रुपये उधार जमा करू का?"
        }

    # 7. Shop expense
    if is_expense:
        return {
            "type": "draft",
            "kind": "expense",
            "amount": amount,
            "customer_name": None,
            "description": "Shop expense / stock purchase",
            "reply": f"{amount:.0f} रुपयांचा खर्च नोंदवू का?"
        }

    # 8. Shop sale
    if is_sale:
        return {
            "type": "draft",
            "kind": "sale",
            "amount": amount,
            "customer_name": None,
            "description": "Shop sale",
            "reply": f"आजची {amount:.0f} रुपयांची विक्री नोंदवू का?"
        }

    return {
        "type": "error",
        "reply": "मला व्यवहार समजला नाही. कृपया विक्री, खर्च, उधार किंवा ग्राहकाचे पैसे जमा झाल्याचे सांगा."
    }


def customer_balance(db: Session, customer_id: int):
    """Calculate outstanding credit without showing negative balances."""

    total = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0))
        .filter(
            Transaction.customer_id == customer_id,
            Transaction.kind.in_(["credit", "payment"])
        )
        .scalar()
    )

    return max(float(total or 0), 0.0)
