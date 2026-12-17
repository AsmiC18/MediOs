import { Navigate } from 'react-router-dom';
export default function TriageIntakePage() {
  return <Navigate to="/staff/departments/emergency" state={{ openIntake: true }} replace />;
}
