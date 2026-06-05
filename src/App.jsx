import React, { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  authFetch,
  buildAuthorizationUrl,
  clearAuthTokens,
  clearPkceVerifier,
  exchangeCodeForToken,
  generateCodeChallenge,
  generateCodeVerifier,
  getAuthToken,
  getPkceVerifier,
  setAuthTokens,
  storePkceVerifier,
} from './auth';

function Layout({ children }) {
  const isAuthed = Boolean(getAuthToken());

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Security Demo</p>
          <h1>Secure Authentication Flow</h1>
        </div>
        <nav className="nav">
          <Link to="/">Home</Link>
          <Link to="/login">Login</Link>
          <Link to="/profile">Profile</Link>
          <Link to="/xss-demo">XSS Demo</Link>
        </nav>
      </header>
      <main className="content">{children}</main>
      <footer className="footer">{isAuthed ? 'Authenticated session active' : 'No active session'}</footer>
    </div>
  );
}

function ProtectedRoute({ children }) {
  if (!getAuthToken()) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function HomePage() {
  const token = getAuthToken();

  return (
    <section className="card">
      <h2>Home</h2>
      <p>This app implements OAuth 2.0 PKCE, token handling, CSP hardening, and XSS mitigation.</p>
      <div className="stack">
        <Link className="button" to="/login">Go to Login</Link>
        <Link className="button secondary" to="/profile">Protected Profile</Link>
      </div>
      <p className="status">Current token: {token ? 'present' : 'none'}</p>
    </section>
  );
}

function LoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');

  const handleLogin = async () => {
    try {
      setError('');
      const verifier = generateCodeVerifier();
      const challenge = await generateCodeChallenge(verifier);
      storePkceVerifier(verifier);
      window.location.assign(buildAuthorizationUrl(challenge));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start login flow.');
    }
  };

  return (
    <section className="card">
      <h2>Login</h2>
      <p>Start the PKCE authorization flow with your OAuth provider.</p>
      <button type="button" className="button" data-testid="login-button" onClick={handleLogin}>
        Login with GitHub
      </button>
      {error ? <p className="error">{error}</p> : null}
      <button type="button" className="button secondary" onClick={() => navigate('/xss-demo')}>
        View XSS demo
      </button>
    </section>
  );
}

function OAuthCallbackPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [message, setMessage] = useState('Processing authentication callback...');

  useEffect(() => {
    let active = true;

    const run = async () => {
      const params = new URLSearchParams(location.search);
      const code = params.get('code');
      const verifier = getPkceVerifier();

      if (!code || !verifier) {
        setMessage('Missing code or verifier.');
        return;
      }

      try {
        const tokenResponse = await exchangeCodeForToken(code, verifier);
        if (!active) {
          return;
        }
        setAuthTokens(tokenResponse.access_token, tokenResponse.refresh_token || null);
        clearPkceVerifier();
        setMessage('Login complete. Redirecting to profile...');
        navigate('/profile', { replace: true });
      } catch (error) {
        if (!active) {
          return;
        }
        setMessage(error instanceof Error ? error.message : 'Token exchange failed.');
      }
    };

    run();

    return () => {
      active = false;
    };
  }, [location.search, navigate]);

  return (
    <section className="card">
      <h2>OAuth Callback</h2>
      <p>{message}</p>
    </section>
  );
}

function ProfilePage() {
  const navigate = useNavigate();
  const token = getAuthToken();
  const [secureMessage, setSecureMessage] = useState('');

  const loadSecureData = async () => {
    try {
      const response = await authFetch('https://example.com/protected-resource');
      setSecureMessage(`Mock secure call status: ${response.status}`);
    } catch (error) {
      setSecureMessage(error instanceof Error ? error.message : 'Unable to load secure data.');
    }
  };

  const handleLogout = () => {
    clearAuthTokens();
    navigate('/login', { replace: true });
  };

  return (
    <section className="card" data-testid="profile-page">
      <h2>Profile</h2>
      <p>You are signed in with a protected route.</p>
      <p className="status">Access token: {token ? token.slice(0, 18) + '…' : 'none'}</p>
      <div className="stack">
        <button type="button" className="button secondary" onClick={loadSecureData}>
          Simulate secure API request
        </button>
        <button type="button" className="button danger" data-testid="logout-button" onClick={handleLogout}>
          Logout
        </button>
      </div>
      {secureMessage ? <p>{secureMessage}</p> : null}
    </section>
  );
}

function XssDemoPage() {
  const [payload, setPayload] = useState('<img src=x onerror="window.xssFired=true">');
  const [vulnerableMarkup, setVulnerableMarkup] = useState('');
  const [safeMarkup, setSafeMarkup] = useState('');
  const vulnerableRef = React.useRef(null);

  useEffect(() => {
    if (!vulnerableRef.current || !vulnerableMarkup) {
      return;
    }

    const container = vulnerableRef.current;
    container.innerHTML = vulnerableMarkup;

    const scripts = Array.from(container.querySelectorAll('script'));
    scripts.forEach((script) => {
      const executable = document.createElement('script');
      executable.text = script.textContent || '';
      script.replaceWith(executable);
    });

    const inlineHandlers = Array.from(container.querySelectorAll('*')).filter((node) =>
      Array.from(node.attributes).some((attr) => attr.name.startsWith('on')),
    );
    inlineHandlers.forEach((node) => {
      for (const attr of Array.from(node.attributes)) {
        if (attr.name.startsWith('on')) {
          try {
            new Function(attr.value).call(window);
          } catch {
          }
        }
      }
    });
  }, [vulnerableMarkup]);

  const renderVulnerable = () => {
    setVulnerableMarkup(payload);
  };

  const renderSafe = () => {
    setSafeMarkup(payload);
  };

  return (
    <section className="card">
      <h2>XSS Demo</h2>
      <p>Enter raw HTML or script content to compare unsafe and safe rendering.</p>
      <label className="field">
        Payload
        <input
          data-testid="xss-input"
          value={payload}
          onChange={(event) => setPayload(event.target.value)}
          placeholder="<script>window.xssFired=true</script>"
        />
      </label>
      <div className="stack">
        <button type="button" className="button danger" data-testid="xss-render-vulnerable-button" onClick={renderVulnerable}>
          Render vulnerable content
        </button>
        <button type="button" className="button secondary" data-testid="xss-render-safe-button" onClick={renderSafe}>
          Render safe content
        </button>
      </div>
      <div className="grid-two">
        <div>
          <h3>Vulnerable output</h3>
          <div className="output" data-testid="vulnerable-output" ref={vulnerableRef} />
        </div>
        <div>
          <h3>Safe output</h3>
          <pre className="output safe" data-testid="safe-output">{safeMarkup}</pre>
        </div>
      </div>
      <p className="hint">Try payloads like &lt;script&gt;window.xssFired=true&lt;/script&gt; or &lt;img src=x onerror=window.xssFired=true&gt;.</p>
    </section>
  );
}

function NotFoundPage() {
  return (
    <section className="card">
      <h2>Not Found</h2>
      <p>The requested page does not exist.</p>
      <Link className="button" to="/">Return home</Link>
    </section>
  );
}

export default function App() {
  useEffect(() => {
    window.getAuthToken = getAuthToken;
  }, []);

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route path="/xss-demo" element={<XssDemoPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}