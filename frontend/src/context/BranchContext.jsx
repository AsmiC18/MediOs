import React, { createContext, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";

const BranchContext = createContext(null);

export const BranchProvider = ({ children }) => {
  const { user } = useAuth();

  const branches = user?.branchId ? [{ id: user.branchId, name: `Branch ${user.branchId}` }] : [];

  const [activeBranch, setActiveBranch] = useState(
    branches[0] || null
  );

  useEffect(() => {
    setActiveBranch(user?.branchId ? { id: user.branchId, name: `Branch ${user.branchId}` } : null);
  }, [user?.id, user?.branchId]);

  return (
    <BranchContext.Provider
      value={{
        branches,
        activeBranch,
        setActiveBranch,
      }}
    >
      {children}
    </BranchContext.Provider>
  );
};

export const useBranch = () => {
  return useContext(BranchContext);
};