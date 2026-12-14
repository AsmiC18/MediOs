import React from "react";
import { Link } from "react-router-dom";
export default function SignupPage() {
  return <main className="auth-page"><section className="login-card">
    <h1>Account access</h1>
    <p>Staff accounts must be created by your hospital administrator. Ask them for your hospital code and login credentials.</p>
    <p>Patient portal registration is separate and is not connected on this website yet.</p>
    <Link to="/login">Back to staff sign in</Link>
  </section></main>;
}
