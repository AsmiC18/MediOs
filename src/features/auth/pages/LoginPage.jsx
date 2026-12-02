
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";

const LoginPage = () => {
  const navigate = useNavigate();
  const { login, loading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    try {
      await login(email.trim(), password, rememberMe);
      navigate("/staff/dashboard", { replace: true });
    } catch {
      setError("Unable to log in. Please check your credentials.");
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-shell auth-shell-minimal">

        {/* Brand */}

        <header className="login-brand">
          <div className="login-brand-mark" aria-hidden="true">
            <svg
              viewBox="0 0 48 48"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect
                x="2"
                y="2"
                width="44"
                height="44"
                rx="11"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <path
                d="M24 12V36M12 24H36"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <span>MediOS</span>
        </header>

        {/* Login form */}

        <section className="login-content">
          <div className="login-form-container">

            <div className="login-heading">
              <h1>Good to see you.</h1>
              <p>Sign in to your workspace.</p>
            </div>

            <form
              className="login-form"
              onSubmit={handleSubmit}
            >

              {/* Email */}

              <div className="login-field">
                <label htmlFor="login-email">
                  Email address
                </label>

                <input
                  id="login-email"
                  name="email"
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setError("");
                  }}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  disabled={loading}
                />
              </div>

              {/* Password */}

              <div className="login-field">
                <label htmlFor="login-password">
                  Password
                </label>

                <div className="login-password-wrap">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      setError("");
                    }}
                    autoComplete="current-password"
                    required
                    disabled={loading}
                  />

                  <button
                    type="button"
                    className="login-password-toggle"
                    onClick={() =>
                      setShowPassword((current) => !current)
                    }
                    aria-label={
                      showPassword
                        ? "Hide password"
                        : "Show password"
                    }
                    aria-pressed={showPassword}
                    disabled={loading}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              {/* Remember me */}

              <div className="login-options">
                <label className="login-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(event) =>
                      setRememberMe(event.target.checked)
                    }
                    disabled={loading}
                  />

                  <span>Remember me</span>
                </label>
              </div>

              {/* Error */}

              {error && (
                <div
                  className="login-error"
                  role="alert"
                >
                  {error}
                </div>
              )}

              {/* Submit */}

              <button
                type="submit"
                className="login-submit"
                disabled={loading}
              >
                {loading ? "Logging in..." : "Sign in"}
              </button>

            </form>

            {/* Signup */}

            <div className="login-signup">
              <span>Don't have an account?</span>
              <Link to="/signup">Sign up</Link>
            </div>

          </div>
        </section>

        {/* Footer */}

        <footer className="login-footer">
          <span>© {new Date().getFullYear()} MediOS</span>
          <span>Staff access</span>
        </footer>

      </section>
    </main>
  );
};

export default LoginPage;
