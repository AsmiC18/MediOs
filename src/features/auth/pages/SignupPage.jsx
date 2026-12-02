
import React, { useState } from "react";
import { Link } from "react-router-dom";

const SignupPage = () => {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    gender: "",
    accountType: "patient",
    password: "",
    confirmPassword: "",
    termsAccepted: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const updateField = (event) => {
    const { name, value, type, checked } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));

    setError("");
    setMessage("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");

    if (
      !form.firstName.trim() ||
      !form.lastName.trim() ||
      !form.email.trim() ||
      !form.phone.trim() ||
      !form.dateOfBirth ||
      !form.password ||
      !form.confirmPassword
    ) {
      setError("Please complete all required fields.");
      return;
    }

    if (new Date(form.dateOfBirth) > new Date()) {
      setError("Date of birth cannot be in the future.");
      return;
    }

    if (form.password.length < 8) {
      setError("Your password must contain at least 8 characters.");
      return;
    }

    if (form.password !== form.confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    if (!form.termsAccepted) {
      setError("Please accept the terms and privacy policy.");
      return;
    }

    if (form.accountType !== "patient") {
      setError(
        "Doctor and staff accounts require an approved invitation. Please contact your healthcare administrator."
      );
      return;
    }

    setSubmitting(true);

    try {
      // Registration API connection is not configured yet.
      // Do not store passwords or personal data in localStorage.

      setMessage(
        "Your details have been validated. Account creation is not yet connected to a registration service."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const today = new Date().toLocaleDateString("en-CA");

  return (
    <main className="auth-page signup-page signup-page-clean">
      <div className="signup-clean-shell">

        {/* Brand */}

        <header className="signup-clean-header">
          <Link to="/login" className="signup-clean-brand">
            <span className="signup-clean-mark" aria-hidden="true">
              <svg viewBox="0 0 48 48" fill="none">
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
            </span>
            <span>MediOS</span>
          </Link>

          <p>
            Already have an account? <Link to="/login">Log in</Link>
          </p>
        </header>

        {/* Form heading */}

        <section className="signup-clean-content">
          <div className="signup-clean-heading">
            <h1>Create your account.</h1>
            <p>Enter your details to get started.</p>
          </div>

          <form
            className="signup-clean-form"
            onSubmit={handleSubmit}
            noValidate
          >
            {/* Account type */}

            <div className="signup-clean-field">
              <label htmlFor="signup-account-type">
                Account type
              </label>

              <select
                id="signup-account-type"
                name="accountType"
                value={form.accountType}
                onChange={updateField}
                required
              >
                <option value="patient">Patient</option>
                <option value="doctor">Doctor — invitation required</option>
                <option value="staff">
                  Hospital staff — invitation required
                </option>
              </select>

              <p className="signup-clean-hint">
                Doctor and staff accounts require an approved invitation.
              </p>
            </div>

            {/* Personal information */}

            <div className="signup-clean-section">
              <h2>Personal information</h2>
            </div>

            <div className="signup-clean-grid">
              <div className="signup-clean-field">
                <label htmlFor="signup-first-name">
                  First name <span>*</span>
                </label>
                <input
                  id="signup-first-name"
                  type="text"
                  name="firstName"
                  value={form.firstName}
                  onChange={updateField}
                  autoComplete="given-name"
                  maxLength={80}
                  required
                />
              </div>

              <div className="signup-clean-field">
                <label htmlFor="signup-last-name">
                  Last name <span>*</span>
                </label>
                <input
                  id="signup-last-name"
                  type="text"
                  name="lastName"
                  value={form.lastName}
                  onChange={updateField}
                  autoComplete="family-name"
                  maxLength={80}
                  required
                />
              </div>

              <div className="signup-clean-field">
                <label htmlFor="signup-dob">
                  Date of birth <span>*</span>
                </label>
                <input
                  id="signup-dob"
                  type="date"
                  name="dateOfBirth"
                  value={form.dateOfBirth}
                  onChange={updateField}
                  max={today}
                  autoComplete="bday"
                  required
                />
              </div>

              <div className="signup-clean-field">
                <label htmlFor="signup-gender">
                  Gender <small>(optional)</small>
                </label>
                <select
                  id="signup-gender"
                  name="gender"
                  value={form.gender}
                  onChange={updateField}
                >
                  <option value="">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="nonbinary">Non-binary</option>
                  <option value="self-described">Self-describe</option>
                </select>
              </div>
            </div>

            {/* Contact information */}

            <div className="signup-clean-section">
              <h2>Contact information</h2>
            </div>

            <div className="signup-clean-field">
              <label htmlFor="signup-email">
                Email address <span>*</span>
              </label>
              <input
                id="signup-email"
                type="email"
                name="email"
                value={form.email}
                onChange={updateField}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={254}
                required
              />
            </div>

            <div className="signup-clean-field">
              <label htmlFor="signup-phone">
                Phone number <span>*</span>
              </label>
              <input
                id="signup-phone"
                type="tel"
                name="phone"
                value={form.phone}
                onChange={updateField}
                autoComplete="tel"
                maxLength={25}
                required
              />
            </div>

            {/* Account security */}

            <div className="signup-clean-section">
              <h2>Account security</h2>
            </div>

            <div className="signup-clean-field">
              <label htmlFor="signup-password">
                Create password <span>*</span>
              </label>

              <div className="signup-clean-password">
                <input
                  id="signup-password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={form.password}
                  onChange={updateField}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowPassword((current) => !current)
                  }
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              <p className="signup-clean-hint">
                Use at least 8 characters.
              </p>
            </div>

            <div className="signup-clean-field">
              <label htmlFor="signup-confirm-password">
                Confirm password <span>*</span>
              </label>

              <div className="signup-clean-password">
                <input
                  id="signup-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  name="confirmPassword"
                  value={form.confirmPassword}
                  onChange={updateField}
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                />

                <button
                  type="button"
                  onClick={() =>
                    setShowConfirmPassword((current) => !current)
                  }
                  aria-label={
                    showConfirmPassword ? "Hide password" : "Show password"
                  }
                >
                  {showConfirmPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {/* Terms */}

            <label className="signup-clean-consent">
              <input
                type="checkbox"
                name="termsAccepted"
                checked={form.termsAccepted}
                onChange={updateField}
                required
              />
              <span>
                I agree to the terms of service and privacy policy.
                <b> *</b>
              </span>
            </label>

            {/* Feedback */}

            {error && (
              <div className="signup-clean-error" role="alert">
                {error}
              </div>
            )}

            {message && (
              <div className="signup-clean-message" role="status">
                {message}
              </div>
            )}

            {/* Submit */}

            <button
              type="submit"
              className="signup-clean-submit"
              disabled={submitting}
            >
              {submitting ? "Please wait..." : "Create account"}
            </button>

            <p className="signup-clean-disclaimer">
              Your information should only be used to manage your account
              and provide authorized healthcare services.
            </p>
          </form>
        </section>

        <footer className="signup-clean-footer">
          <span>© {new Date().getFullYear()} MediOS</span>
          <span>Patient registration</span>
        </footer>
      </div>
    </main>
  );
};

export default SignupPage;
