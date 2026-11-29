
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic, MicOff, Store, LayoutDashboard, Users, ReceiptText,
  Wallet, TrendingUp, TrendingDown, Volume2, Send, Check,
  X, RefreshCw, CircleHelp, Pencil, Search, ArrowLeft, Menu
} from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '';

const money = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(Number(value || 0));

const transactionLabels = {
  sale: 'विक्री',
  expense: 'खर्च',
  credit: 'उधार',
  payment: 'उधार परत मिळाले'
};

export default function App() {
  const [dashboard, setDashboard] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerDetails, setCustomerDetails] = useState(null);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [transactions, setTransactions] = useState([]);
  const [command, setCommand] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [analyticsPeriod, setAnalyticsPeriod] = useState('week');
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [activePage, setActivePage] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [message, setMessage] = useState(
    'नमस्कार! मी दुकानदाराचा डिजिटल मदतनीस आहे. तुम्ही मराठीत बोलू शकता.'
  );

  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');

  const recognitionRef = useRef(null);
  // Handle sidebar navigation and active selection.
  const handleNavigation = (event, sectionId) => {
    event.preventDefault();

    setActivePage(sectionId);
    setMobileMenuOpen(false);

    document.getElementById(sectionId)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  };


  // Automatically update the sidebar menu while scrolling.
  useEffect(() => {
    const sectionIds = [
      'dashboard',
      'business-insights',
      'transactions',
      'customers'
    ];

    const sections = sectionIds
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleSections = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) => b.intersectionRatio - a.intersectionRatio
          );

        if (visibleSections.length > 0) {
          setActivePage(visibleSections[0].target.id);
        }
      },
      {
        root: null,
        rootMargin: '-15% 0px -65% 0px',
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 1]
      }
    );

    sections.forEach((section) => observer.observe(section));

    return () => observer.disconnect();
  }, []);


  // Load dashboard, customer and transaction information.
  const loadData = useCallback(async () => {
    try {
      const [dashboardResponse, customerResponse, transactionResponse] =
        await Promise.all([
          fetch(`${API}/api/dashboard`),
          fetch(`${API}/api/customers`),
          fetch(`${API}/api/transactions`)
        ]);

      if (
        !dashboardResponse.ok ||
        !customerResponse.ok ||
        !transactionResponse.ok
      ) {
        throw new Error('Unable to load application data');
      }

      const [d, c, t] = await Promise.all([
        dashboardResponse.json(),
        customerResponse.json(),
        transactionResponse.json()
      ]);

      setDashboard(d);
      setCustomers(c);
      setTransactions(t);
      setError('');
    } catch {
      setError(
        'Backend server शी कनेक्शन होत नाही. कृपया FastAPI किंवा Docker सुरू आहे का ते तपासा.'
      );
    }
  }, []);

  const loadAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);

    try {
      const response = await fetch(
        `${API}/api/analytics?period=${analyticsPeriod}`
      );

      if (!response.ok) {
        throw new Error('Unable to load analytics');
      }

      const result = await response.json();
      setAnalytics(result);
    } catch (err) {
      setError(err.message || 'Analytics लोड करता आले नाही.');
    } finally {
      setAnalyticsLoading(false);
    }
  }, [analyticsPeriod]);

  // Open an individual customer's account details.
  const openCustomer = async (customer) => {
    setSelectedCustomer(customer);
    setCustomerDetails(null);
    setCustomerLoading(true);
    setError('');

    try {
      const response = await fetch(
        `${API}/api/customers/${customer.id}`
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.detail || 'Unable to load customer details');
      }

      setCustomerDetails(result);
    } catch (err) {
      setError(err.message || 'ग्राहकाची माहिती मिळवता आली नाही.');
    } finally {
      setCustomerLoading(false);
    }
  };

  // Return to the full customer list.
  const closeCustomer = () => {
    setSelectedCustomer(null);
    setCustomerDetails(null);
  };

  useEffect(() => {
    loadData();

    const timer = setInterval(loadData, 10000);

    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  // Speak the assistant's response in Marathi.
  // Speak the complete response using an available Marathi or Hindi voice.

  const speak = (text) => {
    if (!("speechSynthesis" in window) || !text) return;

    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();

    const preferredVoice =
      voices.find((v) => v.name === "Google हिन्दी") ||
      voices.find((v) => v.name === "Microsoft Hemant - Hindi (India)") ||
      voices.find((v) => v.lang === "hi-IN");

    if (preferredVoice) {
      utterance.voice = preferredVoice;
      utterance.lang = preferredVoice.lang;
    } else {
      utterance.lang = "hi-IN";
    }

    utterance.rate = 0.85;
    utterance.pitch = 1;
    utterance.volume = 1;

    synth.speak(utterance);
  };


  // Reverse an incorrect transaction.
  const reverseTransaction = async (transactionId) => {
    const confirmed = window.confirm(
      `व्यवहार #${transactionId} रद्द करायचा आहे का?`
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
        `${API}/api/transactions/${transactionId}/reverse`,
        {
          method: 'POST'
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.detail || 'Transaction reversal failed');
      }

      setMessage(`व्यवहार #${transactionId} यशस्वीपणे रद्द केला.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'व्यवहार रद्द करता आला नाही.');
    }
  };

  // Process voice or typed commands.
  const processCommand = async (text) => {
    if (!text.trim()) return;

    setBusy(true);
    setDraft(null);
    setError('');
    setMessage('तुमचे बोलणे समजून घेत आहे...');

    try {
      const response = await fetch(`${API}/api/voice/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text })
      });

      if (!response.ok) {
        throw new Error('Voice processing failed');
      }

      const result = await response.json();

      setMessage(result.reply || 'कृपया पुन्हा प्रयत्न करा.');

      if (result.type === 'draft') {
        setDraft({
          kind: result.kind,
          amount: String(result.amount ?? ''),
          customer_name: result.customer_name || '',
          description: result.description || '',
          reply: result.reply || ''
        });
      }

      if (result.type === 'summary') {
        await loadData();
      }

      speak(result.reply || 'कृपया पुन्हा प्रयत्न करा.');
    } catch {
      setError(
        'आवाज प्रक्रिया करता आली नाही. कृपया पुन्हा प्रयत्न करा.'
      );
    } finally {
      setBusy(false);
    }
  };

  // Start Marathi voice recognition.
  const startListening = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setMessage(
        'या ब्राउझरमध्ये voice recognition उपलब्ध नाही. Wispr Flow वापरा.'
      );
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = 'mr-IN';
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setListening(true);
      setError('');
      setMessage('ऐकत आहे... आता बोला.');
    };

    recognition.onresult = (event) => {
      let transcript = '';

      for (
        let i = event.resultIndex;
        i < event.results.length;
        i++
      ) {
        transcript += event.results[i][0].transcript;
      }

      setCommand(transcript);

      const lastResult = event.results[event.results.length - 1];

      if (lastResult.isFinal) {
        processCommand(transcript);
      }
    };

    recognition.onerror = (event) => {
      setError(
        `मायक्रोफोन त्रुटी: ${event.error}. पुन्हा प्रयत्न करा किंवा Wispr Flow वापरा.`
      );

      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch {
      setListening(false);
      setError('मायक्रोफोन सुरू झाला नाही. पुन्हा प्रयत्न करा.');
    }
  };

  const stopListening = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  // Update an individual draft field.
  const updateDraft = (field, value) => {
    setDraft((previous) => ({
      ...previous,
      [field]: value
    }));
  };

  // Save the edited and confirmed transaction.
  const confirmDraft = async () => {
    if (!draft) return;

    const amount = Number(draft.amount);

    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
      setError('कृपया योग्य व्यवहाराची रक्कम भरा.');
      return;
    }

    if (
      ['credit', 'payment'].includes(draft.kind) &&
      !draft.customer_name.trim()
    ) {
      setError('कृपया ग्राहकाचे नाव भरा.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      const response = await fetch(
        `${API}/api/transactions/confirm`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            kind: draft.kind,
            amount,
            customer_name: draft.customer_name.trim() || null,
            description: draft.description.trim()
          })
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.detail || 'Transaction could not be saved'
        );
      }

      setMessage('व्यवहार यशस्वीरित्या सेव्ह झाला!');
      speak('व्यवहार यशस्वीरित्या सेव्ह झाला.');

      setDraft(null);
      setCommand('');

      await loadData();
    } catch (err) {
      setError(
        err.message || 'व्यवहार सेव्ह झाला नाही. पुन्हा प्रयत्न करा.'
      );
    } finally {
      setBusy(false);
    }
  };

  const cancelDraft = () => {
    setDraft(null);
    setError('');
    setMessage('ठीक आहे. व्यवहार सेव्ह केलेला नाही.');
    speak('ठीक आहे. व्यवहार रद्द केला.');
  };

  const submitText = (event) => {
    event.preventDefault();
    processCommand(command);
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">
            <Store size={23} />
          </div>

          <div>
            <strong>DukaanSathi</strong>
            <small>तुमचा डिजिटल हिशोबनीस</small>
          </div>
          <button
            className="mobile-menu-toggle"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>


        <div className="sidebar-menu">
          <a
            href="#dashboard"
            className={`nav-item ${activePage === 'dashboard' ? 'active' : ''}`}
            onClick={(event) => handleNavigation(event, 'dashboard')}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </a>

          <a
            href="#business-insights"
            className={`nav-item ${activePage === 'business-insights' ? 'active' : ''}`}
            onClick={(event) => handleNavigation(event, 'business-insights')}
          >
            <TrendingUp size={18} />
            <span>Business Insights</span>
          </a>

          <a
            href="#transactions"
            className={`nav-item ${activePage === 'transactions' ? 'active' : ''}`}
            onClick={(event) => handleNavigation(event, 'transactions')}
          >
            <ReceiptText size={18} />
            <span>Transactions</span>
          </a>

          <a
            href="#customers"
            className={`nav-item ${activePage === 'customers' ? 'active' : ''}`}
            onClick={(event) => handleNavigation(event, 'customers')}
          >
            <Users size={18} />
            <span>Customers</span>
          </a>
        </div>


        <div className="sidebar-note">
          <Volume2 size={18} />
          <strong>मराठीत बोला</strong>
          <span>
            तुमच्या दुकानाचा हिशोब आता बोलून सांभाळा.
          </span>
        </div>

      </aside>

      <main className="main-content">
        <header className="topbar" id="dashboard">
          <div>
            <span className="eyebrow">
              तुमच्या दुकानात स्वागत आहे
            </span>

            <h1>नमस्कार, दुकानदार! 👋</h1>

            <p>आजचा व्यवसाय एका नजरेत पाहा.</p>
          </div>

          <div className="date-chip">
            {new Date().toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric'
            })}
          </div>
        </header>

        {error && (
          <div className="error-banner">
            <CircleHelp size={18} />
            {error}
          </div>
        )}

        <section className="stats-grid">
          <Stat
            icon={<TrendingUp />}
            label="आजची विक्री"
            value={money(dashboard?.today_sales)}
            tone="green"
          />

          <Stat
            icon={<TrendingDown />}
            label="आजचा खर्च"
            value={money(dashboard?.today_expenses)}
            tone="orange"
          />

          <Stat
            icon={<Wallet />}
            label="आजचे उधार"
            value={money(dashboard?.today_credit)}
            tone="blue"
          />

          <Stat
            icon={<Users />}
            label="एकूण बाकी उधार"
            value={money(dashboard?.outstanding_credit)}
            tone="purple"
          />
        </section>

        <section className="voice-card">
          <div className="voice-heading">
            <div>
              <span className="eyebrow light">
                VOICE ASSISTANT
              </span>

              <h2>बोला, मी ऐकतोय!</h2>

              <p>
                तुमच्या दुकानाचा व्यवहार मराठीत सांगा.
              </p>
            </div>

            <div className="language-pill">
              ● मराठी · mr-IN
            </div>
          </div>

          <button
            className={`mic-button ${listening ? 'listening' : ''}`}
            onClick={listening ? stopListening : startListening}
            disabled={busy}
            aria-label="Start voice input"
          >
            {listening ? <MicOff size={32} /> : <Mic size={32} />}
          </button>

          <div className="mic-caption">
            {listening
              ? 'ऐकत आहे... बोलणे पूर्ण झाल्यावर थांबा'
              : 'बोलण्यासाठी मायक्रोफोन दाबा'}
          </div>

          <div className="assistant-reply">
            <Volume2 size={19} />
            <span>{message}</span>
          </div>

          {draft && (
            <div className="confirm-box">
              <div className="draft-heading">
                <div>
                  <strong>व्यवहार तपासा आणि आवश्यक बदल करा</strong>
                  <p>
                    सेव्ह करण्यापूर्वी खालील माहिती तपासा.
                  </p>
                </div>

                <Pencil size={19} />
              </div>

              <div className="draft-form">
                <label>
                  व्यवहाराचा प्रकार

                  <select
                    value={draft.kind}
                    onChange={(e) =>
                      updateDraft('kind', e.target.value)
                    }
                    disabled={busy}
                  >
                    <option value="sale">विक्री</option>
                    <option value="expense">खर्च</option>
                    <option value="credit">उधार</option>
                    <option value="payment">उधार परत मिळाले</option>
                  </select>
                </label>

                <label>
                  रक्कम (₹)

                  <input
                    type="number"
                    min="0.01"
                    max="10000000"
                    step="0.01"
                    value={draft.amount}
                    onChange={(e) =>
                      updateDraft('amount', e.target.value)
                    }
                    placeholder="उदा. 500"
                    disabled={busy}
                  />
                </label>

                {['credit', 'payment'].includes(draft.kind) && (
                  <label>
                    ग्राहकाचे नाव

                    <input
                      type="text"
                      value={draft.customer_name}
                      onChange={(e) =>
                        updateDraft('customer_name', e.target.value)
                      }
                      placeholder="ग्राहकाचे नाव"
                      disabled={busy}
                    />
                  </label>
                )}

                <label>
                  व्यवहाराचे वर्णन

                  <input
                    type="text"
                    value={draft.description}
                    onChange={(e) =>
                      updateDraft('description', e.target.value)
                    }
                    placeholder="व्यवहाराचे वर्णन"
                    disabled={busy}
                  />
                </label>
              </div>

              <div className="draft-summary">
                <span>सेव्ह होणारी रक्कम</span>
                <strong>{money(draft.amount)}</strong>
                <small>
                  {transactionLabels[draft.kind]}
                  {draft.customer_name
                    ? ` · ${draft.customer_name}`
                    : ''}
                </small>
              </div>

              <div className="confirm-actions">
                <button
                  className="confirm-btn"
                  onClick={confirmDraft}
                  disabled={busy}
                >
                  <Check size={16} />
                  {busy ? 'सेव्ह होत आहे...' : 'Confirm and Save'}
                </button>

                <button
                  className="cancel-btn"
                  onClick={cancelDraft}
                  disabled={busy}
                >
                  <X size={16} />
                  Cancel
                </button>
              </div>
            </div>
          )}

          <form className="text-fallback" onSubmit={submitText}>
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="Wispr Flow वापरून येथे बोला किंवा मजकूर टाइप करा..."
              disabled={busy}
            />

            <button disabled={busy || !command.trim()}>
              <Send size={18} />
            </button>
          </form>

          <div className="voice-hint">
            उदाहरण: “रमेशने ५०० रुपये उधार घेतले”
            किंवा “आजची विक्री ३००० रुपये”
          </div>
        </section>

        <section className="analytics-panel" id="business-insights">
          <div className="analytics-heading">
            <div>
              <span className="eyebrow">BUSINESS INSIGHTS</span>
              <h2>व्यवसाय विश्लेषण</h2>
              <p>तुमच्या दुकानाच्या कामगिरीचा आढावा</p>
            </div>

            <select
              value={analyticsPeriod}
              onChange={(e) => setAnalyticsPeriod(e.target.value)}
              className="analytics-select"
            >
              <option value="day">आज</option>
              <option value="week">या आठवड्यात</option>
              <option value="month">या महिन्यात</option>
            </select>
          </div>

          {analyticsLoading && !analytics ? (
            <div className="empty-state">विश्लेषण लोड होत आहे...</div>
          ) : analytics ? (
            <>
              <div className="analytics-summary">
                <div className="analytics-metric">
                  <span>एकूण विक्री</span>
                  <strong>{money(analytics.total_sales)}</strong>
                </div>

                <div className="analytics-metric">
                  <span>एकूण खर्च</span>
                  <strong>{money(analytics.total_expenses)}</strong>
                </div>

                <div className="analytics-metric profit-metric">
                  <span>अंदाजित नफा</span>
                  <strong>{money(analytics.estimated_profit)}</strong>
                </div>

                <div className="analytics-metric">
                  <span>एकूण व्यवहार</span>
                  <strong>{analytics.transaction_count}</strong>
                </div>
              </div>

              <div className="analytics-chart-heading">
                <strong>विक्री विरुद्ध खर्च</strong>
                <div className="chart-legend">
                  <span><i className="legend-sales" /> विक्री</span>
                  <span><i className="legend-expenses" /> खर्च</span>
                </div>
              </div>

              <div className="analytics-chart">
                {analytics.daily_data.map((item) => {
                  const maximum = Math.max(
                    1,
                    ...analytics.daily_data.flatMap((d) => [
                      d.sales,
                      d.expenses
                    ])
                  );

                  const salesHeight = (item.sales / maximum) * 100;
                  const expenseHeight = (item.expenses / maximum) * 100;

                  return (
                    <div className="chart-day" key={item.date}>
                      <div className="chart-bars">
                        <div
                          className="chart-bar sales-bar"
                          style={{ height: `${salesHeight}%` }}
                          title={`विक्री: ${money(item.sales)}`}
                        />
                        <div
                          className="chart-bar expenses-bar"
                          style={{ height: `${expenseHeight}%` }}
                          title={`खर्च: ${money(item.expenses)}`}
                        />
                      </div>

                      <small>
                        {new Date(`${item.date}T00:00:00`).toLocaleDateString(
                          'en-IN',
                          { day: '2-digit', month: 'short' }
                        )}
                      </small>
                    </div>
                  );
                })}
              </div>

              <div className="top-customers-heading">
                <strong>सर्वाधिक बाकी असलेले ग्राहक</strong>
              </div>

              {analytics.top_customers.length ? (
                <div className="analytics-customer-list">
                  {analytics.top_customers.map((customer, index) => (
                    <div className="analytics-customer-row" key={customer.id}>
                      <span className="customer-rank">{index + 1}</span>
                      <strong>{customer.name}</strong>
                      <span>{money(customer.balance)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="सध्या कोणतेही बाकी उधार नाही." />
              )}
            </>
          ) : (
            <Empty text="विश्लेषण उपलब्ध नाही." />
          )}
        </section>

        <div className="content-grid">
          <section className="panel" id="transactions">
            <div className="panel-heading">
              <div>
                <h3>अलीकडील व्यवहार</h3>
                <p>तुमच्या दुकानातील शेवटचे व्यवहार</p>
              </div>

              <button
                className="icon-button"
                onClick={loadData}
                title="Refresh"
              >
                <RefreshCw size={17} />
              </button>
            </div>

            {transactions.length ? (
              <div className="transaction-list">
                {transactions.slice(0, 7).map((t) => (
                  <div className="transaction-row" key={t.id}>
                    <div className={`transaction-icon ${t.kind}`}>
                      <ReceiptText size={17} />
                    </div>

                    <div className="transaction-info">
                      <strong>
                        {t.customer_name ||
                          t.description ||
                          transactionLabels[t.kind]}
                      </strong>

                      <small>
                        {t.is_reversal
                          ? `Reversal of transaction #${t.reversal_of_id}`
                          : transactionLabels[t.kind]}
                        {' · '}
                        {new Date(t.created_at).toLocaleString('en-IN')}
                      </small>

                      {t.is_reversed && (
                        <small className="reversal-status">
                          रद्द केलेला व्यवहार
                        </small>
                      )}

                      {t.is_reversal && (
                        <small className="reversal-status">
                          व्यवहार रद्द करण्याची नोंद
                        </small>
                      )}

                      {!t.is_reversed && !t.is_reversal && (
                        <button
                          type="button"
                          className="reverse-button"
                          onClick={() => reverseTransaction(t.id)}
                        >
                          Reverse
                        </button>
                      )}
                    </div>

                    <strong
                      className={
                        t.amount < 0
                          ? 'negative'
                          : t.kind === 'payment'
                            ? 'positive'
                            : ''
                      }
                    >
                      {t.amount < 0 ? '-' : '+'}
                      {money(Math.abs(t.amount))}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <Empty text="अजून कोणताही व्यवहार नाही." />
            )}
          </section>


          <section className="panel customer-panel" id="customers">
            {selectedCustomer ? (
              <>
                <div className="panel-heading">
                  <div>
                    <h3>ग्राहकाचे खाते</h3>
                    <p>ग्राहकाच्या व्यवहारांचा संपूर्ण तपशील</p>
                  </div>

                  <button
                    className="icon-button"
                    onClick={closeCustomer}
                    title="Back to customers"
                  >
                    <ArrowLeft size={17} />
                  </button>
                </div>

                {customerLoading ? (
                  <Empty text="ग्राहकाची माहिती लोड होत आहे..." />
                ) : customerDetails ? (
                  <>
                    <div className="customer-profile">
                      <div className="avatar large-avatar">
                        {customerDetails.name.slice(0, 1)}
                      </div>
                      <div>
                        <strong>{customerDetails.name}</strong>
                        <small>
                          {customerDetails.transaction_count} व्यवहार
                        </small>
                      </div>
                    </div>

                    <div className="customer-summary-grid">
                      <div className="customer-summary-card">
                        <small>एकूण उधार</small>
                        <strong>{money(customerDetails.total_credit)}</strong>
                      </div>

                      <div className="customer-summary-card">
                        <small>मिळालेले पैसे</small>
                        <strong>{money(customerDetails.total_payments)}</strong>
                      </div>

                      <div className="customer-summary-card balance-card">
                        <small>बाकी रक्कम</small>
                        <strong>{money(customerDetails.balance)}</strong>
                      </div>
                    </div>

                    <div className="customer-history-heading">
                      <strong>व्यवहार इतिहास</strong>
                    </div>

                    {customerDetails.transactions.length ? (
                      <div className="customer-history">
                        {customerDetails.transactions.map((t) => (
                          <div className="customer-history-row" key={t.id}>
                            <div className="transaction-info">
                              <strong>
                                {t.is_reversal
                                  ? `Reversal of #${t.reversal_of_id}`
                                  : transactionLabels[t.kind] || t.description}
                              </strong>

                              <small>
                                {new Date(t.created_at).toLocaleString('en-IN')}
                              </small>

                              {t.description && (
                                <small>{t.description}</small>
                              )}
                            </div>

                            <strong className={t.amount < 0 ? 'negative' : 'positive'}>
                              {t.amount < 0 ? '-' : '+'}
                              {money(Math.abs(t.amount))}
                            </strong>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty text="या ग्राहकाचा व्यवहार इतिहास उपलब्ध नाही." />
                    )}
                  </>
                ) : (
                  <Empty text="ग्राहकाची माहिती उपलब्ध नाही." />
                )}
              </>
            ) : (
              <>
                <div className="panel-heading">
                  <div>
                    <h3>ग्राहकांची उधारी</h3>
                    <p>ग्राहकांचे बाकी खाते</p>
                  </div>

                  <Users size={19} className="muted-icon" />
                </div>

                <div className="customer-search">
                  <Search size={17} />
                  <input
                    type="text"
                    placeholder="ग्राहकाचे नाव शोधा..."
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                  />
                  {customerSearch && (
                    <button
                      type="button"
                      onClick={() => setCustomerSearch('')}
                      title="Clear search"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>

                {customers.filter((c) =>
                  c.name.toLowerCase().includes(customerSearch.trim().toLowerCase())
                ).length ? (
                  <div className="customer-list">
                    {customers
                      .filter((c) =>
                        c.name.toLowerCase().includes(customerSearch.trim().toLowerCase())
                      )
                      .map((c) => (
                        <button
                          type="button"
                          className="customer-row customer-select"
                          key={c.id}
                          onClick={() => openCustomer(c)}
                        >
                          <div className="avatar">
                            {c.name.slice(0, 1)}
                          </div>

                          <div className="customer-info">
                            <strong>{c.name}</strong>
                            <small>तपशील पाहण्यासाठी क्लिक करा</small>
                          </div>

                          <strong>{money(c.balance)}</strong>
                        </button>
                      ))}
                  </div>
                ) : (
                  <Empty text="ग्राहक सापडला नाही." />
                )}
              </>
            )}
          </section>

        </div>

        <footer className="footer">
          DukaanSathi · भारतातील छोट्या दुकानदारांसाठी बनवलेले ❤️
        </footer>
      </main>
    </div>
  );
}

function Stat({ icon, label, value, tone }) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>
        {icon}
      </div>

      <span>{label}</span>
      <strong>{value}</strong>
      <small>आजपर्यंतचा तपशील</small>
    </div>
  );
}

function Empty({ text }) {
  return <div className="empty-state">{text}</div>;
}
