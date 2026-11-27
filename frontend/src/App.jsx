import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Store, LayoutDashboard, Users, ReceiptText, Wallet, TrendingUp, TrendingDown, Volume2, Send, Check, X, RefreshCw, CircleHelp } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));

export default function App() {
  const [dashboard, setDashboard] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [command, setCommand] = useState('');
  const [message, setMessage] = useState('नमस्कार! मी दुकानदाराचा डिजिटल मदतनीस आहे. तुम्ही मराठीत बोलू शकता.');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);

  const loadData = useCallback(async () => {
    try {
      const [d, c, t] = await Promise.all([
        fetch(`${API}/api/dashboard`).then(r => r.json()),
        fetch(`${API}/api/customers`).then(r => r.json()),
        fetch(`${API}/api/transactions`).then(r => r.json()),
      ]);
      setDashboard(d); setCustomers(c); setTransactions(t); setError('');
    } catch {
      setError('Backend server शी कनेक्शन होत नाही. कृपया Docker किंवा FastAPI server सुरू आहे का ते तपासा.');
    }
  }, []);

  useEffect(() => { loadData(); const timer = setInterval(loadData, 10000); return () => clearInterval(timer); }, [loadData]);

  const speak = (text) => {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'mr-IN'; utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  };

  const processCommand = async (text) => {
    if (!text.trim()) return;
    setBusy(true); setDraft(null); setMessage('तुमचे बोलणे समजून घेत आहे...'); setError('');
    try {
      const response = await fetch(`${API}/api/voice/process`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      const result = await response.json();
      setMessage(result.reply || 'कृपया पुन्हा प्रयत्न करा.');
      if (result.type === 'draft') setDraft(result);
      if (result.type === 'summary') await loadData();
      speak(result.reply || 'कृपया पुन्हा प्रयत्न करा.');
    } catch {
      setError('आवाज प्रक्रिया करता आली नाही. Backend सुरू आहे का ते तपासा.');
    } finally { setBusy(false); }
  };

  const startListening = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMessage('या ब्राउझरमध्ये voice recognition उपलब्ध नाही. Wispr Flow वापरून खालील बॉक्समध्ये बोला किंवा मजकूर टाइप करा.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'mr-IN'; recognition.continuous = false; recognition.interimResults = true;
    recognition.onstart = () => { setListening(true); setMessage('ऐकत आहे... आता बोला.'); };
    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
      setCommand(transcript);
      if (event.results[event.results.length - 1].isFinal) processCommand(transcript);
    };
    recognition.onerror = (event) => { setError(`मायक्रोफोन त्रुटी: ${event.error}. पुन्हा प्रयत्न करा किंवा Wispr Flow वापरा.`); setListening(false); };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try { recognition.start(); } catch { setListening(false); setError('मायक्रोफोन सुरू झाला नाही. पेज refresh करून पुन्हा प्रयत्न करा.'); }
  };

  const stopListening = () => { recognitionRef.current?.stop(); setListening(false); };

  const confirmDraft = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const response = await fetch(`${API}/api/transactions/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: draft.kind, amount: draft.amount, customer_name: draft.customer_name, description: draft.description }) });
      if (!response.ok) throw new Error('Save failed');
      setMessage('व्यवहार यशस्वीरित्या सेव्ह झाला!'); speak('व्यवहार यशस्वीरित्या सेव्ह झाला.'); setDraft(null); setCommand(''); await loadData();
    } catch { setError('व्यवहार सेव्ह झाला नाही. कृपया पुन्हा प्रयत्न करा.'); }
    finally { setBusy(false); }
  };

  const cancelDraft = () => { setDraft(null); setMessage('ठीक आहे. व्यवहार सेव्ह केलेला नाही.'); speak('ठीक आहे. व्यवहार रद्द केला.'); };
  const submitText = (e) => { e.preventDefault(); processCommand(command); };

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-icon"><Store size={23}/></div><div><strong>DukaanSathi</strong><small>तुमचा डिजिटल हिशोबनीस</small></div></div>
      <div className="nav-label">MENU</div>
      <div className="nav-item active"><LayoutDashboard size={18}/> Dashboard</div>
      <div className="nav-item"><ReceiptText size={18}/> Transactions</div>
      <div className="nav-item"><Users size={18}/> Customers</div>
      <div className="sidebar-note"><Volume2 size={18}/><strong>मराठीत बोला</strong><span>तुमच्या दुकानाचा हिशोब आता बोलून सांभाळा.</span></div>
      <div className="sidebar-footer">Round 2 · Scaler × Wispr Flow</div>
    </aside>

    <main className="main-content">
      <header className="topbar"><div><span className="eyebrow">तुमच्या दुकानात स्वागत आहे</span><h1>नमस्कार, दुकानदार! 👋</h1><p>आजचा व्यवसाय एका नजरेत पाहा.</p></div><div className="date-chip">{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</div></header>
      {error && <div className="error-banner"><CircleHelp size={18}/>{error}</div>}

      <section className="stats-grid">
        <Stat icon={<TrendingUp/>} label="आजची विक्री" value={money(dashboard?.today_sales)} tone="green"/>
        <Stat icon={<TrendingDown/>} label="आजचा खर्च" value={money(dashboard?.today_expenses)} tone="orange"/>
        <Stat icon={<Wallet/>} label="आजचे उधार" value={money(dashboard?.today_credit)} tone="blue"/>
        <Stat icon={<Users/>} label="एकूण बाकी उधार" value={money(dashboard?.outstanding_credit)} tone="purple"/>
      </section>

      <section className="voice-card">
        <div className="voice-heading"><div><span className="eyebrow light">VOICE ASSISTANT</span><h2>बोला, मी ऐकतोय!</h2><p>तुमच्या दुकानाचा व्यवहार मराठीत सांगा.</p></div><div className="language-pill">● मराठी · mr-IN</div></div>
        <button className={`mic-button ${listening ? 'listening' : ''}`} onClick={listening ? stopListening : startListening} disabled={busy} aria-label="Start voice input">{listening ? <MicOff size={32}/> : <Mic size={32}/>}</button>
        <div className="mic-caption">{listening ? 'ऐकत आहे... बोलणे पूर्ण झाल्यावर थांबा' : 'बोलण्यासाठी मायक्रोफोन दाबा'}</div>
        <div className="assistant-reply"><Volume2 size={19}/><span>{message}</span></div>
        {draft && <div className="confirm-box"><div><strong>व्यवहार तपासा</strong><p>{draft.reply}</p><small>{draft.kind.toUpperCase()} · {money(draft.amount)} {draft.customer_name ? `· ${draft.customer_name}` : ''}</small></div><div className="confirm-actions"><button className="confirm-btn" onClick={confirmDraft} disabled={busy}><Check size={16}/> होय, सेव्ह करा</button><button className="cancel-btn" onClick={cancelDraft}><X size={16}/> रद्द करा</button></div></div>}
        <form className="text-fallback" onSubmit={submitText}><input value={command} onChange={e => setCommand(e.target.value)} placeholder="Wispr Flow वापरून येथे बोला किंवा मजकूर टाइप करा..."/><button disabled={busy || !command.trim()}><Send size={18}/></button></form>
        <div className="voice-hint">उदाहरण: “रमेशने ५०० रुपये उधार घेतले” किंवा “आजची विक्री ३००० रुपये”</div>
      </section>

      <div className="content-grid">
        <section className="panel"><div className="panel-heading"><div><h3>अलीकडील व्यवहार</h3><p>तुमच्या दुकानातील शेवटचे व्यवहार</p></div><button className="icon-button" onClick={loadData} title="Refresh"><RefreshCw size={17}/></button></div>
          {transactions.length ? <div className="transaction-list">{transactions.slice(0, 7).map(t => <div className="transaction-row" key={t.id}><div className={`transaction-icon ${t.kind}`}><ReceiptText size={17}/></div><div className="transaction-info"><strong>{t.customer_name || t.description || labelKind(t.kind)}</strong><small>{labelKind(t.kind)} · {new Date(t.created_at).toLocaleString('en-IN')}</small></div><strong className={t.kind === 'payment' ? 'positive' : t.kind === 'expense' ? 'negative' : ''}>{t.kind === 'payment' ? '+' : ''}{money(Math.abs(t.amount))}</strong></div>)}</div> : <Empty text="अजून कोणताही व्यवहार नाही."/>}
        </section>
        <section className="panel"><div className="panel-heading"><div><h3>ग्राहकांची उधारी</h3><p>ग्राहकांचे बाकी खाते</p></div><Users size={19} className="muted-icon"/></div>
          {customers.length ? <div className="customer-list">{customers.map(c => <div className="customer-row" key={c.id}><div className="avatar">{c.name.slice(0,1)}</div><div className="customer-info"><strong>{c.name}</strong><small>ग्राहक खाते</small></div><strong>{money(c.balance)}</strong></div>)}</div> : <Empty text="ग्राहक उपलब्ध नाहीत."/>}
        </section>
      </div>
      <footer className="footer">DukaanSathi · भारतातील छोट्या दुकानदारांसाठी बनवलेले ❤️</footer>
    </main>
  </div>;
}

function Stat({ icon, label, value, tone }) { return <div className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><span>{label}</span><strong>{value}</strong><small>आजपर्यंतचा तपशील</small></div>; }
function Empty({ text }) { return <div className="empty-state">{text}</div>; }
function labelKind(kind) { return ({ sale: 'विक्री', expense: 'खर्च', credit: 'उधार दिले', payment: 'उधार परत मिळाले' })[kind] || kind; }
