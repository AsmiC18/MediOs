
import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { landingPath } from "../../../routes/staffPermissions";
import { useAuth } from "../../../context/AuthContext";

const LoginPage = () => {
  const navigate = useNavigate();
  const { login, loading, initializing, user, sessionError } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [hospitalCode, setHospitalCode] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!hospitalCode.trim() || !email.trim() || !password) {
      setError("Please enter your hospital code, email and password.");
      return;
    }

    try {
      const staff = await login({ hospitalCode: hospitalCode.trim(), email: email.trim(), password });
      navigate(landingPath(staff), { replace: true });
    } catch (error) {
      setError(error.message || "Unable to log in. Please check your credentials.");
    }
  };

  if (initializing) return <p role="status">Checking your session...</p>;
  if (user) return <Navigate to={landingPath(user)} replace />;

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

              <div className="login-field">
                <label htmlFor="hospital-code">Hospital code</label>
                <input id="hospital-code" name="hospitalCode" value={hospitalCode}
                  onChange={event => setHospitalCode(event.target.value)} placeholder="Enter your hospital code"
                  autoComplete="organization" required disabled={loading} />
              </div>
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

              <p>Your session is retained in this browser tab. Close the tab or sign out when finished.</p>

              {/* Error */}

              {(error || sessionError) && (
                <div
                  className="login-error"
                  role="alert"
                >
                  {error || sessionError}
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
              <span>Staff accounts are provided by your hospital administrator.</span>
              <Link to="/signup">Account access information</Link>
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
