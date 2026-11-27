from pydantic import BaseModel, Field

class VoiceText(BaseModel):
    text: str = Field(min_length=1, max_length=500)

class ConfirmTransaction(BaseModel):
    kind: str
    amount: float = Field(gt=0)
    customer_name: str | None = None
    description: str = ""

class CustomerOut(BaseModel):
    id: int
    name: str
    balance: float

class TransactionOut(BaseModel):
    id: int
    kind: str
    amount: float
    description: str
    customer_name: str | None
    created_at: str
