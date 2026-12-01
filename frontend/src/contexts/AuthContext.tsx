import React, { createContext, useContext, useState, useEffect } from "react";
import api, { ensureCsrfCookie, resetCsrfState } from "../services/api";

function parseJwtPayload(token: string | null): Record<string, unknown> | null {
  if (!token) return null;
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function getUserIdFromToken(token: string | null): string | null {
  const parsed = parseJwtPayload(token);
  return parsed?.user_id ? String(parsed.user_id) : null;
}

export function getIsAdminFromToken(token: string | null): boolean {
  const parsed = parseJwtPayload(token);
  return parsed?.is_staff === true;
}

interface AuthContextType {
  token: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  userId: string | null;
  login: (accessToken: string, refreshToken: string, isAdmin?: boolean) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(localStorage.getItem("flowtime_token"));
  const [refreshToken, setRefreshToken] = useState<string | null>(localStorage.getItem("flowtime_refresh"));
  const [verifiedIsAdmin, setVerifiedIsAdmin] = useState<boolean | null>(null);

  const userId = getUserIdFromToken(token);
  const isAdmin = verifiedIsAdmin ?? getIsAdminFromToken(token);

  const login = (accessToken: string, newRefreshToken: string, _admin?: boolean) => {
    localStorage.setItem("flowtime_token", accessToken);
    localStorage.setItem("flowtime_refresh", newRefreshToken);
    localStorage.removeItem("flowtime_is_admin");
    setToken(accessToken);
    setRefreshToken(newRefreshToken);
    setVerifiedIsAdmin(getIsAdminFromToken(accessToken));
  };

  const logout = () => {
    const currentRefresh = localStorage.getItem("flowtime_refresh");
    if (currentRefresh) {
      api.post("/logout/", { refresh: currentRefresh }).catch(() => undefined);
    }
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith("flowtime_") && key !== "flowtime_theme") {
        localStorage.removeItem(key);
      }
    });
    resetCsrfState();
    setToken(null);
    setRefreshToken(null);
    setVerifiedIsAdmin(null);
  };

  useEffect(() => {
    // Keep CSRF cookie for non-JWT actions if any, but do not block on it
    void ensureCsrfCookie().catch(() => undefined);
    const handleLogout = () => logout();
    window.addEventListener("flowtime:logout", handleLogout);
    return () => window.removeEventListener("flowtime:logout", handleLogout);
  }, []);

  useEffect(() => {
    const verifySession = async () => {
      if (!token) {
        setVerifiedIsAdmin(null);
        return;
      }
      try {
        const res = await api.get("/me/");
        setVerifiedIsAdmin(Boolean(res.data?.data?.is_staff));
      } catch (err: any) {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          logout();
        }
      }
    };
    verifySession();
  }, [token]);

  return (
    <AuthContext.Provider value={{ token, refreshToken, isAuthenticated: !!token, isAdmin, userId, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
