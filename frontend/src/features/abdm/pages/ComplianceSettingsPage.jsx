
import React from "react";
import HfrHprStatus from "../components/HfrHprStatus";

export default function ComplianceSettingsPage() {
  return (
    <div className="abdm-page">
      <div className="page-title-row">
        <div>
          <h1>ABDM Compliance</h1>
          <p>
            Hospital and healthcare professional registration status.
          </p>
        </div>
      </div>

      <HfrHprStatus />
    </div>
  );
}
