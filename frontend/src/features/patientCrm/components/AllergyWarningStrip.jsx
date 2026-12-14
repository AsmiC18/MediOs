import React from "react";

const AllergyWarningStrip = ({ allergies }) => {
  if (!allergies) return null;
  return <aside className="allergy-warning-strip" aria-label="Recorded allergy warning">
    <div><strong>Recorded allergies</strong><p>{allergies}</p></div>
  </aside>;
};

export default AllergyWarningStrip;
