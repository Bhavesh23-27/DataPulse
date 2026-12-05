import { useEffect, useRef, useState } from "react";
import {
    Activity,
    AlertCircle,
    BarChart3,
    CheckCircle2,
    Eye,
    EyeOff,
    Info,
    Lock,
    LogIn,
    Mail,
    Moon,
    ShieldCheck,
    Sparkles,
    Sun,
    User,
    UserPlus,
    Building2
} from "lucide-react";
import { getAuthProviders, login, loginWithGoogle, registerUser } from "./api";

function GoogleMark() {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
            />
            <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z"
            />
            <path
                fill="#FBBC05"
                d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28v-3.1H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4.01-3.1Z"
            />
            <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
            />
        </svg>
    );
}

function getPasswordStrength(pw) {
    if (!pw) return { score: 0, label: "", tone: "" };
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score++;

    if (score <= 1) return { score: 1, label: "Weak — use 8+ chars with numbers", tone: "weak" };
    if (score <= 2) return { score: 2, label: "Fair — add uppercase or symbols", tone: "fair" };
    return { score: 3, label: "Strong password", tone: "strong" };
}

export default function AuthPage({ theme, onToggleTheme, onAuthenticated }) {
    const [mode, setMode] = useState("login"); // "login" | "signup"
    const [name, setName] = useState("");
    const [organizationName, setOrganizationName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [infoNotice, setInfoNotice] = useState("");
    const [googleClientId, setGoogleClientId] = useState(
        import.meta.env.VITE_GOOGLE_CLIENT_ID || ""
    );
    const googleBtnRef = useRef(null);

    useEffect(() => {
        let ignore = false;
        getAuthProviders()
            .then((res) => {
                if (!ignore && res?.google && res?.google_client_id) {
                    setGoogleClientId(res.google_client_id);
                }
            })
            .catch(() => {});
        return () => {
            ignore = true;
        };
    }, []);

    useEffect(() => {
        if (!googleClientId || !googleBtnRef.current) return;
        let cancelled = false;

        function initGsi() {
            if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return;
            window.google.accounts.id.initialize({
                client_id: googleClientId,
                callback: async (response) => {
                    if (!response?.credential) return;
                    setError("");
                    setInfoNotice("");
                    setSubmitting(true);
                    try {
                        const data = await loginWithGoogle(response.credential);
                        onAuthenticated(data.user);
                    } catch (err) {
                        setError(
                            err.response?.data?.error ||
                                "Google sign-in could not be verified."
                        );
                    } finally {
                        setSubmitting(false);
                    }
                }
            });
            googleBtnRef.current.innerHTML = "";
            window.google.accounts.id.renderButton(googleBtnRef.current, {
                type: "standard",
                theme: theme === "dark" ? "filled_black" : "outline",
                size: "large",
                text: "continue_with",
                width: 368
            });
        }

        if (window.google?.accounts?.id) {
            initGsi();
            return () => {
                cancelled = true;
            };
        }

        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.onload = initGsi;
        document.head.appendChild(script);
        return () => {
            cancelled = true;
        };
    }, [googleClientId, theme, onAuthenticated]);

    function switchMode(nextMode) {
        setMode(nextMode);
        setError("");
        setInfoNotice("");
        setPassword("");
        setConfirmPassword("");
    }

    function handleGoogleFallbackClick() {
        setError("");
        setInfoNotice(
            "Google OAuth requires a configured Google Client ID (GOOGLE_CLIENT_ID in backend/.env). Sign in or create a workspace account with email below."
        );
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");
        setInfoNotice("");

        if (mode === "login") {
            if (!email.trim() || !password) {
                setError("Email and password are required.");
                return;
            }
            setSubmitting(true);
            try {
                const data = await login(email.trim(), password);
                onAuthenticated(data.user);
            } catch (err) {
                setError(
                    err.response?.data?.error ||
                        "Invalid email or password. Please try again."
                );
            } finally {
                setSubmitting(false);
            }
            return;
        }

        if (!name.trim()) {
            setError("Full name is required.");
            return;
        }
        if (!email.trim()) {
            setError("Email address is required.");
            return;
        }
        if (password.length < 8) {
            setError("Password must be at least 8 characters long.");
            return;
        }
        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setSubmitting(true);
        try {
            const data = await registerUser({
                name: name.trim(),
                email: email.trim(),
                password,
                organization_name: organizationName.trim() || undefined
            });
            onAuthenticated(data.user);
        } catch (err) {
            setError(
                err.response?.data?.error ||
                    "Unable to create your account. Please try again."
            );
        } finally {
            setSubmitting(false);
        }
    }

    const strength = mode === "signup" ? getPasswordStrength(password) : null;

    return (
        <div className="login-screen dp-aurora-login">
            <button
                type="button"
                className="dp-theme-toggle dp-login-theme-btn"
                onClick={onToggleTheme}
                aria-label={
                    theme === "light" ? "Switch to dark mode" : "Switch to light mode"
                }
            >
                {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
                <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
            </button>

            <div className="dp-auth-shell">
                {/* LEFT SHOWCASE PANEL */}
                <aside className="dp-auth-showcase">
                    <div className="dp-login-brand">
                        <div className="logo-mark dp-login-mark">DP</div>
                        <div>
                            <h1>DataPulse</h1>
                            <p>AI-Powered Analytics & BI Platform</p>
                        </div>
                    </div>

                    <div className="dp-auth-pitch">
                        <span className="dp-kicker">
                            <Sparkles size={13} /> YOUR DATA. YOUR QUESTIONS. INTELLIGENT ANSWERS.
                        </span>
                        <h2>Ask your data anything. Get verified answers in seconds.</h2>
                        <p>
                            Import CSV or JSON datasets, validate schemas automatically, and
                            explore interactive KPIs, trends, alerts, and reports in seconds.
                        </p>
                    </div>

                    <div className="dp-auth-features">
                        <div>
                            <span>
                                <BarChart3 size={17} />
                            </span>
                            <div>
                                <strong>AI Data Analyst & Profiling</strong>
                                <small>
                                    Ask natural-language questions and receive verified calculations with charts.
                                </small>
                            </div>
                        </div>
                        <div>
                            <span>
                                <Activity size={17} />
                            </span>
                            <div>
                                <strong>Smart Threshold Alerts</strong>
                                <small>
                                    Evaluate rules on imports or run checks across stored records.
                                </small>
                            </div>
                        </div>
                        <div>
                            <span>
                                <ShieldCheck size={17} />
                            </span>
                            <div>
                                <strong>Organization Isolation</strong>
                                <small>
                                    Role-based workspace access with full audit trail and PostgreSQL persistence.
                                </small>
                            </div>
                        </div>
                    </div>
                </aside>

                {/* RIGHT INTERACTIVE AUTH CARD */}
                <div className="login-panel dp-aurora-login-card">
                    <div className="dp-auth-mobile-brand">
                        <div className="logo-mark dp-login-mark">DP</div>
                        <div>
                            <strong>DataPulse</strong>
                            <span>Analytics Platform</span>
                        </div>
                    </div>

                    <div className="dp-auth-tabs" role="tablist" aria-label="Authentication mode">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === "login"}
                            className={mode === "login" ? "is-active" : ""}
                            onClick={() => switchMode("login")}
                        >
                            Log in
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === "signup"}
                            className={mode === "signup" ? "is-active" : ""}
                            onClick={() => switchMode("signup")}
                        >
                            Sign up
                        </button>
                    </div>

                    <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
                    <p className="dp-login-sub">
                        {mode === "login"
                            ? "Log in to your DataPulse workspace to view live analytics."
                            : "Start a new organization workspace in seconds."}
                    </p>

                    {googleClientId ? (
                        <div ref={googleBtnRef} className="dp-google-gsi-slot" />
                    ) : (
                        <button
                            type="button"
                            className="dp-google-button"
                            onClick={handleGoogleFallbackClick}
                            disabled={submitting}
                        >
                            <GoogleMark />
                            <span>Continue with Google</span>
                        </button>
                    )}

                    <div className="dp-auth-divider">
                        <span>or continue with email</span>
                    </div>

                    {infoNotice && (
                        <div className="dp-auth-info" role="status">
                            <Info size={16} />
                            <span>{infoNotice}</span>
                        </div>
                    )}

                    <form onSubmit={handleSubmit}>
                        {mode === "signup" && (
                            <>
                                <div className="dp-login-field">
                                    <label htmlFor="dp-auth-name">Full name</label>
                                    <div className="dp-input-icon-wrap">
                                        <User size={16} />
                                        <input
                                            id="dp-auth-name"
                                            type="text"
                                            value={name}
                                            onChange={(e) => setName(e.target.value)}
                                            placeholder="Alex Johnson"
                                            autoComplete="name"
                                            maxLength={100}
                                        />
                                    </div>
                                </div>

                                <div className="dp-login-field">
                                    <label htmlFor="dp-auth-org">
                                        Workspace / Company name <span>(optional)</span>
                                    </label>
                                    <div className="dp-input-icon-wrap">
                                        <Building2 size={16} />
                                        <input
                                            id="dp-auth-org"
                                            type="text"
                                            value={organizationName}
                                            onChange={(e) => setOrganizationName(e.target.value)}
                                            placeholder="Acme Analytics"
                                            autoComplete="organization"
                                            maxLength={150}
                                        />
                                    </div>
                                </div>
                            </>
                        )}

                        <div className="dp-login-field">
                            <label htmlFor="dp-auth-email">Work email</label>
                            <div className="dp-input-icon-wrap">
                                <Mail size={16} />
                                <input
                                    id="dp-auth-email"
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="you@company.com"
                                    autoComplete="email"
                                />
                            </div>
                        </div>

                        <div className="dp-login-field">
                            <label htmlFor="dp-auth-password">Password</label>
                            <div className="dp-input-icon-wrap">
                                <Lock size={16} />
                                <input
                                    id="dp-auth-password"
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder={
                                        mode === "signup"
                                            ? "Minimum 8 characters"
                                            : "Enter your password"
                                    }
                                    autoComplete={
                                        mode === "signup" ? "new-password" : "current-password"
                                    }
                                />
                                <button
                                    type="button"
                                    className="dp-pw-toggle"
                                    onClick={() => setShowPassword((s) => !s)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                >
                                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                </button>
                            </div>
                            {strength && strength.score > 0 && (
                                <div className={`dp-pw-strength is-${strength.tone}`}>
                                    <div className="dp-pw-bars">
                                        <span className={strength.score >= 1 ? "on" : ""} />
                                        <span className={strength.score >= 2 ? "on" : ""} />
                                        <span className={strength.score >= 3 ? "on" : ""} />
                                    </div>
                                    <small>{strength.label}</small>
                                </div>
                            )}
                        </div>

                        {mode === "signup" && (
                            <div className="dp-login-field">
                                <label htmlFor="dp-auth-confirm">Confirm password</label>
                                <div className="dp-input-icon-wrap">
                                    <CheckCircle2 size={16} />
                                    <input
                                        id="dp-auth-confirm"
                                        type={showPassword ? "text" : "password"}
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        placeholder="Re-enter your password"
                                        autoComplete="new-password"
                                    />
                                </div>
                            </div>
                        )}

                        {error && (
                            <p className="dp-login-error" role="alert">
                                <AlertCircle size={15} />
                                <span>{error}</span>
                            </p>
                        )}

                        <button
                            type="submit"
                            className="dp-button dp-button-primary dp-login-submit"
                            disabled={submitting}
                        >
                            {mode === "login" ? <LogIn size={17} /> : <UserPlus size={17} />}
                            {submitting
                                ? mode === "login"
                                    ? "Logging in..."
                                    : "Creating workspace..."
                                : mode === "login"
                                  ? "Log in to DataPulse"
                                  : "Create free workspace"}
                        </button>
                    </form>

                    <p className="dp-auth-switch-note">
                        {mode === "login" ? (
                            <>
                                New to DataPulse?{" "}
                                <button type="button" onClick={() => switchMode("signup")}>
                                    Create an account
                                </button>
                            </>
                        ) : (
                            <>
                                Already have a workspace?{" "}
                                <button type="button" onClick={() => switchMode("login")}>
                                    Log in instead
                                </button>
                            </>
                        )}
                    </p>
                </div>
            </div>
        </div>
    );
}
