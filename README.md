# DukaanSathi – Voice-first business assistant

A beginner-friendly prototype for kirana shop owners. It supports voice/text commands, transaction confirmation, customer credit balances, and a simple business dashboard.

## Features

- Marathi-first voice assistant (`mr-IN`).
- Voice and text-based transaction entry.
- Marathi speech recognition where supported.
- Wispr Flow dictation support through text input.
- Editable transaction confirmation before saving.
- Sales, expenses, customer credit and payment tracking.
- Automatic customer matching to prevent duplicate customers.
- Transaction reversal functionality.
- Customer outstanding balance management.
- Business Insights dashboard with daily, weekly and monthly analytics.
- Recent transaction history.
- FastAPI backend and SQLite database.
- Persistent data storage using Docker volumes.
- No paid API keys required for the basic prototype.

## Run with Docker Compose (recommended)
1. Install Docker Desktop and start it.
2. Open a terminal in this project folder.
3. Run `docker compose up --build`.
4. Open http://localhost:3000.
5. Backend API docs: http://localhost:8000/docs.

To stop: press `Ctrl+C`, then run `docker compose down` in another terminal if needed. Data is stored in the named Docker volume `dukaansathi_data`.

## Run without Docker
### Backend
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
### Frontend (new terminal)
```bash
cd frontend
npm install
npm run dev
```
Open the Vite URL printed in the terminal (usually http://localhost:5173). The frontend expects the API at http://localhost:8000 by default.

## Example commands
- `रमेशने ५०० रुपये उधार घेतले`
- `आजची विक्री ३००० रुपये`
- `मी ५०० रुपयांचा स्टॉक खरेदी केला`
- `रमेशचे किती उधार बाकी आहे?`
- `रमेशने २०० रुपये जमा केले`

The demo database starts with रमेश having a sample opening credit balance of ₹700. Add ₹500 credit and ask for रमेश's balance to demonstrate ₹1,200.

## Voice notes
- Browser speech recognition depends on browser support, microphone permission, internet availability and the browser's Marathi speech model. Test on Chrome or Edge using `http://localhost:3000`.
- Wispr Flow can dictate into the text field. This prototype does not claim to use an undocumented Wispr Flow API.
- If browser speech recognition is unavailable, use Wispr Flow dictation or type a command. For evaluation, record a real voice interaction on a supported device/browser.

## No secrets
The core prototype requires no API keys. `.env.example` is included as a template. Never commit real secrets.
